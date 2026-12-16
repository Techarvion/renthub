// Self-hosted, Stripe-compatible PAYMENT SANDBOX GATEWAY.
//
// Run:  node scripts/qa/payment-gateway.mjs            (default port 3120)
// Env:  PORT, GATEWAY_SECRET (default sk_test_local), PAYMENT_LEDGER_FILE
//
// Purpose: lets the platform exercise a real two-step payment flow locally —
// create a PaymentIntent, confirm it with a card token — with deterministic
// outcomes and a queryable ledger, without touching Stripe or real money.
//
// Endpoints (Bearer auth):
//   POST /v1/payment_intents                      -> create (requires_confirmation)
//   POST /v1/payment_intents/:id/confirm          -> pm_card_visa succeeds; any
//                                                    other token declines with 402
//   GET  /v1/payment_intents/:id                  -> current status
//   GET  /healthz
//
// Test cards:
//   pm_card_visa            -> succeeded
//   pm_card_visa_decline    -> 402 card_declined
//   pm_card_insufficient_funds -> 402 insufficient_funds
//   pm_card_expired         -> 402 expired_card

import http from "node:http";
import fs from "node:fs";
import { randomUUID, randomBytes } from "node:crypto";

const PORT = Number(process.env.PORT || 3120);
const SECRET = process.env.GATEWAY_SECRET || "sk_test_local";
const LEDGER_FILE = process.env.PAYMENT_LEDGER_FILE || null;

const intents = new Map();

function persist() {
  if (!LEDGER_FILE) return;
  try {
    fs.writeFileSync(LEDGER_FILE, JSON.stringify([...intents.values()], null, 2));
  } catch (e) {
    console.error("[gateway] ledger write failed", e.message);
  }
}

function json(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(obj));
}

function authorized(req) {
  const h = req.headers.authorization || "";
  return h === `Bearer ${SECRET}` || /^Bearer sk_/.test(h);
}

async function readBody(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  const type = req.headers["content-type"] || "";
  if (type.includes("application/json")) {
    try {
      return JSON.parse(raw || "{}");
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const m = req.method;
  console.log(`[gateway] ${m} ${url.pathname}`);

  if (url.pathname === "/healthz" && m === "GET") {
    return json(res, 200, { ok: true, service: "ltd-payment-gateway-sandbox" });
  }
  if (!url.pathname.startsWith("/v1/")) return json(res, 404, { error: { code: "not_found" } });
  if (!authorized(req)) return json(res, 401, { error: { code: "invalid_api_key", message: "Invalid or missing API key" } });

  // POST /v1/payment_intents
  if (url.pathname === "/v1/payment_intents" && m === "POST") {
    const body = await readBody(req);
    const amount = Math.round(Number(body.amount));
    if (!Number.isFinite(amount) || amount <= 0) {
      return json(res, 400, { error: { code: "invalid_amount", message: "amount must be a positive integer" } });
    }
    const currency = /^[a-z]{3}$/.test(String(body.currency || "aud")) ? body.currency : "aud";
    const id = `pi_mock_${randomUUID().replace(/-/g, "").slice(0, 18)}`;
    const rec = {
      id,
      object: "payment_intent",
      amount,
      currency,
      status: "requires_confirmation",
      description: String(body.description || ""),
      metadata: Object.fromEntries(
        Object.entries(body).filter(([k]) => k.startsWith("metadata[")).map(([k, v]) => [k.slice(9, -1), v])
      ),
      client_secret: `pi_mock_secret_${randomBytes(12).toString("hex")}`,
      created: Math.floor(Date.now() / 1000),
      livemode: false,
    };
    intents.set(id, rec);
    persist();
    return json(res, 200, rec);
  }

  const confirmMatch = /^\/v1\/payment_intents\/([^/]+)\/confirm$/.exec(url.pathname);
  if (confirmMatch && m === "POST") {
    const id = decodeURIComponent(confirmMatch[1]);
    const rec = intents.get(id);
    if (!rec) return json(res, 404, { error: { code: "no_such_payment_intent" } });
    if (rec.status === "succeeded") return json(res, 200, rec);
    const body = await readBody(req);
    const pm = String(body.payment_method || "");
    if (pm === "pm_card_visa") {
      rec.status = "succeeded";
      persist();
      return json(res, 200, rec);
    }
    const code =
      pm === "pm_card_insufficient_funds"
        ? "insufficient_funds"
        : pm === "pm_card_expired"
          ? "expired_card"
          : "card_declined";
    rec.status = "requires_payment_method";
    rec.last_payment_error = { code };
    persist();
    return json(res, 402, { error: { code, message: `Your card ${code.replace(/_/g, " ")}.` } });
  }

  const getMatch = /^\/v1\/payment_intents\/([^/]+)$/.exec(url.pathname);
  if (getMatch && m === "GET") {
    const rec = intents.get(decodeURIComponent(getMatch[1]));
    if (!rec) return json(res, 404, { error: { code: "no_such_payment_intent" } });
    return json(res, 200, rec);
  }

  return json(res, 404, { error: { code: "not_found" } });
});

server.listen(PORT, () => {
  console.log(`[gateway] LTD payment sandbox listening on http://localhost:${PORT}`);
  console.log(`[gateway] secret: ${SECRET}  | test card: pm_card_visa (success)`);
});
