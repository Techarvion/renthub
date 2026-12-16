// In-app (mobile) one-off payments settled with Stripe PaymentIntents and the
// native PaymentSheet. Web keeps using hosted Checkout for the agent listing
// credit and hides the legacy one-step add-ons; the Android app sells the same
// catalogue through PaymentSheet.
//
// Every payment is applied server-side only after Stripe confirms it
// (`applyPaidIntent`). The function is idempotent so the app's confirm call and
// the `payment_intent.succeeded` webhook can race safely.
import { audit, now } from "@/lib/db.js";
import { AGENT_LISTING_PLAN } from "@/lib/pricing.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export const FEATURED_MS = 7 * DAY_MS;
export const AGENT_BADGE_MS = 7 * DAY_MS;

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

export function publicMobileCatalogue() {
  return Object.values(MOBILE_PAYMENTS).map((p) => ({
    kind: p.kind,
    label: p.label,
    description: p.description,
    amountCents: p.amountCents,
    currency: p.currency,
  }));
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
  const claim = () =>
    db
      .prepare("UPDATE payments SET status = 'succeeded', updated_at = ?, intent_id = ? WHERE id = ? AND status != 'succeeded'")
      .run(t, intent.id || payment.intent_id || null, paymentId);

  let result;
  if (kind === "agent_listing") {
    const creditId = String(meta.creditId || "");
    const credit = db.prepare("SELECT * FROM listing_credits WHERE id = ?").get(creditId);
    if (!credit || credit.user_id !== userId) return { applied: false, reason: "credit_mismatch", kind };
    if (credit.status !== "pending" && credit.status !== "paid") return { applied: false, reason: "credit_not_pending", kind };
    const changed = claim();
    if (changed.changes === 0 && credit.status === "paid") return { applied: true, alreadyProcessed: true, kind, creditId, userId };
    db.prepare("UPDATE listing_credits SET status = 'paid', paid_at = ?, provider = 'stripe' WHERE id = ? AND status = 'pending'").run(t, creditId);
    audit(userId, "listing_credit.paid", "listing_credit", creditId, {
      provider: "stripe",
      channel: "mobile",
      amountCents: rule.amountCents,
      intent: intent.id || null,
    });
    result = { applied: true, kind, creditId, userId };
  } else if (kind === "featured_badge") {
    const listing = listingId ? db.prepare("SELECT * FROM listings WHERE id = ?").get(listingId) : null;
    if (!listing || listing.landlord_id !== userId) return { applied: false, reason: "listing_mismatch", kind };
    const changed = claim();
    if (changed.changes === 0) return { applied: true, alreadyProcessed: true, kind, listingId };
    db.prepare("UPDATE listings SET featured = 1, featured_until = ? WHERE id = ?").run(t + FEATURED_MS, listingId);
    audit(userId, "listing.feature", "listing", listingId, {
      provider: "stripe",
      channel: "mobile",
      amountCents: rule.amountCents,
      intent: intent.id || null,
      until: t + FEATURED_MS,
    });
    result = { applied: true, kind, listingId, featuredUntil: t + FEATURED_MS, userId };
  } else if (kind === "boost") {
    const listing = listingId ? db.prepare("SELECT * FROM listings WHERE id = ?").get(listingId) : null;
    if (!listing || listing.landlord_id !== userId) return { applied: false, reason: "listing_mismatch", kind };
    const changed = claim();
    if (changed.changes === 0) return { applied: true, alreadyProcessed: true, kind, listingId };
    db.prepare("UPDATE listings SET premium = 1, featured = 1, pinned = 0 WHERE id = ?").run(listingId);
    audit(userId, "listing.boost", "listing", listingId, {
      provider: "stripe",
      channel: "mobile",
      amountCents: rule.amountCents,
      intent: intent.id || null,
    });
    result = { applied: true, kind, listingId, userId };
  } else if (kind === "agent_badge") {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
    if (!user) return { applied: false, reason: "user_missing", kind };
    const changed = claim();
    if (changed.changes === 0) return { applied: true, alreadyProcessed: true, kind, userId };
    db.prepare("UPDATE users SET agent_badge_until = ? WHERE id = ?").run(t + AGENT_BADGE_MS, userId);
    audit(userId, "agent.badge", "user", userId, {
      provider: "stripe",
      channel: "mobile",
      amountCents: rule.amountCents,
      intent: intent.id || null,
      until: t + AGENT_BADGE_MS,
    });
    result = { applied: true, kind, userId, agentBadgeUntil: t + AGENT_BADGE_MS };
  } else {
    return { applied: false, reason: "unsupported_kind", kind };
  }
  return result;
}
