import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { createCheckoutSession, stripeConfigured } from "@/lib/stripe.js";
import { addonFor, applySandboxAddon } from "@/lib/mobile-payments.js";

export const dynamic = "force-dynamic";

// One-week featured badge, $8 AUD, paid through hosted Stripe Checkout on the
// web. The badge is granted by the webhook only after Stripe confirms payment;
// the dev sandbox settles the pending row immediately when Stripe is absent.
const KIND = "featured_badge";

function baseUrl(req) {
  return String(process.env.APP_URL || req.nextUrl.origin).replace(/\/+$/, "");
}

function sandboxAllowed() {
  return process.env.PAYMENTS_ALLOW_SANDBOX === "1" || process.env.NODE_ENV !== "production";
}

export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  const rule = addonFor(KIND);
  const stripe = stripeConfigured();
  if (!stripe && !sandboxAllowed()) {
    return fail("Payments are not configured. Add Stripe credentials before selling featured badges.", 503, { code: "PAYMENTS_NOT_CONFIGURED" });
  }

  const paymentId = uid();
  const t = now();
  db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  ).run(paymentId, user.id, id, KIND, rule.amountCents, rule.currency, stripe ? "stripe" : "sandbox", null, "pending", t, t);

  if (stripe) {
    try {
      const base = baseUrl(req);
      const session = await createCheckoutSession({
        amountCents: rule.amountCents,
        currency: rule.currency,
        productName: rule.label,
        description: `${rule.description} Listing: ${row.title}`,
        customerEmail: user.email,
        metadata: { paymentId, kind: KIND, userId: user.id, listingId: id },
        successUrl: `${base}/dashboard?checkout=success&kind=${KIND}`,
        cancelUrl: `${base}/dashboard?checkout=cancelled`,
      });
      db.prepare("UPDATE payments SET intent_id = ?, updated_at = ? WHERE id = ?").run(session.id, now(), paymentId);
      audit(user.id, "listing.feature.checkout", "listing", id, {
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
  const applied = applySandboxAddon(db, { kind: KIND, userId: user.id, listingId: id, paymentId });
  if (!applied.applied) {
    db.prepare("UPDATE payments SET status = 'error', updated_at = ? WHERE id = ?").run(now(), paymentId);
    return fail("Payment could not be completed. The listing was not featured.", 500, { code: "PAYMENT_SETTLE_FAILED" });
  }
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({
    paid: true,
    sandbox: true,
    paymentId,
    listing: publicListing(updated, user),
    featuredUntil: applied.featuredUntil,
  });
}
