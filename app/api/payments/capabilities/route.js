import { paymentMode } from "@/lib/adapters.js";
import { ok } from "@/lib/http.js";
import { publicMobileCatalogue } from "@/lib/mobile-payments.js";
import { stripeConfigured } from "@/lib/stripe.js";

export const dynamic = "force-dynamic";

/**
 * Public payment capabilities for the web and mobile clients.
 * - paidAddons: legacy one-step add-ons on the web (sandbox only; live web uses
 *   hosted Checkout for the agent listing purchase and hides the rest).
 * - mobilePayments: in-app PaymentSheet purchases are available when Stripe and
 *   its publishable key are configured. The publishable key is public by design.
 */
export async function GET() {
  const mode = paymentMode();
  const stripe = stripeConfigured();
  const publishableKey = stripe ? String(process.env.STRIPE_PUBLISHABLE_KEY || "").trim() || null : null;
  return ok({
    mode,
    paidAddons: mode === "sandbox",
    agentListingCheckout: mode === "stripe" || mode === "gateway",
    mobilePayments: stripe && Boolean(publishableKey),
    stripePublishableKey: publishableKey,
    mobileCatalogue: publicMobileCatalogue(),
  });
}
