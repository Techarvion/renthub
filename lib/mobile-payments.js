// One-off add-on payments: the Android app settles via Stripe PaymentIntents
// and the native PaymentSheet; the web settles the same catalogue through
// hosted Stripe Checkout (the agent listing credit has its own web path in
// /api/listing-credits + listing_credits).
//
// Every payment is applied server-side only after Stripe confirms it
// (`applyPaidIntent` for PaymentIntents, `applyPaidCheckout` for Checkout
// Sessions). Both are idempotent so the app's confirm call, the webhook and
// duplicate webhook deliveries can race safely. The three add-on benefits are
// applied by one shared helper so mobile and web cannot drift apart.
import { audit, now } from "@/lib/db.js";
import { AGENT_LISTING_PLAN } from "@/lib/pricing.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const FEATURED_MS = 7 * DAY_MS;
export const AGENT_BADGE_MS = 7 * DAY_MS;

// Add-ons sold through hosted Stripe Checkout on the web. `agent_listing` is
// excluded: it is a listing credit settled from listing_credits, not a
// listing/user badge.
export const CHECKOUT_ADDON_KINDS = Object.freeze(["featured_badge", "boost", "agent_badge"]);

export const MOBILE_PAYMENTS = Object.freeze({
  agent_listing: {
    kind: "agent_listing",
    label: AGENT_LISTING_PLAN.name,
    description: AGENT_LISTING_PLAN.description,
    amountCents: AGENT_LISTING_PLAN.amountCents,
    currency: "aud",
    roles: ["landlord", "agent", "admin"],
  },
  featured_badge: {
    kind: "featured_badge",
    label: "Featured badge — 7 days",
    description: "Featured badge on the listing and top placement for 7 days.",
    amountCents: 800,
    currency: "aud",
    roles: ["landlord", "agent", "admin"],
    needsListing: true,
  },
  boost: {
    kind: "boost",
    label: "Premium Boost",
    description: "Premium placement, featured badge and top-of-feed boost.",
    amountCents: 1999,
    currency: "aud",
    roles: ["landlord", "agent", "admin"],
    needsListing: true,
  },
  agent_badge: {
    kind: "agent_badge",
    label: "Agent badge — 7 days",
    description: "Agent badge shown on every listing you publish while active.",
    amountCents: 800,
    currency: "aud",
    roles: ["agent", "admin"],
  },
});

export function addonFor(kind) {
  return MOBILE_PAYMENTS[String(kind || "")] || null;
}

export function isCheckoutAddonKind(kind) {
  return CHECKOUT_ADDON_KINDS.includes(String(kind || ""));
}

export function publicMobileCatalogue() {
  return Object.values(MOBILE_PAYMENTS).map((p) => ({
    kind: p.kind,
    label: p.label,
    description: p.description,
    amountCents: p.amountCents,
    currency: p.currency,
  }));
}

function claimPayment(db, { paymentId, intentId, t }) {
  return db
    .prepare("UPDATE payments SET status = 'succeeded', updated_at = ?, intent_id = ? WHERE id = ? AND status != 'succeeded'")
    .run(t, intentId || null, paymentId);
}

/**
 * Grant one of the three add-on benefits after the caller has validated the
 * payment and claimed its ledger row. Shared by mobile PaymentIntents, web
 * Checkout Sessions and the dev sandbox so all channels apply the same
 * listing/user changes and write the same audit shape.
 */
function applyAddonBenefit(db, { kind, rule, userId, listingId, paymentId, provider, channel, intentId, auditIntentId, t }) {
  if (kind === "featured_badge") {
    const listing = listingId ? db.prepare("SELECT * FROM listings WHERE id = ?").get(listingId) : null;
    if (!listing || listing.landlord_id !== userId) return { applied: false, reason: "listing_mismatch", kind };
    const changed = claimPayment(db, { paymentId, intentId, t });
    if (changed.changes === 0) return { applied: true, alreadyProcessed: true, kind, listingId };
    db.prepare("UPDATE listings SET featured = 1, featured_until = ? WHERE id = ?").run(t + FEATURED_MS, listingId);
    audit(userId, "listing.feature", "listing", listingId, {
      provider,
      channel,
      amountCents: rule.amountCents,
      intent: auditIntentId,
      until: t + FEATURED_MS,
    });
    return { applied: true, kind, listingId, featuredUntil: t + FEATURED_MS, userId };
  }
  if (kind === "boost") {
    const listing = listingId ? db.prepare("SELECT * FROM listings WHERE id = ?").get(listingId) : null;
    if (!listing || listing.landlord_id !== userId) return { applied: false, reason: "listing_mismatch", kind };
    const changed = claimPayment(db, { paymentId, intentId, t });
    if (changed.changes === 0) return { applied: true, alreadyProcessed: true, kind, listingId };
    db.prepare("UPDATE listings SET premium = 1, featured = 1, pinned = 0 WHERE id = ?").run(listingId);
    audit(userId, "listing.boost", "listing", listingId, {
      provider,
      channel,
      amountCents: rule.amountCents,
      intent: auditIntentId,
    });
    return { applied: true, kind, listingId, userId };
  }
  if (kind === "agent_badge") {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!user) return { applied: false, reason: "user_missing", kind };
    const changed = claimPayment(db, { paymentId, intentId, t });
    if (changed.changes === 0) return { applied: true, alreadyProcessed: true, kind, userId };
    db.prepare("UPDATE users SET agent_badge_until = ? WHERE id = ?").run(t + AGENT_BADGE_MS, userId);
    audit(userId, "agent.badge", "user", userId, {
      provider,
      channel,
      amountCents: rule.amountCents,
      intent: auditIntentId,
      until: t + AGENT_BADGE_MS,
    });
    return { applied: true, kind, userId, agentBadgeUntil: t + AGENT_BADGE_MS };
  }
  return { applied: false, reason: "unsupported_kind", kind };
}

/**
 * Apply a succeeded Stripe PaymentIntent created by /api/payments/mobile-intent.
 * Returns { applied, alreadyProcessed?, kind, ... }. Throws on an inconsistent
 * ledger row so the caller can report an error instead of granting twice.
 */
export function applyPaidIntent(db, intent) {
  if (!intent || typeof intent !== "object") return { applied: false, reason: "missing_intent" };
  const meta = intent.metadata && typeof intent.metadata === "object" ? intent.metadata : {};
  const kind = String(meta.kind || "");
  const rule = addonFor(kind);
  // Not a mobile payment (e.g. the web checkout session flow handles those).
  if (!rule || !meta.paymentId) return { applied: false, reason: "not_mobile_payment", kind };
  if (intent.status !== "succeeded") return { applied: false, reason: "not_succeeded", kind };
  if (Number(intent.amount) !== rule.amountCents || String(intent.currency || "").toLowerCase() !== rule.currency) {
    return { applied: false, reason: "amount_mismatch", kind };
  }

  const paymentId = String(meta.paymentId);
  const userId = String(meta.userId || "");
  const listingId = meta.listingId ? String(meta.listingId) : null;
  const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId);
  if (!payment || payment.user_id !== userId) return { applied: false, reason: "payment_mismatch", kind };
  if (payment.kind !== kind) return { applied: false, reason: "kind_mismatch", kind };

  const t = now();
  if (kind === "agent_listing") {
    const creditId = String(meta.creditId || "");
    const credit = db.prepare("SELECT * FROM listing_credits WHERE id = ?").get(creditId);
    if (!credit || credit.user_id !== userId) return { applied: false, reason: "credit_mismatch", kind };
    if (credit.status !== "pending" && credit.status !== "paid") return { applied: false, reason: "credit_not_pending", kind };
    const changed = claimPayment(db, { paymentId, intentId: intent.id || payment.intent_id || null, t });
    if (changed.changes === 0 && credit.status === "paid") return { applied: true, alreadyProcessed: true, kind, creditId, userId };
    db.prepare("UPDATE listing_credits SET status = 'paid', paid_at = ?, provider = 'stripe' WHERE id = ? AND status = 'pending'").run(t, creditId);
    audit(userId, "listing_credit.paid", "listing_credit", creditId, {
      provider: "stripe",
      channel: "mobile",
      amountCents: rule.amountCents,
      intent: intent.id || null,
    });
    return { applied: true, kind, creditId, userId };
  }

  // Featured badge, boost and agent badge share their benefit application with
  // the web Checkout settlement below.
  return applyAddonBenefit(db, {
    kind,
    rule,
    userId,
    listingId,
    paymentId,
    provider: "stripe",
    channel: "mobile",
    intentId: intent.id || payment.intent_id || null,
    auditIntentId: intent.id || null,
    t,
  });
}

/**
 * Settle a web add-on from a hosted Stripe Checkout Session. The caller must
 * only pass a session Stripe reports as paid (the webhook gates on
 * `payment_status === "paid"`); this re-checks it so the helper is safe on its
 * own. Returns the same shape as `applyPaidIntent` and is idempotent.
 */
export function applyPaidCheckout(db, session) {
  if (!session || typeof session !== "object") return { applied: false, reason: "missing_session" };
  const meta = session.metadata && typeof session.metadata === "object" ? session.metadata : {};
  const kind = String(meta.kind || "");
  if (!isCheckoutAddonKind(kind)) return { applied: false, reason: "not_checkout_addon", kind };
  if (session.payment_status !== "paid") return { applied: false, reason: "not_paid", kind };
  const rule = addonFor(kind);
  const paymentId = String(meta.paymentId || "");
  const userId = String(meta.userId || "");
  const listingId = meta.listingId ? String(meta.listingId) : null;
  if (!paymentId || !userId) return { applied: false, reason: "metadata_incomplete", kind };
  if (Number(session.amount_total) !== rule.amountCents || String(session.currency || "").toLowerCase() !== rule.currency) {
    return { applied: false, reason: "amount_mismatch", kind };
  }

  const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId);
  if (!payment || payment.user_id !== userId) return { applied: false, reason: "payment_mismatch", kind };
  if (payment.kind !== kind) return { applied: false, reason: "kind_mismatch", kind };
  if (Number(payment.amount_cents) !== rule.amountCents || String(payment.currency || "").toLowerCase() !== rule.currency) {
    return { applied: false, reason: "amount_mismatch", kind };
  }
  if (rule.needsListing) {
    if (!listingId || payment.listing_id !== listingId) return { applied: false, reason: "listing_mismatch", kind };
  } else if (listingId || payment.listing_id) {
    return { applied: false, reason: "listing_mismatch", kind };
  }

  const t = now();
  const intentId = session.payment_intent || session.id || null;
  return applyAddonBenefit(db, {
    kind,
    rule,
    userId,
    listingId,
    paymentId,
    provider: "stripe",
    channel: "web",
    intentId,
    auditIntentId: intentId,
    t,
  });
}

/**
 * Development/test sandbox settlement for a web add-on. Used only when Stripe
 * is not configured and the environment explicitly allows the sandbox. The
 * route has already created the pending payments row; this claims it and
 * applies the benefit with an honest sandbox audit trail.
 */
export function applySandboxAddon(db, { kind, userId, listingId = null, paymentId }) {
  if (!isCheckoutAddonKind(kind)) return { applied: false, reason: "unsupported_kind", kind };
  const rule = addonFor(kind);
  const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(String(paymentId || ""));
  if (!payment || payment.user_id !== userId) return { applied: false, reason: "payment_mismatch", kind };
  if (payment.kind !== kind) return { applied: false, reason: "kind_mismatch", kind };
  if (rule.needsListing) {
    if (!listingId || payment.listing_id !== listingId) return { applied: false, reason: "listing_mismatch", kind };
  } else if (listingId || payment.listing_id) {
    return { applied: false, reason: "listing_mismatch", kind };
  }
  const t = now();
  return applyAddonBenefit(db, {
    kind,
    rule,
    userId,
    listingId: listingId || null,
    paymentId,
    provider: "sandbox",
    channel: "web",
    intentId: null,
    auditIntentId: null,
    t,
  });
}
