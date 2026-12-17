import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { AGENT_LISTING_PLAN } from "@/lib/pricing.js";

export const dynamic = "force-dynamic";

// Submit an agent-reclassified listing with a paid $8 four-week credit.
// The admin "reclassify" action converts a landlord listing into an agent
// listing and clears listing_paid_at; the seller then either buys the $8
// credit through /pricing/agent (Stripe Checkout → webhook marks it paid) or,
// if they already have one, consumes it here. The listing stays in
// pending_review for the admin to approve.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  if (row.lister_type !== "agent") return fail("This listing is not an agent listing", 409);
  if (row.listing_paid_at) return fail("The agent listing fee is already paid", 409);
  if (row.status !== "pending_review") {
    return fail("Only listings waiting for review can be submitted", 409);
  }

  const t = now();
  let credit = null;
  let updated = null;
  db.exec("BEGIN IMMEDIATE;");
  try {
    credit = db.prepare(
      `SELECT * FROM listing_credits
       WHERE user_id = ? AND plan = ? AND status = 'paid'
         AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY paid_at ASC, created_at ASC LIMIT 1`
    ).get(row.landlord_id, AGENT_LISTING_PLAN.id, t);
    if (!credit) {
      db.exec("ROLLBACK;");
      return fail(
        "Agent listings are $8 for four weeks. Pay for a listing credit, then submit this listing for review.",
        402,
        { code: "AGENT_PAYMENT_REQUIRED", checkoutUrl: "/pricing/agent", plan: AGENT_LISTING_PLAN.id }
      );
    }
    const consumed = db.prepare(
      `UPDATE listing_credits SET status = 'consumed', listing_id = ?, consumed_at = ?
       WHERE id = ? AND status = 'paid'`
    ).run(id, t, credit.id);
    if (consumed.changes !== 1) throw new Error("Agent listing credit could not be consumed");
    db.prepare(
      `UPDATE listings SET listing_plan = ?, listing_fee_cents = ?, listing_paid_at = ?,
         agent_review_status = 'none', agent_review_reason = NULL, expires_at = ?
       WHERE id = ?`
    ).run(AGENT_LISTING_PLAN.id, AGENT_LISTING_PLAN.amountCents, t, t + AGENT_LISTING_PLAN.durationDays * 24 * 60 * 60 * 1000, id);
    db.exec("COMMIT;");
  } catch (e) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw e;
  }
  audit(user.id, "listing_agent.credit_used", "listing", id, {
    creditId: credit?.id || null, amountCents: AGENT_LISTING_PLAN.amountCents,
  });
  updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), paid: true });
}
