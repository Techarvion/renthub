import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok } from "@/lib/http.js";
import { createCheckoutSession, stripeConfigured } from "@/lib/stripe.js";
import { addonFor, applySandboxAddon } from "@/lib/mobile-payments.js";

export const dynamic = "force-dynamic";

// Agent badge, $8 AUD for one week. It marks the agent on every listing they
// publish while active; it is not a listing placement and does not touch any
// listing's featured status. Web pays through hosted Stripe Checkout; the badge
// is granted by the webhook only after Stripe confirms payment.
const KIND = "agent_badge";

function baseUrl(req) {
  return String(process.env.APP_URL || req.nextUrl.origin).replace(/\/+$/, "");
}

function sandboxAllowed() {
  return process.env.PAYMENTS_ALLOW_SANDBOX === "1" || process.env.NODE_ENV !== "production";
}

/** Current agent badge state for the signed-in account (dashboard display). */
export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const row = getDb().prepare("SELECT agent_badge_until FROM users WHERE id = ?").get(user.id);
  const until = row?.agent_badge_until || null;
  return ok({ agentBadge: !!(until && until > now()), agentBadgeUntil: until });
}

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  if (user.role !== "agent" && user.role !== "admin") {
    return fail("The agent badge is available to agent accounts.", 403);
  }
  const db = getDb();
  const rule = addonFor(KIND);
  const stripe = stripeConfigured();
  if (!stripe && !sandboxAllowed()) {
    return fail("Payments are not configured. Add Stripe credentials before selling the agent badge.", 503, { code: "PAYMENTS_NOT_CONFIGURED" });
  }

  const paymentId = uid();
  const t = now();
  db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  ).run(paymentId, user.id, null, KIND, rule.amountCents, rule.currency, stripe ? "stripe" : "sandbox", null, "pending", t, t);

  if (stripe) {
    try {
      const base = baseUrl(req);
      const session = await createCheckoutSession({
        amountCents: rule.amountCents,
        currency: rule.currency,
        productName: rule.label,
        description: rule.description,
        customerEmail: user.email,
        metadata: { paymentId, kind: KIND, userId: user.id },
        successUrl: `${base}/dashboard?checkout=success&kind=${KIND}`,
        cancelUrl: `${base}/dashboard?checkout=cancelled`,
      });
      db.prepare("UPDATE payments SET intent_id = ?, updated_at = ? WHERE id = ?").run(session.id, now(), paymentId);
      audit(user.id, "agent.badge.checkout", "user", user.id, {
        provider: "stripe",
        amountCents: rule.amountCents,
        sessionId: session.id,
        paymentId,
      });
      return ok({ checkoutUrl: session.url, paymentId, paid: false });
    } catch (e) {
      db.prepare("UPDATE payments SET status = 'error', updated_at = ? WHERE id = ?").run(now(), paymentId);
      return fail("Checkout could not be created. Please try again.", 502, { code: e.code || "CHECKOUT_FAILED" });
    }
  }

  // Development/test sandbox: make the paid state explicit and receipted.
  const applied = applySandboxAddon(db, { kind: KIND, userId: user.id, paymentId });
  if (!applied.applied) {
    db.prepare("UPDATE payments SET status = 'error', updated_at = ? WHERE id = ?").run(now(), paymentId);
    return fail("Payment could not be completed. The agent badge was not added.", 500, { code: "PAYMENT_SETTLE_FAILED" });
  }
  return ok({ paid: true, sandbox: true, paymentId, agentBadgeUntil: applied.agentBadgeUntil });
}
