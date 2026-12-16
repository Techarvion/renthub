import { getDb, now, uid, audit } from "@/lib/db.js";
import { requireUser, readJson, fail, ok } from "@/lib/http.js";
import { AGENT_LISTING_PLAN, publicPlan } from "@/lib/pricing.js";
import { createCheckoutSession, stripeConfigured } from "@/lib/stripe.js";

export const dynamic = "force-dynamic";

function baseUrl(req) {
  return String(process.env.APP_URL || req.nextUrl.origin).replace(/\/+$/, "");
}

function sandboxAllowed() {
  return process.env.PAYMENTS_ALLOW_SANDBOX === "1" || process.env.NODE_ENV !== "production";
}

function publicCredit(row) {
  return {
    id: row.id,
    plan: row.plan,
    amountCents: row.amount_cents,
    currency: row.currency,
    durationDays: row.duration_days,
    status: row.status,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    consumedAt: row.consumed_at,
    listingId: row.listing_id,
    expiresAt: row.expires_at,
  };
}

/** Current seller's credits + the active agent plan. */
export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  if (!["landlord", "agent", "admin"].includes(user.role)) return fail("Only landlords and agents can buy listing credits", 403);
  const db = getDb();
  const rows = db.prepare(
    `SELECT * FROM listing_credits
     WHERE user_id = ? AND status IN ('pending','paid')
     ORDER BY created_at DESC LIMIT 20`
  ).all(user.id);
  const paid = rows.filter((r) => r.status === "paid" && (!r.expires_at || r.expires_at > now()));
  return ok({
    plan: publicPlan(AGENT_LISTING_PLAN),
    credits: rows.map(publicCredit),
    available: paid.length,
    stripeConfigured: stripeConfigured(),
    sandbox: !stripeConfigured() && sandboxAllowed(),
  });
}

/**
 * Start a $8 four-week agent listing purchase.
 * - Stripe configured: returns a hosted Checkout URL; the webhook marks paid.
 * - Development/test sandbox: marks paid immediately so the flow is testable.
 * - Production without a provider: refuses rather than giving a free listing.
 */
export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  if (!["landlord", "agent", "admin"].includes(user.role)) return fail("Only landlords and agents can buy listing credits", 403);
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const requestedPlan = String(body?.plan || AGENT_LISTING_PLAN.id);
  if (requestedPlan !== AGENT_LISTING_PLAN.id) return fail("Unknown listing plan", 422);

  const db = getDb();
  const creditId = uid();
  const paymentId = uid();
  const t = now();
  const expiresAt = t + 30 * 24 * 60 * 60 * 1000; // credit is usable for 30 days
  db.prepare(
    `INSERT INTO listing_credits
     (id, user_id, plan, amount_cents, currency, duration_days, status, provider, payment_id, created_at, expires_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    creditId, user.id, AGENT_LISTING_PLAN.id, AGENT_LISTING_PLAN.amountCents,
    AGENT_LISTING_PLAN.currency, AGENT_LISTING_PLAN.durationDays,
    stripeConfigured() ? "pending" : "pending", stripeConfigured() ? "stripe" : "sandbox",
    paymentId, t, expiresAt
  );
  db.prepare(
    `INSERT INTO payments
     (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(paymentId, user.id, null, "agent_listing", AGENT_LISTING_PLAN.amountCents, AGENT_LISTING_PLAN.currency, stripeConfigured() ? "stripe" : "sandbox", null, "pending", t, t);

  if (stripeConfigured()) {
    try {
      const base = baseUrl(req);
      const session = await createCheckoutSession({
        amountCents: AGENT_LISTING_PLAN.amountCents,
        currency: AGENT_LISTING_PLAN.currency,
        productName: AGENT_LISTING_PLAN.name,
        description: AGENT_LISTING_PLAN.description,
        customerEmail: user.email,
        metadata: { creditId, paymentId, userId: user.id, plan: AGENT_LISTING_PLAN.id },
        successUrl: `${base}/dashboard/listings/new?credit=${encodeURIComponent(creditId)}&session_id={CHECKOUT_SESSION_ID}`,
        cancelUrl: `${base}/pricing/agent?checkout=cancelled&credit=${encodeURIComponent(creditId)}`,
      });
      db.prepare("UPDATE listing_credits SET checkout_session_id = ?, provider = 'stripe' WHERE id = ?").run(session.id, creditId);
      db.prepare("UPDATE payments SET intent_id = ?, provider = 'stripe', status = 'requires_confirmation', updated_at = ? WHERE id = ?").run(session.id, now(), paymentId);
      audit(user.id, "listing_credit.checkout", "listing_credit", creditId, { provider: "stripe", amountCents: AGENT_LISTING_PLAN.amountCents, sessionId: session.id });
      return ok({ checkoutUrl: session.url, creditId, paymentId, plan: publicPlan(AGENT_LISTING_PLAN), paid: false });
    } catch (e) {
      db.prepare("UPDATE listing_credits SET status = 'expired' WHERE id = ?").run(creditId);
      db.prepare("UPDATE payments SET status = 'error', updated_at = ? WHERE id = ?").run(now(), paymentId);
      return fail("Checkout could not be created. Please try again.", 502, { code: e.code || "CHECKOUT_FAILED" });
    }
  }

  if (!sandboxAllowed()) {
    db.prepare("UPDATE listing_credits SET status = 'expired' WHERE id = ?").run(creditId);
    db.prepare("UPDATE payments SET status = 'error', updated_at = ? WHERE id = ?").run(now(), paymentId);
    return fail("Payments are not configured. Add Stripe credentials before selling agent listings.", 503, { code: "PAYMENTS_NOT_CONFIGURED" });
  }

  // Development/test sandbox: make the paid state explicit and receipted.
  db.prepare("UPDATE listing_credits SET status = 'paid', paid_at = ? WHERE id = ?").run(t, creditId);
  db.prepare("UPDATE payments SET status = 'succeeded', updated_at = ? WHERE id = ?").run(t, paymentId);
  audit(user.id, "listing_credit.sandbox_paid", "listing_credit", creditId, { amountCents: AGENT_LISTING_PLAN.amountCents });
  const credit = db.prepare("SELECT * FROM listing_credits WHERE id = ?").get(creditId);
  return ok({ paid: true, sandbox: true, credit: publicCredit(credit), plan: publicPlan(AGENT_LISTING_PLAN) });
}
