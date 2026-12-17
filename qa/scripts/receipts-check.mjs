#!/usr/bin/env node
// Acceptance checks for PRD FR-14 (payment receipts & transaction history):
//   • agent buys a $8 listing credit through the local sandbox settlement
//   • /api/me/payments exposes receiptUrl + paidAt on the payment AND on its
//     linked listing credit
//   • the signed receipt URL downloads a real PDF with no auth header
//   • the PDF is searchable and contains the item, amount, Paid status and
//     the receipt number
//   • authorization: anonymous without token 401, another user 403, tampered
//     token rejected, unknown payment 404, unpaid payment 409, admin allowed
//   • /api/admin/payments exposes receiptUrl, and its link works without auth
//
// Run against a local/dev server where sandbox settlement is enabled:
//   PAYMENTS_ALLOW_SANDBOX=1 npm run dev          # or:
//   PAYMENTS_ALLOW_SANDBOX=1 npm run start
//   BASE_URL=http://127.0.0.1:3210 QA_PASSWORD=... QA_ADMIN_PASSWORD=... \
//     node qa/scripts/receipts-check.mjs
//
// Notes:
//   • Set PAYMENTS_ALLOW_SANDBOX=1 on the SERVER when Stripe is not configured.
//     If the server is running with live Stripe Checkout instead, the purchase
//     checks are skipped (the script cannot complete a card payment) and the
//     script exits 0 with a note.
//   • There is no delete API for payments/credits, so a successful run leaves
//     one paid $8 agent listing credit + payment in the target database.
//     Run this only against local/demo data.
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3210").replace(/\/+$/, "");
const PW = process.env.QA_PASSWORD || "";
const APW = process.env.QA_ADMIN_PASSWORD || "";
const AGENT_EMAIL = process.env.QA_AGENT_EMAIL || "agent@ltd.demo";
const LANDLORD_EMAIL = process.env.QA_LANDLORD_EMAIL || "peter@ltd.demo";
const ADMIN_EMAIL = process.env.QA_ADMIN_EMAIL || "admin@ltd.demo";

let pass = 0;
let fail = 0;
let skipped = 0;
const lines = [];

function ck(name, cond, detail = "") {
  if (cond) {
    pass++;
    lines.push(`  ✓ ${name}`);
  } else {
    fail++;
    lines.push(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
    console.error(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  }
  return !!cond;
}

function skip(name, reason) {
  skipped++;
  lines.push(`  ~ SKIP ${name}${reason ? ` — ${reason}` : ""}`);
  console.log(`  ~ SKIP ${name}${reason ? ` — ${reason}` : ""}`);
}

function section(title) {
  console.log(`\n${title}`);
  lines.push(title);
}

async function request(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const contentType = res.headers.get("content-type") || "";
  const buf = Buffer.from(await res.arrayBuffer());
  let json = null;
  if (contentType.includes("application/json")) {
    try {
      json = JSON.parse(buf.toString("utf8"));
    } catch {
      json = null;
    }
  }
  return { status: res.status, headers: res.headers, contentType, buffer: buf, json };
}

async function api(method, path, opts = {}) {
  return request(method, path, opts);
}

async function login(email, password) {
  const r = await api("POST", "/api/auth/login", { body: { email, password } });
  if (r.status !== 200 || !r.json?.data?.token) {
    throw new Error(`login ${email} failed: HTTP ${r.status} ${JSON.stringify(r.json)}`);
  }
  return r.json.data.token;
}

const isReceiptable = (status) => ["succeeded", "paid", "refunded"].includes(String(status || "").toLowerCase());

/** Extract Tj literal strings from our uncompressed PDF and unescape them. */
function extractPdfText(buf) {
  const latin = buf.toString("latin1");
  const pieces = [];
  const re = /\(((?:\\.|[^\\()])*)\)\s*Tj/g;
  let m;
  while ((m = re.exec(latin))) {
    pieces.push(m[1].replace(/\\([\\()])/g, "$1"));
  }
  return pieces.join("\n");
}

/** Validate the hand-written PDF structure: header, xref offsets, EOF. */
function validatePdfStructure(buf) {
  const latin = buf.toString("latin1");
  if (!latin.startsWith("%PDF-1.4")) return "missing %PDF-1.4 header";
  if (!latin.trimEnd().endsWith("%%EOF")) return "missing %%EOF";
  const start = latin.match(/startxref\n(\d+)\n%%EOF/);
  if (!start) return "missing startxref";
  const xrefStart = Number(start[1]);
  if (latin.slice(xrefStart, xrefStart + 4) !== "xref") return "startxref does not point at the xref table";
  const xrefBlock = latin.slice(xrefStart);
  const head = xrefBlock.match(/^xref\n0 (\d+)\n/);
  if (!head) return "malformed xref header";
  const count = Number(head[1]);
  const entries = [...xrefBlock.matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
  if (entries.length !== count - 1) return `xref entry count mismatch (${entries.length} vs ${count - 1})`;
  for (let i = 0; i < entries.length; i++) {
    const expected = `${i + 1} 0 obj`;
    if (!latin.slice(entries[i], entries[i] + expected.length).startsWith(expected)) {
      return `xref entry ${i + 1} does not point at object ${i + 1} (offset ${entries[i]})`;
    }
  }
  return null;
}

function shortId(id) {
  // Matches the receipt number rule: first 8 characters of the payment id.
  return String(id || "").slice(0, 8).toUpperCase();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

if (!PW || !APW) {
  console.error("Set QA_PASSWORD and QA_ADMIN_PASSWORD (local demo seed passwords).");
  process.exit(2);
}

console.log(`Receipts acceptance check against ${BASE}`);

/* 1. Login the three roles. */
section("1. Login");
let agent;
let landlord;
let admin;
try {
  agent = await login(AGENT_EMAIL, PW);
  landlord = await login(LANDLORD_EMAIL, PW);
  admin = await login(ADMIN_EMAIL, APW);
  ck("agent, landlord and admin log in", !!agent && !!landlord && !!admin);
} catch (e) {
  console.error(`\nFATAL: ${e.message}`);
  process.exit(1);
}

/* 2. Buy the $8 agent listing credit (sandbox settlement). */
section("2. Buy an agent listing credit (sandbox settlement)");
const purchase = await api("POST", "/api/listing-credits", { token: agent, body: { plan: "agent-4-week" } });
const purchaseData = purchase.json?.data || {};

if (purchase.status === 200 && purchaseData.paid === true) {
  ck("POST /api/listing-credits settles immediately in sandbox", purchaseData.sandbox === true, `sandbox=${purchaseData.sandbox}`);
} else if (
  (purchase.status === 200 && purchaseData.paid === false && purchaseData.checkoutUrl) ||
  (purchase.status === 503 && purchase.json?.code === "PAYMENTS_NOT_CONFIGURED")
) {
  skip(
    "sandbox purchase + PDF receipt checks",
    "the server is not settling sandbox payments (live Stripe Checkout or PAYMENTS_ALLOW_SANDBOX unset)"
  );
  console.log(
    "\nRun the server with Stripe unset and PAYMENTS_ALLOW_SANDBOX=1 (e.g. `PAYMENTS_ALLOW_SANDBOX=1 npm run dev`), then re-run this script."
  );
  console.log(`\nReceipts acceptance: ${pass} passed, ${fail} failed, ${skipped} skipped (purchase path unavailable on this server)`);
  process.exit(0);
} else {
  ck(
    "POST /api/listing-credits returns 200 + paid:true",
    false,
    `HTTP ${purchase.status} ${JSON.stringify(purchase.json)}`
  );
  console.log(`\nReceipts acceptance: ${pass} passed, ${fail} failed, ${skipped} skipped`);
  process.exit(1);
}

const purchaseCreditId = purchaseData.credit?.id || null;
ck("purchase response includes the new credit id", !!purchaseCreditId, JSON.stringify(purchaseData).slice(0, 200));

/* 3. /api/me/payments: payment + linked credit expose receipt URLs. */
section("3. /api/me/payments exposes receipts for the payment and its credit");
let me = null;
let payment = null;
let credit = null;
for (let attempt = 0; attempt < 6 && !payment; attempt++) {
  me = await api("GET", "/api/me/payments", { token: agent });
  if (me.status === 200) {
    const payments = me.json?.data?.payments || [];
    const credits = me.json?.data?.credits || [];
    credit =
      (purchaseCreditId && credits.find((c) => c.id === purchaseCreditId)) ||
      credits.find(
        (c) =>
          c.paymentId &&
          payments.some((p) => p.id === c.paymentId && p.kind === "agent_listing" && isReceiptable(p.status))
      ) ||
      null;
    const paymentId = credit?.paymentId || purchaseData.paymentId || null;
    payment = paymentId ? payments.find((p) => p.id === paymentId) : null;
    if (!payment) {
      payment =
        payments.find((p) => p.kind === "agent_listing" && isReceiptable(p.status) && p.receiptUrl) || null;
    }
  }
  if (!payment) await sleep(300);
}

ck("GET /api/me/payments as agent returns 200", me?.status === 200, `HTTP ${me?.status} ${JSON.stringify(me?.json)?.slice(0, 200)}`);
ck("new agent listing payment is listed", !!payment, payment ? "" : "not found in payments");
ck(
  "paid payment exposes receiptUrl",
  typeof payment?.receiptUrl === "string" && payment.receiptUrl.startsWith(`/api/payments/${payment.id}/receipt?t=`),
  JSON.stringify({ id: payment?.id, receiptUrl: payment?.receiptUrl })
);
ck("paid payment exposes paidAt timestamp", Number.isFinite(payment?.paidAt) && payment.paidAt > 0, `paidAt=${payment?.paidAt}`);
ck(
  "paid listing credit is linked to the payment and exposes receiptUrl",
  !!credit && credit.paymentId === payment?.id && typeof credit?.receiptUrl === "string" && credit.receiptUrl.startsWith("/api/payments/"),
  JSON.stringify({ creditId: credit?.id, creditPaymentId: credit?.paymentId, receiptUrl: credit?.receiptUrl })
);
ck(
  "every paid payment in /api/me/payments has a receiptUrl",
  (me?.json?.data?.payments || []).filter((p) => isReceiptable(p.status)).every((p) => typeof p.receiptUrl === "string" && p.receiptUrl.length > 0)
);

const otherMe = await api("GET", "/api/me/payments", { token: landlord });
const otherPayments = otherMe.json?.data?.payments || [];
const otherCredits = otherMe.json?.data?.credits || [];
ck(
  "landlord's /api/me/payments does not leak the agent's payment or credit",
  otherMe.status === 200 &&
    !otherPayments.some((p) => p.id === payment?.id) &&
    !otherCredits.some((c) => c.id === purchaseCreditId)
);

/* 4. Anonymous download through the signed receipt URL. */
section("4. Signed receipt URL downloads a real PDF with no auth header");
const receiptPath = payment.receiptUrl;
const receipt = await api("GET", receiptPath);
ck("anonymous GET receiptUrl → 200", receipt.status === 200, `HTTP ${receipt.status}`);
ck(
  "Content-Type is application/pdf",
  receipt.contentType.toLowerCase().startsWith("application/pdf"),
  receipt.contentType
);
const disposition = receipt.headers.get("content-disposition") || "";
ck(
  'Content-Disposition is attachment; filename="RentHub-Receipt-<short>.pdf"',
  /^attachment;\s*filename="RentHub-Receipt-[A-Z0-9]+\.pdf"$/i.test(disposition),
  disposition
);
ck(
  "Cache-Control is no-store",
  (receipt.headers.get("cache-control") || "").toLowerCase().includes("no-store"),
  receipt.headers.get("cache-control") || ""
);

const pdf = receipt.buffer;
ck("receipt body starts with %PDF-", pdf.subarray(0, 5).toString("latin1") === "%PDF-");
const pdfProblem = validatePdfStructure(pdf);
ck("PDF has valid header, xref offsets and %%EOF", pdfProblem === null, pdfProblem || "");
const pdfText = extractPdfText(pdf);
const expectedReceiptNo = `RH-${shortId(payment.id)}`;
ck("PDF text contains RENT HUB + Payment receipt", pdfText.includes("RENT HUB") && pdfText.includes("Payment receipt"));
ck("PDF text contains the receipt number", pdfText.includes(expectedReceiptNo), expectedReceiptNo);
ck("PDF text contains the customer email", pdfText.includes(AGENT_EMAIL), AGENT_EMAIL);
ck(
  "PDF text describes the agent listing credit",
  pdfText.includes("Agent listing credit") && pdfText.includes("4-week listing") && pdfText.includes("28 days"),
  pdfText.split("\n").filter((l) => l.toLowerCase().includes("listing")).join(" | ")
);
ck("PDF text contains the amount A$8.00 (AUD)", pdfText.includes("A$8.00 (AUD)"), "amount string missing");
ck("PDF text shows status Paid", pdfText.includes("Paid"));
ck("PDF text names the payment method", pdfText.includes("Test payment (sandbox)") || pdfText.includes("Card via Stripe"));
ck("PDF text contains the support email + footer note", pdfText.includes("hello@renthub.arviontech.org") && pdfText.includes("GST inclusive"));
ck("PDF text includes RentHub branding", pdfText.includes("RentHub"));
ck("PDF text is uncompressed/searchable", !pdf.toString("latin1").includes("FlateDecode") && pdfText.length > 100);

/* 5. Authorization boundaries. */
section("5. Authorization boundaries");
const directPath = `/api/payments/${payment.id}/receipt`;
const anon = await api("GET", directPath);
ck("anonymous request without token → 401", anon.status === 401, `HTTP ${anon.status}`);

const wrongOwner = await api("GET", directPath, { token: landlord });
ck("another signed-in user (landlord Bearer) → 403", wrongOwner.status === 403, `HTTP ${wrongOwner.status}`);

const token = new URL(receiptPath, BASE).searchParams.get("t") || "";
const tamperedToken = token.slice(0, -1) + (token.endsWith("a") ? "b" : "a");
const tampered = await api("GET", `/api/payments/${payment.id}/receipt?t=${encodeURIComponent(tamperedToken)}`);
ck("tampered token → 401/403", [401, 403].includes(tampered.status), `HTTP ${tampered.status}`);

const crossPayment = await api("GET", `/api/payments/${payment.id}-not-the-same/receipt?t=${encodeURIComponent(token)}`);
ck(
  "token is bound to one payment id (same token on another payment id → 401/403)",
  [401, 403].includes(crossPayment.status),
  `HTTP ${crossPayment.status}`
);

const unknown = await api("GET", "/api/payments/00000000-0000-4000-8000-000000000000/receipt", { token: agent });
ck("unknown payment (authenticated) → 404", unknown.status === 404, `HTTP ${unknown.status}`);

const unpaid = (me?.json?.data?.payments || []).find((p) => !isReceiptable(p.status));
if (unpaid) {
  ck("unpaid payment exposes no receiptUrl", !unpaid.receiptUrl, `unexpected receiptUrl for status ${unpaid.status}`);
  const blocked = await api("GET", `/api/payments/${unpaid.id}/receipt`, { token: agent });
  ck(
    "unpaid payment receipt → 409 RECEIPT_NOT_AVAILABLE",
    blocked.status === 409 && blocked.json?.code === "RECEIPT_NOT_AVAILABLE",
    `HTTP ${blocked.status} ${JSON.stringify(blocked.json)}`
  );
} else {
  skip(
    "unpaid payment → 409 RECEIPT_NOT_AVAILABLE",
    "the agent has no pending/failed/expired payment in this DB (sandbox purchases settle immediately)"
  );
}

/* 6. Admin access + ledger receipt URLs. */
section("6. Admin access and admin ledger receipt URLs");
const adminDirect = await api("GET", directPath, { token: admin });
ck("admin Bearer can fetch the same receipt → 200 PDF", adminDirect.status === 200 && adminDirect.buffer.subarray(0, 5).toString("latin1") === "%PDF-", `HTTP ${adminDirect.status}`);
ck("admin PDF matches the owner's receipt", Buffer.compare(adminDirect.buffer, pdf) === 0, "PDF bytes differ");

const ledger = await api("GET", "/api/admin/payments", { token: admin });
ck("GET /api/admin/payments as admin → 200", ledger.status === 200, `HTTP ${ledger.status}`);
const ledgerRow = (ledger.json?.data?.payments || []).find((p) => p.id === payment.id);
ck("admin ledger lists the payment", !!ledgerRow);
ck(
  "admin ledger exposes receiptUrl for the paid payment",
  typeof ledgerRow?.receiptUrl === "string" && ledgerRow.receiptUrl.startsWith(`/api/payments/${payment.id}/receipt?t=`),
  JSON.stringify(ledgerRow?.receiptUrl)
);
if (ledgerRow?.receiptUrl) {
  const adminLink = await api("GET", ledgerRow.receiptUrl);
  ck("admin ledger receiptUrl downloads with no auth header → 200 PDF", adminLink.status === 200 && adminLink.buffer.subarray(0, 5).toString("latin1") === "%PDF-", `HTTP ${adminLink.status}`);
} else {
  ck("admin ledger receiptUrl downloads with no auth header → 200 PDF", false, "no receiptUrl on ledger row");
}
const ledgerForbidden = await api("GET", "/api/admin/payments", { token: landlord });
ck("non-admin cannot read /api/admin/payments → 403", ledgerForbidden.status === 403, `HTTP ${ledgerForbidden.status}`);

/* Summary. */
console.log(`\nReceipts acceptance: ${pass} passed, ${fail} failed, ${skipped} skipped`);
console.log(`Payment tested: ${payment.id} (${expectedReceiptNo}) — PDF ${pdf.length} bytes, receipt ${payment.receiptUrl.slice(0, 60)}…`);
console.log("Cleanup: none via API — this run leaves one paid $8 agent listing credit + payment in the target DB (local/demo data only).");
process.exitCode = fail ? 1 : 0;
