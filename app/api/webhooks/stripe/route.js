import { getDb, now } from "@/lib/db.js";
import { applyPaidCheckout, applyPaidIntent, isCheckoutAddonKind } from "@/lib/mobile-payments.js";
import { verifyStripeSignature } from "@/lib/stripe.js";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook: activates a paid agent-listing credit, a web add-on
 * (featured badge, boost, agent badge) or an in-app PaymentSheet purchase.
 * The raw request body is required for signature verification.
 */
export async function POST(req) {
  const raw = await req.text();
  const signature = req.headers.get("stripe-signature") || "";
  if (!verifyStripeSignature(raw, signature)) {
    return Response.json({ ok: false, error: "Invalid Stripe signature" }, { status: 400 });
  }
  let event;
  try {
    event = JSON.parse(raw);
  } catch {
    return Response.json({ ok: false, error: "Invalid JSON" }, { status: 400 });
  }
  const type = String(event?.type || "");
  const object = event?.data?.object || {};
  const meta = object?.metadata && typeof object.metadata === "object" ? object.metadata : {};
  const db = getDb();

  // In-app (mobile PaymentSheet) payments settle from the PaymentIntent itself.
  // applyPaidIntent is idempotent, so the app's confirm call may race this event.
  if (type === "payment_intent.succeeded" || type === "payment_intent.payment_failed" || type === "payment_intent.canceled") {
    if (type === "payment_intent.succeeded") {
      const applied = applyPaidIntent(db, object);
      return Response.json({ ok: true, received: true, mobile: applied });
    }
    if (meta.paymentId) {
      db.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ? AND status != 'succeeded'").run(
        type === "payment_intent.canceled" ? "cancelled" : "failed",
        now(),
        String(meta.paymentId)
      );
    }
    return Response.json({ ok: true, received: true, mobile: { applied: false, kind: meta.kind || null } });
  }

  const session = object;
  const addonKind = String(meta.kind || "");

  // Web Checkout add-ons settle from the Checkout Session. The helper is
  // idempotent, so duplicate deliveries and a racing confirm path are safe.
  if (isCheckoutAddonKind(addonKind) && meta.paymentId) {
    if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
      // A completed checkout can still be awaiting an async payment method;
      // that settles later via checkout.session.async_payment_succeeded.
      if (session.payment_status === "paid") {
        const applied = applyPaidCheckout(db, session);
        return Response.json({ ok: true, received: true, checkout: applied });
      }
      return Response.json({ ok: true, received: true, pending: true, kind: addonKind });
    }
    if (type === "checkout.session.expired") {
      db.prepare("UPDATE payments SET status = 'expired', updated_at = ? WHERE id = ? AND kind = ? AND status != 'succeeded'").run(
        now(),
        String(meta.paymentId),
        addonKind
      );
      return Response.json({ ok: true, received: true, expired: true, kind: addonKind });
    }
    return Response.json({ ok: true, received: true, ignored: true });
  }

  const creditId = meta.creditId;
  if (!creditId) return Response.json({ ok: true, ignored: true });
  const row = db.prepare("SELECT * FROM listing_credits WHERE id = ?").get(creditId);
  if (!row) return Response.json({ ok: true, ignored: true });

  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    // Only mark paid when Stripe confirms the funds. A completed checkout can
    // still be awaiting an async payment method; that settles later via
    // checkout.session.async_payment_succeeded.
    if (session.payment_status === "paid") {
      const t = now();
      db.prepare("UPDATE listing_credits SET status = 'paid', paid_at = ?, provider = 'stripe', checkout_session_id = ? WHERE id = ? AND status = 'pending'").run(t, session.id || null, creditId);
      db.prepare("UPDATE payments SET status = 'succeeded', updated_at = ?, intent_id = ? WHERE id = ?").run(t, session.payment_intent || session.id || null, row.payment_id);
    }
  } else if (type === "checkout.session.expired") {
    db.prepare("UPDATE listing_credits SET status = 'expired' WHERE id = ? AND status = 'pending'").run(creditId);
    db.prepare("UPDATE payments SET status = 'expired', updated_at = ? WHERE id = ?").run(now(), row.payment_id);
  }
  return Response.json({ ok: true, received: true });
}
