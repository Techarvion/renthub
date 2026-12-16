import { getDb } from "@/lib/db.js";
import { requireUser, readJson, fail, ok } from "@/lib/http.js";
import { applyPaidIntent } from "@/lib/mobile-payments.js";
import { retrievePaymentIntent, stripeConfigured } from "@/lib/stripe.js";

export const dynamic = "force-dynamic";

/**
 * Confirm an in-app PaymentSheet purchase after the sheet reports success.
 * The PaymentIntent is re-fetched from Stripe (never trusted from the client),
 * checked against the signed-in user, then applied. Safe to call twice: the
 * `payment_intent.succeeded` webhook uses the same idempotent apply helper.
 */
export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const intentId = String(body?.paymentIntentId || "").trim();
  if (!intentId || !intentId.startsWith("pi_")) return fail("A payment intent id is required");
  if (!stripeConfigured()) return fail("Payments are not configured.", 503, { code: "PAYMENTS_NOT_CONFIGURED" });

  let intent;
  try {
    intent = await retrievePaymentIntent(intentId);
  } catch {
    return fail("Payment could not be verified. Please try again.", 502, { code: "PAYMENT_LOOKUP_FAILED" });
  }
  if (!intent || intent.id !== intentId) return fail("Payment could not be verified.", 502, { code: "PAYMENT_LOOKUP_FAILED" });
  const meta = intent.metadata || {};
  if (meta.userId !== user.id) return fail("Not permitted", 403);
  if (intent.status !== "succeeded") {
    // Still processing at the card network: tell the app to keep waiting.
    return ok({ kind: meta.kind || null, applied: false, status: intent.status || "unknown" });
  }
  const result = applyPaidIntent(getDb(), intent);
  if (!result.applied) {
    return fail(
      "Payment could not be applied automatically. Contact support with reference " + intentId,
      409,
      { code: "PAYMENT_NOT_APPLIED" }
    );
  }
  return ok({ ...result, paymentIntentId: intentId });
}
