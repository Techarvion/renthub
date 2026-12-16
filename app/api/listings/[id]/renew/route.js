import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { LISTING_TTL_MS } from "@/lib/scheduler.js";
import { AGENT_LISTING_PLAN, LANDLORD_LISTING_PLAN } from "@/lib/pricing.js";

export const dynamic = "force-dynamic";

// Renew an active listing. Landlord listings get another free 7-day window;
// agent listings require (and consume) a new paid 4-week credit.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  const t = now();
  const isAgent = row.lister_type === "agent" || row.listing_plan === AGENT_LISTING_PLAN.id;
  let credit = null;
  if (isAgent && user.role !== "admin") {
    credit = db.prepare(
      `SELECT * FROM listing_credits
       WHERE user_id = ? AND plan = ? AND status = 'paid'
         AND (expires_at IS NULL OR expires_at > ?)
       ORDER BY paid_at ASC, created_at ASC LIMIT 1`
    ).get(user.id, AGENT_LISTING_PLAN.id, t);
    if (!credit) {
      return fail(
        "Agent listings renew with a new $8 four-week credit.",
        402,
        { code: "AGENT_PAYMENT_REQUIRED", checkoutUrl: "/pricing/agent", plan: AGENT_LISTING_PLAN.id }
      );
    }
  }

  const expiresAt = isAgent
    ? t + AGENT_LISTING_PLAN.durationDays * 24 * 60 * 60 * 1000
    : t + LISTING_TTL_MS;

  db.exec("BEGIN IMMEDIATE;");
  try {
    if (credit) {
      const consumed = db.prepare(
        `UPDATE listing_credits SET status = 'consumed', listing_id = ?, consumed_at = ?
         WHERE id = ? AND status = 'paid'`
      ).run(id, t, credit.id);
      if (consumed.changes !== 1) throw new Error("Agent renewal credit could not be consumed");
    }
    db.prepare(
      `UPDATE listings SET status='active', leased_at=NULL, leased_until=NULL, expires_at=?,
       listing_plan=?, listing_fee_cents=?, listing_paid_at=? WHERE id=?`
    ).run(
      expiresAt,
      isAgent ? AGENT_LISTING_PLAN.id : LANDLORD_LISTING_PLAN.id,
      isAgent ? AGENT_LISTING_PLAN.amountCents : 0,
      isAgent ? t : null,
      id
    );
    db.exec("COMMIT;");
  } catch (e) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw e;
  }

  audit(user.id, "listing.renew", "listing", id, {
    listerType: isAgent ? "agent" : "landlord",
    plan: isAgent ? AGENT_LISTING_PLAN.id : LANDLORD_LISTING_PLAN.id,
    amountCents: isAgent ? AGENT_LISTING_PLAN.amountCents : 0,
  });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user) });
}
