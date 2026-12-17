import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";
import { AGENT_LISTING_PLAN } from "@/lib/pricing.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const action = String(body?.action || "");
  if (!["allow", "remove", "reclassify"].includes(action)) return fail("action must be allow, remove or reclassify", 422);

  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.agent_review_status !== "pending") return fail("This listing is not in the agent review queue", 409);

  const t = now();
  if (action === "allow") {
    db.prepare("UPDATE listings SET agent_review_status = 'allowed', agent_review_reason = NULL WHERE id = ?").run(id);
    audit(user.id, "admin.agent_review_allow", "listing", id);
    return ok({ listingId: id, status: "allowed" });
  }

  if (action === "reclassify") {
    // Convert to an agent listing and require the $8 four-week fee before it
    // can be approved. It stays hidden (pending_review) with listing_paid_at
    // cleared; the seller pays via /pricing/agent then consumes the credit with
    // POST /api/listings/:id/use-credit, and an admin approves it afterwards.
    db.prepare(
      `UPDATE listings SET lister_type = 'agent', listing_plan = ?, listing_fee_cents = ?, listing_paid_at = NULL,
         agent_review_status = 'reclassified', agent_review_reason = NULL, status = 'pending_review'
       WHERE id = ?`
    ).run(AGENT_LISTING_PLAN.id, AGENT_LISTING_PLAN.amountCents, id);
    const notice = "An admin reviewed your listing and it looks like an agent listing. Agent listings are $8 for 28 days — pay the fee and submit it again for approval.";
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at) VALUES (?,?,?,?,?,?,0,?)`
    ).run(uid(), row.landlord_id, "agent_review", "Agent listing fee required", notice, JSON.stringify({ listingId: id }), now());
    audit(user.id, "admin.agent_review_reclassify", "listing", id, { feeCents: AGENT_LISTING_PLAN.amountCents });
    return ok({ listingId: id, status: "reclassified", feeCents: AGENT_LISTING_PLAN.amountCents });
  }

  db.prepare("UPDATE listings SET status = 'archived', agent_review_status = 'removed' WHERE id = ?").run(id);
  audit(user.id, "admin.agent_review_remove", "listing", id);
  return ok({ listingId: id, status: "removed" });
}
