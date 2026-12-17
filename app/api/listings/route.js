import { getDb, now, uid, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, created, ok, publicListing } from "@/lib/http.js";
import {
  validateListing,
  validateAmenities,
  validateListingContact,
  validateAgencyDetails,
  complianceScan,
  baitPriceScan,
  validateMusicTrackId,
  PHOTO_LIMIT_CODE,
  PHOTO_LIMIT_MESSAGE,
} from "@/lib/validate.js";
import { matchListingToSavedSearches } from "@/lib/matching.js";
import { suburbsOnLine, findSuburb } from "@/lib/sydney.js";
import { planForLister } from "@/lib/pricing.js";
import { detectAgentSignals } from "@/lib/agent-detect.js";
import { classifyListingContent } from "@/lib/content-classify.js";
import { sendEmail } from "@/lib/email.js";
import { sendSms } from "@/lib/sms.js";
import { geocodeListingAddress } from "@/lib/geocode.js";
import { PUBLIC_LISTING_WHERE } from "@/lib/listing-status.js";
import { ensureFresh } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  ensureFresh();
  const p = req.nextUrl.searchParams;
  const t = now();
  // Public marketplace: Active + Deposit Taken + Rented while inside their
  // grace windows (PRD 4.3/4.4). Expired, rejected, archived and pending-review
  // listings never appear here.
  const where = [PUBLIC_LISTING_WHERE];
  const args = [t, t, t];

  const q = (p.get("q") || "").trim();
  if (q) {
    where.push("(title LIKE ? OR suburb LIKE ? OR postcode LIKE ? OR description LIKE ?)");
    const like = `%${q}%`;
    args.push(like, like, like, like);
  }
  const source = p.get("source");
  if (source) {
    if (!["native", "facebook"].includes(source)) return fail("source must be facebook|native", 422);
    where.push("source = ?");
    args.push(source);
  }
  if (p.get("propertyType")) { where.push("property_type = ?"); args.push(p.get("propertyType")); }
  if (p.get("parking")) { where.push("parking = ?"); args.push(p.get("parking")); }
  if (p.get("petFriendly") === "1") { where.push("pet_friendly = 1"); }
  const minBeds = parseInt(p.get("beds") || "", 10);
  if (Number.isFinite(minBeds)) { where.push("beds >= ?"); args.push(minBeds); }
  const minRent = parseInt(p.get("minRent") || "", 10);
  if (Number.isFinite(minRent)) { where.push("rent_per_week >= ?"); args.push(minRent * 100); }
  const maxRent = parseInt(p.get("maxRent") || "", 10);
  if (Number.isFinite(maxRent)) { where.push("rent_per_week <= ?"); args.push(maxRent * 100); }

  // Train-line search: match any suburb served by the given line.
  const trainLine = p.get("trainLine");
  if (trainLine) {
    const names = suburbsOnLine(trainLine);
    if (names.length) {
      where.push(`suburb IN (${names.map(() => "?").join(",")})`);
      args.push(...names);
    } else {
      where.push("0");
    }
  }

  // Suburb filter, exact match, or radius match when radiusKm is provided.
  const suburbFilter = p.get("suburb");
  const suburbRadius = parseFloat(p.get("radiusKm") || "");
  if (suburbFilter) {
    const s = findSuburb(suburbFilter);
    if (s && Number.isFinite(suburbRadius) && suburbRadius > 0) {
      const R = 6371;
      where.push(`( (${R} * acos( cos(radians(?)) * cos(radians(lat)) * cos(radians(lng) - radians(?)) + sin(radians(?)) * sin(radians(lat)) ) ) <= ? )`);
      args.push(s.lat, s.lng, s.lat, suburbRadius);
    } else if (!Number.isFinite(suburbRadius)) {
      where.push("suburb = ?"); args.push(suburbFilter);
    }
  }

  // Geo-radius search by explicit coordinates.
  const lat = parseFloat(p.get("lat") || "");
  const lng = parseFloat(p.get("lng") || "");
  const radiusKm = parseFloat(p.get("radiusKm") || "");
  if (!suburbFilter && Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(radiusKm)) {
    const R = 6371;
    where.push(`( (${R} * acos( cos(radians(?)) * cos(radians(lat)) * cos(radians(lng) - radians(?)) + sin(radians(?)) * sin(radians(lat)) ) ) <= ? )`);
    args.push(lat, lng, lat, radiusKm);
  }

  const sort = p.get("sort") || "featured";
  const order = {
    featured: "ORDER BY (premium OR featured) DESC, pinned DESC, created_at DESC",
    newest: "ORDER BY created_at DESC",
    rent_asc: "ORDER BY rent_per_week ASC",
    rent_desc: "ORDER BY rent_per_week DESC",
  }[sort] || "ORDER BY created_at DESC";

  const limit = Math.min(parseInt(p.get("limit") || "24", 10) || 24, 60);
  const offset = parseInt(p.get("offset") || "0", 10) || 0;

  const db = getDb();
  const total = db.prepare(`SELECT COUNT(*) c FROM listings WHERE ${where.join(" AND ")}`).get(...args).c;
  const rows = db.prepare(`SELECT * FROM listings WHERE ${where.join(" AND ")} ${order} LIMIT ? OFFSET ?`).all(...args, limit, offset);

  const landlordIds = [...new Set(rows.map((r) => r.landlord_id))];
  const landlords = {};
  if (landlordIds.length) {
    for (const id of landlordIds) {
      const u = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      if (u) landlords[id] = u;
    }
  }
  return ok({ listings: rows.map((r) => publicListing(r, landlords[r.landlord_id])), total, limit, offset });
}

export async function POST(req) {
  // Agent listings require a paid 4-week credit; landlord listings are free.
  // The plan and fee are set server-side so the client cannot underpay.
  const { user, response } = await requireRole(req, ["landlord", "agent", "admin"]);
  if (response) return response;

  const { body, error } = await readJson(req);
  if (error) return fail(error);
  if (Array.isArray(body.photos) && body.photos.length > 6) {
    return fail(PHOTO_LIMIT_MESSAGE, 422, { code: PHOTO_LIMIT_CODE });
  }
  const { errors, value } = validateListing(body);
  if (errors.length) return fail(errors[0], 422, { errors });
  // Pre-moderation classification (PRD 6.3 / 8.4): stop obvious service-provider
  // ads and non-rental items before they are published or queued.
  const classification = classifyListingContent({ title: value.title, description: value.description });
  if (classification.blocked) {
    return fail(classification.message, 422, { code: "NOT_A_RENTAL_LISTING", category: classification.category });
  }
  const music = validateMusicTrackId(body.musicTrackId);
  if (music.error) return fail(music.error.message, 422, { code: music.error.code });

  const scan = complianceScan(`${value.title} ${value.description}`);
  if (scan.flagged) {
    return fail("This listing contains language that may breach Fair Trading anti-discrimination rules. Please revise.", 422, { code: "COMPLIANCE" });
  }

  const requestedLister = body.listerType === "agent" ? "agent" : "landlord";
  // Agent accounts cannot bypass the paid agent plan by choosing landlord.
  const listerType = user.role === "agent" ? "agent" : requestedLister;
  const plan = planForLister(listerType);
  const agentSignal = detectAgentSignals({
    title: value.title,
    description: value.description,
    company: user.company || "",
  });

  // Agency-like wording on a landlord account: stop before publishing and let
  // the seller choose the paid agent listing ($8 / 28 days) or a manual review.
  // They must not silently publish agency-style copy as a free landlord listing.
  const wantsAgentReview = body.agentReviewRequested === true;
  if (listerType === "landlord" && user.role !== "agent" && agentSignal.flagged && !wantsAgentReview) {
    return fail(
      "This looks like an agent listing. Agent listings are $8 for 28 days — pay $8, or ask for a manual review.",
      409,
      {
        code: "AGENT_SUSPECTED",
        agentReason: agentSignal.reason,
        options: ["pay_agent", "request_review"],
        checkoutUrl: "/pricing/agent",
      }
    );
  }
  const agentReviewStatus =
    listerType === "landlord" && user.role !== "agent" && agentSignal.flagged && wantsAgentReview
      ? "pending"
      : "none";

  const amenitiesCheck = validateAmenities(body.amenities);
  if (amenitiesCheck.error) return fail(amenitiesCheck.error, 422);
  const contactCheck = validateListingContact(body);
  if (contactCheck.error) return fail(contactCheck.error, 422);
  const contact = contactCheck.value;

  // Agent/business details: captured in the listing flow and kept on the agent
  // account (PRD 4.1/6.2). Only agents can carry agency details.
  const agencyCheck = validateAgencyDetails(body);
  if (agencyCheck.error) return fail(agencyCheck.error, 422);
  const agency = agencyCheck.value;

  // Use the property's own coordinates when we can resolve the street address,
  // so distances ("Newtown station · 320 m away") are measured from the home,
  // not from the centre of the suburb. Falls back to the suburb centre.
  const coords = await geocodeListingAddress({
    address: value.address,
    suburb: value.suburb,
    postcode: value.postcode,
    centre: { lat: value.lat, lng: value.lng },
  });
  if (coords) {
    value.lat = coords.lat;
    value.lng = coords.lng;
  }

  const db = getDb();
  const id = uid();
  const t = now();
  let credit = null;
  if (listerType === "agent") {
    credit = db.prepare(
      `SELECT * FROM listing_credits
       WHERE user_id = ? AND plan = ? AND status = 'paid'
         AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY paid_at ASC, created_at ASC LIMIT 1`
    ).get(user.id, plan.id, t);
    if (!credit) {
      return fail(
        "Agent listings are $8 for four weeks. Pay for a listing before publishing.",
        402,
        { code: "AGENT_PAYMENT_REQUIRED", checkoutUrl: "/pricing/agent", plan: plan.id }
      );
    }
  }
  const expiresAt = t + plan.durationDays * 24 * 60 * 60 * 1000;

  db.exec("BEGIN IMMEDIATE;");
  try {
    db.prepare(
      `INSERT INTO listings (id, landlord_id, title, property_type, beds, baths, parking, pet_friendly, condition, rent_per_week, bond, suburb, postcode, lat, lng, address, description, photos, available_date, status, featured, premium, pinned, views, created_at, expires_at, source, music_track_id, lister_type, listing_plan, listing_fee_cents, listing_paid_at, agent_review_status, agent_review_reason, amenities, contact_name, contact_phone, contact_email)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      id, user.id, value.title, value.propertyType, value.beds, value.baths, value.parking, value.petFriendly,
      value.condition, value.rentPerWeek, value.bond, value.suburb, value.postcode, value.lat, value.lng,
      value.address, value.description, JSON.stringify(value.photos), value.availableDate,
      "pending_review", 0, 0, 0, 0, t, expiresAt, "native", music.id,
      listerType, plan.id, plan.amountCents, listerType === "agent" ? t : null,
      agentReviewStatus, agentReviewStatus === "pending" ? agentSignal.reason : null,
      JSON.stringify(amenitiesCheck.value || []), contact.contactName, contact.contactPhone, contact.contactEmail
    );
    if (credit) {
      const consumed = db.prepare(
        `UPDATE listing_credits SET status = 'consumed', listing_id = ?, consumed_at = ?
         WHERE id = ? AND status = 'paid'`
      ).run(id, t, credit.id);
      if (consumed.changes !== 1) throw new Error("Agent listing credit could not be consumed");
    }
    if (listerType === "agent" && user.role === "agent" && (agency.company || agency.agencyLicence || agency.abn)) {
      db.prepare(
        "UPDATE users SET company = COALESCE(?, company), agency_licence = COALESCE(?, agency_licence), abn = COALESCE(?, abn) WHERE id = ?"
      ).run(agency.company || null, agency.agencyLicence || null, agency.abn || null, user.id);
    }
    db.exec("COMMIT;");
  } catch (e) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw e;
  }

  if (agentReviewStatus === "pending") {
    const noticeBody =
      "Your listing has been submitted for manual review because some wording looks like a real-estate agency. If it is an agent listing, the fee is $8 for 28 days.";
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run(uid(), user.id, "agent_review", "Is this an agent listing?", noticeBody, JSON.stringify({ listingId: id }), 0, t);
    // Best-effort transactional email; never delay or fail publication.
    const pricingUrl = `${String(process.env.APP_URL || req.nextUrl.origin).replace(/\/+$/, "")}/pricing/agent`;
    sendEmail({
      to: user.email,
      subject: "Is this an agent listing? — Rent Hub",
      text: `${noticeBody}\n\nAgent listing: $8 for 28 days — ${pricingUrl}\n\nIf this is a private landlord listing, you can ignore this email.`,
      html: `<p>${noticeBody}</p><p><a href="${pricingUrl}">See the agent listing</a> — $8 for 28 days.</p><p>If this is a private landlord listing, you can ignore this email.</p>`,
    }).catch(() => {});
    // Best-effort SMS when a phone number and Twilio are configured. This is
    // the automated fee notice Peter asked for; email remains the fallback.
    sendSms({
      to: user.phone,
      body: `It looks like you're a real-estate agent. To advertise on Rent Hub it's $8 for a 28-day listing. Pay securely: ${pricingUrl}`,
    }).catch(() => {});
  }

  audit(user.id, "listing.create", "listing", id, {
    suburb: value.suburb, rent: value.rentPerWeek,
    accountRole: user.role, listerType, plan: plan.id, amountCents: plan.amountCents,
    agentReviewStatus,
  });

  // Bait-price detection → queue for admin review without blocking submission.
  // reports.reporter_id is NOT NULL, and production admins have generated ids
  // (u-admin-<timestamp>), never the demo "u-admin"; look up a real admin and
  // skip the automated report if none exists rather than failing the request.
  if (baitPriceScan(value.rentPerWeek)) {
    const reporter = db.prepare("SELECT id FROM users WHERE role='admin' ORDER BY created_at ASC LIMIT 1").get();
    if (reporter) {
      db.prepare(`INSERT INTO reports (id, reporter_id, listing_id, reason, detail, status, created_at) VALUES (?,?,?,?,?,?,?)`)
        .run(uid(), reporter.id, id, "bait_pricing", `Automated flag: advertised rent $${value.rentPerWeek / 100}/wk is below the Sydney floor.`, "open", t);
    } else {
      console.warn("[listings] bait-price flag skipped: no admin account to attribute the report to");
    }
  }

  const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  matchListingToSavedSearches(listing).catch(() => {});
  return created({ listing: publicListing(listing, user) });
}
