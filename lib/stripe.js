// Minimal server-side Stripe Checkout + webhook helper.
//
// The app deliberately uses Stripe Checkout (hosted) rather than collecting
// card details itself: it keeps the project out of PCI card-data scope and
// works on web and mobile browsers. No Stripe SDK is required; the REST API is
// called with the server-side secret key.
import crypto from "node:crypto";

export function stripeConfigured() {
  return Boolean(String(process.env.STRIPE_SECRET_KEY || "").trim());
}

function secretKey() {
  const key = String(process.env.STRIPE_SECRET_KEY || "").trim();
  if (!key) throw new Error("Stripe is not configured");
  return key;
}

async function stripePost(path, body) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secretKey()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    signal: AbortSignal.timeout(20000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Stripe ${res.status}`);
    err.status = res.status === 402 ? 402 : 502;
    err.code = json?.error?.code || "stripe_error";
    throw err;
  }
  return json;
}

/**
 * Create a hosted Stripe Checkout Session for one paid listing.
 * Returns { id, url, status, paymentStatus }.
 */
export async function createCheckoutSession({
  amountCents,
  currency = "aud",
  productName,
  description,
  customerEmail,
  metadata = {},
  successUrl,
  cancelUrl,
}) {
  const body = new URLSearchParams();
  body.set("mode", "payment");
  body.set("success_url", successUrl);
  body.set("cancel_url", cancelUrl);
  body.set("line_items[0][quantity]", "1");
  body.set("line_items[0][price_data][currency]", currency);
  body.set("line_items[0][price_data][unit_amount]", String(amountCents));
  body.set("line_items[0][price_data][product_data][name]", productName);
  if (description) body.set("line_items[0][price_data][product_data][description]", description);
  if (customerEmail) body.set("customer_email", customerEmail);
  body.set("payment_intent_data[description]", productName);
  if (customerEmail) body.set("payment_intent_data[receipt_email]", customerEmail);
  Object.entries(metadata).forEach(([key, value]) => {
    if (value !== undefined && value !== null) body.set(`metadata[${key}]`, String(value));
  });
  const session = await stripePost("checkout/sessions", body);
  return {
    id: session.id,
    url: session.url,
    status: session.status,
    paymentStatus: session.payment_status,
    provider: "stripe",
  };
}

export async function retrieveCheckoutSession(sessionId) {
  const res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: `Bearer ${secretKey()}` },
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Stripe ${res.status}`);
    err.status = 502;
    throw err;
  }
  return json;
}

/**
 * Verify a Stripe webhook signature without the Stripe SDK.
 * Header format: t=<unix>,v1=<hex>,...
 */
export function verifyStripeSignature(payload, signatureHeader, secret = process.env.STRIPE_WEBHOOK_SECRET) {
  if (!secret || !signatureHeader) return false;
  const t = [];
  const v1 = [];
  for (const part of String(signatureHeader).split(",")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (key === "t") t.push(value);
    else if (key === "v1") v1.push(value);
  }
  const timestamp = Number(t[0]);
  if (!Number.isFinite(timestamp)) return false;
  // Reject events older than five minutes to limit replay.
  if (Math.abs(Date.now() / 1000 - timestamp) > 300) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.${payload}`)
    .digest("hex");
  return v1.some((candidate) => {
    const a = Buffer.from(expected, "utf8");
    const b = Buffer.from(String(candidate), "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
}

async function stripeGet(path) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    headers: { Authorization: `Bearer ${secretKey()}` },
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(json?.error?.message || `Stripe ${res.status}`);
    err.status = res.status === 404 ? 404 : 502;
    err.code = json?.error?.code || "stripe_error";
    throw err;
  }
  return json;
}

/**
 * Create a PaymentIntent for an in-app (PaymentSheet) purchase.
 * Returns { id, clientSecret, status, amount, currency }.
 */
export async function createPaymentIntent({
  amountCents,
  currency = "aud",
  description,
  customerEmail,
  metadata = {},
  automaticPaymentMethods = true,
}) {
  const body = new URLSearchParams();
  body.set("amount", String(amountCents));
  body.set("currency", currency);
  if (description) body.set("description", description);
  if (customerEmail) body.set("receipt_email", customerEmail);
  if (automaticPaymentMethods) {
    // Card-first: never hand off to redirect-based methods, so the native
    // PaymentSheet does not need a return URL and cannot bounce out to a browser.
    body.set("automatic_payment_methods[enabled]", "true");
    body.set("automatic_payment_methods[allow_redirects]", "never");
  }
  Object.entries(metadata).forEach(([key, value]) => {
    if (value !== undefined && value !== null) body.set(`metadata[${key}]`, String(value));
  });
  const intent = await stripePost("payment_intents", body);
  if (!intent?.id || !intent?.client_secret) throw new Error("Stripe did not return a client secret");
  return {
    id: intent.id,
    clientSecret: intent.client_secret,
    status: intent.status,
    amount: intent.amount,
    currency: intent.currency,
    provider: "stripe",
  };
}

export async function retrievePaymentIntent(intentId) {
  return stripeGet(`payment_intents/${encodeURIComponent(intentId)}`);
}
