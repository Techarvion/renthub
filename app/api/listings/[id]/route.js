import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing, readJson } from "@/lib/http.js";
import { findSuburb } from "@/lib/sydney.js";
import { LEASED_BUFFER_MS } from "@/lib/scheduler.js";
import {
  sanitizeText,
  complianceScan,
  validatePhotos,
  validateMusicTrackId,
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
  db.prepare("UPDATE listings SET views = views + 1 WHERE id = ?").run(id);
  row.views += 1;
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

  // Lifecycle status: "active" relists, "leased" starts the 48h leased badge
  // window, "archived" removes the listing from the feed (soft delete).
  if (body.status !== undefined) {
    if (!["active", "leased", "archived"].includes(body.status)) {
      return fail("status must be active|leased|archived", 422);
    }
    if (body.status === "active") {
      fields.push("status = ?, leased_at = NULL, leased_until = NULL");
      args.push("active");
    } else if (body.status === "leased") {
      fields.push("status = ?, leased_at = ?, leased_until = ?");
      args.push("leased", now(), now() + LEASED_BUFFER_MS);
    } else {
      fields.push("status = ?");
      args.push("archived");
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
  if (!fields.length) return ok({ listing: publicListing(row, user) });
  db.prepare(`UPDATE listings SET ${fields.join(", ")} WHERE id = ?`).run(...args, id);
  audit(user.id, "listing.update", "listing", id);
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user) });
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
