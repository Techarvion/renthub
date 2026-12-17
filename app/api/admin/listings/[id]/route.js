import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireRole, readJson, fail, ok, publicListing, safeJson } from "@/lib/http.js";
import { sanitizeText } from "@/lib/validate.js";
import { planForLister } from "@/lib/pricing.js";

export const dynamic = "force-dynamic";

function notify(db, userId, title, body, data) {
  db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at)
     VALUES (?,?,?,?,?,?,0,?)`
  ).run(uid(), userId, "listing_review", title, body, JSON.stringify(data || {}), now());
}

// Admin listing moderation: approve → live; reject → seller can edit & resubmit;
// archive → take a live listing down.
export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const action = String(body?.action || "");
  if (!["approve", "reject", "archive"].includes(action)) {
    return fail("action must be approve|reject|archive", 422);
  }

  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  const owner = db.prepare("SELECT * FROM users WHERE id = ?").get(row.landlord_id);
  const t = now();

  if (action === "approve") {
    if (row.status !== "pending_review") {
      return fail("Only listings waiting for review can be approved", 409);
    }
    const isAgent = row.lister_type === "agent";
    if (isAgent && !row.listing_paid_at) {
      return fail("The $8 agent listing fee has not been paid yet. Wait for the seller to pay, or reclassify/reject it.", 409, { code: "AGENT_FEE_UNPAID" });
    }
    const plan = planForLister(isAgent ? "agent" : "landlord");
    const expiresAt = t + plan.durationDays * 24 * 60 * 60 * 1000;
    db.prepare(
      `UPDATE listings SET status = 'active', expires_at = ?, rented_at = NULL, rented_until = NULL,
         deposit_taken_at = NULL, deposit_until = NULL,
         rejection_reason = NULL, reviewed_by = ?, reviewed_at = ?,
         agent_review_status = CASE WHEN agent_review_status = 'pending' THEN 'allowed' ELSE agent_review_status END,
         agent_review_reason = CASE WHEN agent_review_status = 'pending' THEN NULL ELSE agent_review_reason END
       WHERE id = ?`
    ).run(expiresAt, user.id, t, id);
    notify(db, row.landlord_id, "Listing approved", `${row.title} is live now.`, { listingId: id });
    audit(user.id, "admin.listing_approve", "listing", id, { listerType: row.lister_type, expiresAt });
    const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
    return ok({ listing: publicListing(updated, owner) });
  }

  if (action === "reject") {
    if (!["pending_review", "active", "deposit_taken", "rented"].includes(row.status)) {
      return fail("Only pending or live listings can be rejected", 409);
    }
    const reason = sanitizeText(body?.reason || "").slice(0, 300) ||
      "It didn't meet the listing guidelines. Please review the details and resubmit.";
    db.prepare(
      `UPDATE listings SET status = 'rejected', rejection_reason = ?, reviewed_by = ?, reviewed_at = ?,
         agent_review_status = CASE WHEN agent_review_status = 'pending' THEN 'removed' ELSE agent_review_status END
       WHERE id = ?`
    ).run(reason, user.id, t, id);
    notify(db, row.landlord_id, "Listing not approved", `${row.title}: ${reason}`, { listingId: id, reason });
    audit(user.id, "admin.listing_reject", "listing", id, { reason });
    const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
    return ok({ listing: publicListing(updated, owner) });
  }

  // archive: take a live listing down
  if (!["pending_review", "active", "deposit_taken", "rented"].includes(row.status)) {
    return fail("Only live or pending listings can be archived", 409);
  }
  db.prepare("UPDATE listings SET status = 'archived' WHERE id = ?").run(id);
  notify(db, row.landlord_id, "Listing taken down", `${row.title} was taken down by an admin.`, { listingId: id });
  audit(user.id, "admin.listing_archive", "listing", id);
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, owner) });
}
