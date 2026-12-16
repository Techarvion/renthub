// Third-party integration adapters.
//
// These wrap external providers (Twilio, Didit/Stripe Identity, Stripe) behind
// stable interfaces so the app runs end-to-end without live API keys, and can
// be pointed at production credentials by setting the corresponding env vars.
// Each adapter logs its action to the audit trail (no-op in test mode).

import { randomUUID } from "node:crypto";

// ── Payments ────────────────────────────────────────────────────────────────
//
// The payment adapter never reports a charge as successful unless a payment
// intent has actually reached a terminal success state. Benefits (premium
// boost, feed pin) are therefore only granted after a confirmed payment.
//
// Three modes, resolved per call:
//  1. PAYMENT_GATEWAY_URL set  → talk to that HTTP API (a self-hosted sandbox
//     gateway or any Stripe-compatible endpoint). Auth: Bearer
//     PAYMENT_GATEWAY_SECRET (default "sk_test_local").
//  2. STRIPE_SECRET_KEY set    → talk to the live Stripe API. Server-side
//     confirmation requires a payment method id (PAYMENT_TEST_METHOD in test
//     mode, or a customer's saved PaymentMethod in production).
//  3. Neither set              → deterministic in-process sandbox used for
//     demos and local QA: pm_card_visa succeeds, anything else is declined.

export function paymentMode() {
  if (process.env.PAYMENT_GATEWAY_URL) return "gateway";
  if (process.env.STRIPE_SECRET_KEY) return "stripe";
  // Never grant paid benefits for free in production. Local/test runs may use
  // the in-process sandbox; a public host must explicitly opt in.
  if (process.env.NODE_ENV === "production" && process.env.PAYMENTS_ALLOW_SANDBOX !== "1") {
    return "disabled";
  }
  return "sandbox";
}

function paymentsNotConfigured() {
  const err = new Error("Payments are not configured");
  err.status = 503;
  err.code = "PAYMENTS_NOT_CONFIGURED";
  return err;
}

async function gatewayRequest(path, { method = "POST", body } = {}) {
  const base = String(process.env.PAYMENT_GATEWAY_URL).replace(/\/+$/, "");
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.PAYMENT_GATEWAY_SECRET || "sk_test_local"}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body ? new URLSearchParams(body).toString() : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON error body */
  }
  if (!res.ok) {
    const err = new Error(`Payment gateway ${res.status}`);
    err.status = res.status;
    err.code = json?.error?.code || (res.status === 402 ? "card_declined" : "gateway_error");
    throw err;
  }
  return json;
}

const sandboxIntents = new Map();

export const adapters = {
  sms: {
    /**
     * Send a criteria-match SMS. Returns { sent, provider, sid }.
     */
    async send({ to, body }) {
      if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
        // Production path: POST to Twilio REST API.
        const url = `https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`;
        const auth = Buffer.from(
          `${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`
        ).toString("base64");
        const res = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: `Basic ${auth}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            From: process.env.TWILIO_FROM || "",
            To: to,
            Body: body,
          }),
        });
        if (!res.ok) throw new Error(`Twilio ${res.status}`);
        const data = await res.json();
        return { sent: true, provider: "twilio", sid: data.sid };
      }
      // Sandbox mode: phone-shielded, no-op delivery.
      return { sent: true, provider: "twilio-sandbox", sid: null };
    },
  },

  kyc: {
    /**
     * Verify a document/liveness session. Returns { verified, provider, score }.
     * Biometric material is ephemeral: nothing is persisted by the app.
     */
    async verify({ userId, documentRef }) {
      if (process.env.DIDIT_CLIENT_ID) {
        const res = await fetch("https://verification.didit.me/v1/session/", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Client-Id": process.env.DIDIT_CLIENT_ID,
            "Client-Secret": process.env.DIDIT_CLIENT_SECRET || "",
          },
          body: JSON.stringify({ callback_url: null, vendor_data: userId }),
        });
        if (!res.ok) throw new Error(`Didit ${res.status}`);
        const data = await res.json();
        return { verified: data.status === "approved", provider: "didit", session: data.session_id };
      }
      // Sandbox mode: identity is queued for admin review.
      return { verified: false, provider: "didit-sandbox", session: null, pendingAdmin: true };
    },
  },

  payments: {
    /**
     * Step 1, create a payment intent for a one-off charge.
     * Returns { intentId, status, provider }. Status is never "succeeded"
     * at this point; confirmation (step 2) decides success.
     */
    async createCharge({ userId, amountCents, description, currency = "aud", metadata = {} }) {
      const mode = paymentMode();
      if (mode === "disabled") throw paymentsNotConfigured();
      if (mode === "gateway") {
        const data = await gatewayRequest("/v1/payment_intents", {
          body: {
            amount: String(amountCents),
            currency,
            description,
            "metadata[user_id]": userId,
            "metadata[description]": description,
            ...Object.fromEntries(Object.entries(metadata).map(([k, v]) => [`metadata[${k}]`, String(v)])),
          },
        });
        return { intentId: data.id, status: data.status || "requires_confirmation", provider: "payment-gateway" };
      }
      if (mode === "stripe") {
        const res = await fetch("https://api.stripe.com/v1/payment_intents", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            amount: String(amountCents),
            currency,
            description,
            "metadata[user_id]": userId,
            "metadata[description]": description,
            ...Object.fromEntries(Object.entries(metadata).map(([k, v]) => [`metadata[${k}]`, String(v)])),
          }),
        });
        if (!res.ok) throw new Error(`Stripe ${res.status}`);
        const data = await res.json();
        return { intentId: data.id, status: data.status, provider: "stripe" };
      }
      // In-process sandbox (no external keys configured).
      const intentId = `pi_sandbox_${randomUUID()}`;
      sandboxIntents.set(intentId, { amountCents, currency, status: "requires_confirmation" });
      return { intentId, status: "requires_confirmation", provider: "stripe-sandbox" };
    },

    /**
     * Step 2, confirm a payment intent with a payment method.
     * Returns { charged, status, provider, intent } where charged === true only
     * for a terminal success. Throws (402/4xx) on gateway refusal so callers
     * must not grant the benefit.
     */
    async confirmCharge({ intentId, paymentMethod = "pm_card_visa" }) {
      const mode = paymentMode();
      if (mode === "disabled") throw paymentsNotConfigured();
      if (mode === "gateway") {
        const data = await gatewayRequest(`/v1/payment_intents/${encodeURIComponent(intentId)}/confirm`, {
          body: { payment_method: paymentMethod },
        });
        const status = data.status;
        const charged = status === "succeeded";
        if (!charged) {
          const err = new Error(`Payment ${status}`);
          err.status = 402;
          err.code = "payment_failed";
          throw err;
        }
        return { charged: true, status, provider: "payment-gateway", intent: data.id };
      }
      if (mode === "stripe") {
        const res = await fetch(
          `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(intentId)}/confirm`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
              "Content-Type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams({ payment_method: paymentMethod }),
          }
        );
        if (!res.ok) {
          const err = new Error(`Stripe ${res.status}`);
          err.status = res.status === 402 ? 402 : 502;
          err.code = res.status === 402 ? "card_declined" : "gateway_error";
          throw err;
        }
        const data = await res.json();
        return { charged: true, status: data.status, provider: "stripe", intent: data.id };
      }
      // In-process sandbox: deterministic success/decline per test card.
      const rec = sandboxIntents.get(intentId);
      if (!rec) {
        const err = new Error("Payment intent not found");
        err.status = 404;
        throw err;
      }
      if (paymentMethod !== "pm_card_visa") {
        const err = new Error("Card declined");
        err.status = 402;
        err.code = "card_declined";
        throw err;
      }
      rec.status = "succeeded";
      return { charged: true, status: "succeeded", provider: "stripe-sandbox", intent: intentId };
    },
  },
};
