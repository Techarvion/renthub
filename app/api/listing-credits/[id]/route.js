import { getDb } from "@/lib/db.js";
import { requireUser, fail, ok } from "@/lib/http.js";
import { publicPlan, AGENT_LISTING_PLAN } from "@/lib/pricing.js";
import { retrieveCheckoutSession, stripeConfigured } from "@/lib/stripe.js";

export const dynamic = "force-dynamic";

function publicCredit(row) {
  return {
    id: row.id,
    plan: row.plan,
    amountCents: row.amount_cents,
    currency: row.currency,
    durationDays: row.duration_days,
    status: row.status,
    paidAt: row.paid_at,
    consumedAt: row.consumed_at,
    listingId: row.listing_id,
    expiresAt: row.expires_at,
  };
}

export async function GET(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  let row = db.prepare("SELECT * FROM listing_credits WHERE id = ?").get(id);
  if (!row) return fail("Credit not found", 404);
  if (row.user_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  // Stripe webhooks are authoritative, but the success redirect can arrive
  // before the webhook. Verify the session once so the buyer is never stuck.
  if (row.status === "pending" && row.checkout_session_id && stripeConfigured()) {
    try {
      const session = await retrieveCheckoutSession(row.checkout_session_id);
      if (session.payment_status === "paid") {
        const t = Date.now();
        db.prepare("UPDATE listing_credits SET status = 'paid', paid_at = ?, provider = 'stripe' WHERE id = ? AND status = 'pending'").run(t, id);
        db.prepare("UPDATE payments SET status = 'succeeded', updated_at = ?, intent_id = COALESCE(intent_id, ?) WHERE id = ?").run(t, session.payment_intent || row.checkout_session_id || null, row.payment_id);
        row = db.prepare("SELECT * FROM listing_credits WHERE id = ?").get(id);
      }
    } catch {
      /* leave pending; webhook will settle it */
    }
  }
  return ok({ credit: publicCredit(row), plan: publicPlan(AGENT_LISTING_PLAN) });
}
