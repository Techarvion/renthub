#!/usr/bin/env node
// Print a non-secret integration readiness report from a running deployment.
// Usage: BASE_URL=https://app.renthub.de5.net npm run verify:integrations
const base = (process.env.BASE_URL || "http://127.0.0.1:3210").replace(/\/+$/, "");
const res = await fetch(`${base}/api/ready`).catch((e) => ({ ok: false, status: 0, json: async () => ({ error: e.message }) }));
const json = await res.json().catch(() => ({}));
const d = json.data || json.checks || {};
const rows = [
  ["Database", d.database],
  ["Uploads", d.uploads],
  ["Public app URL", d.appUrlSet],
  ["Stripe checkout", d.payments],
  ["Stripe webhook", d.stripeWebhook],
  ["Resend email", d.email],
  ["Google login", d.google],
  ["Twilio SMS", d.sms],
  ["Facebook Page", d.facebookPage],
  ["Instagram", d.instagram],
  ["Facebook group", d.facebookGroup],
];
console.log(`Rent Hub integrations — ${base}\n`);
for (const [label, value] of rows) {
  const ok = value === true || value === "ok" || value === "configured";
  console.log(`${ok ? "✓" : "·"} ${label.padEnd(18)} ${ok ? "ready" : String(value || "missing")}`);
}
const core = json.ok === true && d.database === "ok" && d.uploads === "ok";
console.log(`\nCore app: ${core ? "ready" : "NOT READY"}`);
if (!core) process.exitCode = 1;
