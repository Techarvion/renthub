import { audit, getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, ok } from "@/lib/http.js";
import { addonFor } from "@/lib/mobile-payments.js";
import { AGENT_LISTING_PLAN, publicPlan } from "@/lib/pricing.js";
import { createPaymentIntent, stripeConfigured } from "@/lib/stripe.js";

export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Start an in-app payment (Android PaymentSheet). Creates the ledger rows and a
 * Stripe PaymentIntent whose metadata lets the confirm endpoint or the webhook
 * settle the benefit idempotently. The benefit is never granted here.
 */
export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  if (!stripeConfigured() || !String(process.env.STRIPE_PUBLISHABLE_KEY || "").trim()) {
    return fail("In-app payments are not configured.", 503, { code: "PAYMENTS_NOT_CONFIGURED" });
  }
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const kind = String(body?.kind || "");
  const rule = addonFor(kind);
  if (!rule) return fail("Unknown payment type.", 422, { code: "UNKNOWN_PAYMENT_KIND" });
  if (!rule.roles.includes(user.role)) {
    return fail("This payment is not available for your account.", 403, { code: "ROLE_NOT_ALLOWED" });
  }

  const db = getDb();
  let listingId = null;
  let listingTitle = null;
  if (rule.needsListing) {
    listingId = String(body?.listingId || "");
    const listing = listingId ? db.prepare("SELECT * FROM listings WHERE id = ?").get(listingId) : null;
    if (!listing) return fail("Listing not found", 404);
    if (listing.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
    listingTitle = listing.title;
  }

  const t = now();
  const paymentId = uid();
  const creditId = kind === "agent_listing" ? uid() : null;

  if (kind === "agent_listing") {
    // Same credit shape as the web checkout: usable for 30 days, consumed on publish.
    db.prepare(
      `INSERT INTO listing_credits
       (id, user_id, plan, amount_cents, currency, duration_days, status, provider, payment_id, created_at, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      creditId, user.id, AGENT_LISTING_PLAN.id, AGENT_LISTING_PLAN.amountCents,
      AGENT_LISTING_PLAN.currency, AGENT_LISTING_PLAN.durationDays,
      "pending", "stripe", paymentId, t, t + 30 * DAY_MS
    );
  }
  db.prepare(
    `INSERT INTO payments
     (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(paymentId, user.id, listingId, kind, rule.amountCents, rule.currency, "stripe", null, "pending", t, t);

  const description = listingTitle ? `${rule.label}: ${listingTitle}` : rule.label;
  try {
    const intent = await createPaymentIntent({
      amountCents: rule.amountCents,
      currency: rule.currency,
      description,
      customerEmail: user.email,
      metadata: {
        kind,
        userId: user.id,
        paymentId,
        creditId: creditId || undefined,
        listingId: listingId || undefined,
        channel: "mobile",
      },
    });
    db.prepare("UPDATE payments SET intent_id = ?, status = 'requires_confirmation', updated_at = ? WHERE id = ?").run(intent.id, now(), paymentId);
    audit(
      user.id,
      `${kind}.mobile_intent`,
      creditId ? "listing_credit" : listingId ? "listing" : "user",
      creditId || listingId || user.id,
      { provider: "stripe", channel: "mobile", amountCents: rule.amountCents, intent: intent.id }
    );
    return ok({
      kind,
      clientSecret: intent.clientSecret,
      paymentIntentId: intent.id,
      paymentId,
      creditId,
      listingId,
      amountCents: rule.amountCents,
      currency: rule.currency,
      publishableKey: String(process.env.STRIPE_PUBLISHABLE_KEY || "").trim(),
      plan: kind === "agent_listing" ? publicPlan(AGENT_LISTING_PLAN) : null,
    });
  } catch (e) {
    if (creditId) db.prepare("UPDATE listing_credits SET status = 'expired' WHERE id = ?").run(creditId);
    db.prepare("UPDATE payments SET status = 'error', updated_at = ? WHERE id = ?").run(now(), paymentId);
    return fail("Payment could not be started. Please try again.", 502, { code: e.code || "PAYMENT_INTENT_FAILED" });
  }
}
