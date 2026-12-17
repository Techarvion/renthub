import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing, readJson } from "@/lib/http.js";
import { getUserFromRequest } from "@/lib/auth.js";
import { findSuburb } from "@/lib/sydney.js";
import { geocodeListingAddress } from "@/lib/geocode.js";
import { LEASED_BUFFER_MS } from "@/lib/scheduler.js";
import {
  sanitizeText,
  complianceScan,
  validatePhotos,
  validateMusicTrackId,
  validateAmenities,
  validateListingContact,
  PROPERTY_TYPES,
  PARKING_OPTIONS,
  CONDITIONS,
  PHOTO_LIMIT_CODE,
  PHOTO_LIMIT_MESSAGE,
} from "@/lib/validate.js";

export const dynamic = "force-dynamic";

export async function GET(req, ctx) {
  const { id } = await ctx.params;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  // Listings waiting for approval (or rejected) are private to the owner and
  // admins — the public feed and other members must not see them.
  const publiclyVisible = row.status === "active" || row.status === "leased";
  if (!publiclyVisible) {
    const viewer = await getUserFromRequest(req);
    if (!viewer || (viewer.id !== row.landlord_id && viewer.role !== "admin")) {
      return fail("Listing not found", 404);
    }
  }
  if (publiclyVisible) {
    db.prepare("UPDATE listings SET views = views + 1 WHERE id = ?").run(id);
    row.views += 1;
  }
  const landlord = db.prepare("SELECT * FROM users WHERE id = ?").get(row.landlord_id);
  return ok({ listing: publicListing(row, landlord) });
}

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  const { body, error } = await readJson(req);
  if (error) return fail(error);

  // Whitelist-driven PATCH: only known fields are accepted (mass-assignment
  // safe), every value is validated/sanitised exactly like POST, and the
  // combined title+description is re-scanned for discriminatory language so
  // the moderation controls cannot be bypassed by editing an existing listing.
  const fields = [];
  const args = [];
  const isAdmin = user.role === "admin";
  let resubmitted = false;

  // Lifecycle status. New listings only go live when an admin approves them,
  // so an owner can never move a listing to "active" themselves: relisting an
  // archived/rejected listing (or pressing "resubmit") queues it for review.
  if (body.status !== undefined) {
    const requested = String(body.status);
    if (isAdmin) {
      if (!["active", "leased", "archived", "pending_review", "rejected"].includes(requested)) {
        return fail("status must be active|leased|archived|pending_review|rejected", 422);
      }
      if (requested === "active") {
        fields.push("status = ?, leased_at = NULL, leased_until = NULL, rejection_reason = NULL, reviewed_by = ?, reviewed_at = ?");
        args.push("active", user.id, now());
      } else if (requested === "leased") {
        fields.push("status = ?, leased_at = ?, leased_until = ?");
        args.push("leased", now(), now() + LEASED_BUFFER_MS);
      } else {
        fields.push("status = ?");
        args.push(requested);
      }
    } else {
      if (!["active", "leased", "archived", "pending_review"].includes(requested)) {
        return fail("status must be active|leased|archived|pending_review", 422);
      }
      if (requested === "active") {
        if (row.status === "active" || row.status === "leased") {
          fields.push("status = ?, leased_at = NULL, leased_until = NULL");
          args.push("active");
        } else {
          fields.push("status = ?, rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL");
          args.push("pending_review");
          resubmitted = true;
        }
      } else if (requested === "leased") {
        if (row.status !== "active") return fail("Only active listings can be marked as leased", 409);
        fields.push("status = ?, leased_at = ?, leased_until = ?");
        args.push("leased", now(), now() + LEASED_BUFFER_MS);
      } else if (requested === "archived") {
        fields.push("status = ?");
        args.push("archived");
      } else {
        fields.push("status = ?, rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL");
        args.push("pending_review");
        resubmitted = true;
      }
    }
  }

  const nextTitle = sanitizeText(body.title !== undefined ? body.title : row.title);
  const nextDescription = sanitizeText(body.description !== undefined ? body.description : row.description);

  if (body.title !== undefined) {
    if (!nextTitle) return fail("title is required", 422);
    if (nextTitle.length > 120) return fail("title must be 120 characters or fewer", 422);
    fields.push("title = ?"); args.push(nextTitle);
  }
  if (body.description !== undefined) {
    if (nextDescription.length < 10) return fail("description must be at least 10 characters", 422);
    if (nextDescription.length > 5000) return fail("description must be 5000 characters or fewer", 422);
    fields.push("description = ?"); args.push(nextDescription);
  }
  if (body.title !== undefined || body.description !== undefined) {
    const scan = complianceScan(`${nextTitle} ${nextDescription}`);
    if (scan.flagged) {
      return fail("This listing contains language that may breach Fair Trading anti-discrimination rules. Please revise.", 422, { code: "COMPLIANCE" });
    }
  }
  if (body.address !== undefined) {
    const addr = sanitizeText(body.address);
    if (!addr) return fail("address is required", 422);
    if (addr.length > 200) return fail("address must be 200 characters or fewer", 422);
    fields.push("address = ?"); args.push(addr);
  }
  if (body.availableDate !== undefined) {
    const d = sanitizeText(body.availableDate);
    if (!d) return fail("availableDate is required", 422);
    if (d.length > 80) return fail("availableDate too long", 422);
    fields.push("available_date = ?"); args.push(d);
  }
  if (body.rentPerWeek !== undefined) {
    const rent = Math.round(Number(body.rentPerWeek));
    if (!Number.isFinite(rent) || rent < 50 || rent > 20000) return fail("rentPerWeek must be between $50 and $20,000", 422);
    fields.push("rent_per_week = ?"); args.push(rent * 100);
  }
  if (body.bond !== undefined) {
    const bond = Math.round(Number(body.bond));
    if (!Number.isFinite(bond) || bond < 0 || bond > 80000) return fail("bond invalid (max $80,000)", 422);
    fields.push("bond = ?"); args.push(bond * 100);
  }
  if (body.propertyType !== undefined) {
    if (!PROPERTY_TYPES.includes(body.propertyType)) return fail("propertyType must be studio|unit|house", 422);
    fields.push("property_type = ?"); args.push(body.propertyType);
  }
  if (body.parking !== undefined) {
    if (!PARKING_OPTIONS.includes(body.parking)) return fail("parking must be garage|carspot|on-street|none", 422);
    fields.push("parking = ?"); args.push(body.parking);
  }
  if (body.condition !== undefined) {
    if (!CONDITIONS.includes(body.condition)) return fail("condition must be new|like-new|renovated|original", 422);
    fields.push("condition = ?"); args.push(body.condition);
  }
  if (body.petFriendly !== undefined) {
    fields.push("pet_friendly = ?"); args.push(body.petFriendly ? 1 : 0);
  }
  if (body.beds !== undefined) {
    const n = parseInt(body.beds, 10);
    if (!Number.isInteger(n) || n < 0 || n > 12) return fail("beds invalid", 422);
    fields.push("beds = ?"); args.push(n);
  }
  if (body.baths !== undefined) {
    const n = parseInt(body.baths, 10);
    if (!Number.isInteger(n) || n < 0 || n > 12) return fail("baths invalid", 422);
    fields.push("baths = ?"); args.push(n);
  }
  if (body.photos !== undefined) {
    if (!Array.isArray(body.photos)) return fail("photos must be an array", 422);
    // Hard limit, exceeding it is never silently truncated.
    if (body.photos.length > 6) return fail(PHOTO_LIMIT_MESSAGE, 422, { code: PHOTO_LIMIT_CODE });
    const { error: photoError, photos } = validatePhotos(body.photos);
    if (photoError) return fail(photoError.message, 422, { code: photoError.code });
    fields.push("photos = ?"); args.push(JSON.stringify(photos));
  }
  if (body.musicTrackId !== undefined) {
    const music = validateMusicTrackId(body.musicTrackId);
    if (music.error) return fail(music.error.message, 422, { code: music.error.code });
    fields.push("music_track_id = ?"); args.push(music.id);
  }
  if (body.suburb !== undefined) {
    const s = findSuburb(body.suburb);
    if (!s) return fail("suburb must be a recognised Sydney suburb", 422);
    fields.push("suburb = ?, postcode = ?, lat = ?, lng = ?"); args.push(s.name, s.postcode, s.lat, s.lng);
  }
  // Re-resolve the property coordinates when the address or suburb changed so
  // distances use the home, not the suburb centre.
  if (body.address !== undefined || body.suburb !== undefined) {
    const nextAddress = sanitizeText(body.address !== undefined ? body.address : row.address);
    const nextSuburb = findSuburb(body.suburb !== undefined ? body.suburb : row.suburb) || findSuburb(row.suburb);
    const coords = nextSuburb
      ? await geocodeListingAddress({
          address: nextAddress,
          suburb: nextSuburb.name,
          postcode: nextSuburb.postcode,
          centre: { lat: nextSuburb.lat, lng: nextSuburb.lng },
        })
      : null;
    if (coords) {
      const latIdx = fields.findIndex((f) => f === "suburb = ?, postcode = ?, lat = ?, lng = ?");
      if (latIdx >= 0) {
        args[latIdx + 2] = coords.lat;
        args[latIdx + 3] = coords.lng;
      } else {
        fields.push("lat = ?, lng = ?");
        args.push(coords.lat, coords.lng);
      }
    }
  }
  if (body.amenities !== undefined) {
    const a = validateAmenities(body.amenities);
    if (a.error) return fail(a.error, 422);
    fields.push("amenities = ?");
    args.push(JSON.stringify(a.value || []));
  }
  if (body.contactName !== undefined || body.contactPhone !== undefined || body.contactEmail !== undefined) {
    const c = validateListingContact(body);
    if (c.error) return fail(c.error, 422);
    if (body.contactName !== undefined) { fields.push("contact_name = ?"); args.push(c.value.contactName); }
    if (body.contactPhone !== undefined) { fields.push("contact_phone = ?"); args.push(c.value.contactPhone); }
    if (body.contactEmail !== undefined) { fields.push("contact_email = ?"); args.push(c.value.contactEmail); }
  }

  // Editing a rejected listing resubmits it to the admin queue. Owners cannot
  // edit their way past moderation.
  const CONTENT_KEYS = [
    "title", "description", "address", "availableDate", "rentPerWeek", "bond", "propertyType",
    "parking", "condition", "petFriendly", "beds", "baths", "photos", "musicTrackId", "suburb",
    "amenities", "contactName", "contactPhone", "contactEmail",
  ];
  const contentEdited = CONTENT_KEYS.some((k) => body[k] !== undefined);
  if (!isAdmin && row.status === "rejected" && contentEdited && !fields.some((f) => f.startsWith("status"))) {
    fields.push("status = ?, rejection_reason = NULL, reviewed_by = NULL, reviewed_at = NULL");
    args.push("pending_review");
    resubmitted = true;
  }

  if (!fields.length) return ok({ listing: publicListing(row, user) });
  db.prepare(`UPDATE listings SET ${fields.join(", ")} WHERE id = ?`).run(...args, id);
  audit(user.id, resubmitted ? "listing.resubmit" : "listing.update", "listing", id, { resubmitted });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), resubmitted });
}

// DELETE is a soft archive: the listing leaves the feed immediately but the
// row, its photos and its history are retained (no cascading data loss).
export async function DELETE(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  if (row.status !== "archived") {
    db.prepare("UPDATE listings SET status = 'archived' WHERE id = ?").run(id);
    audit(user.id, "listing.archive", "listing", id);
  }
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  const landlord = db.prepare("SELECT * FROM users WHERE id = ?").get(updated.landlord_id);
  return ok({ archived: true, listing: publicListing(updated, landlord) });
}
