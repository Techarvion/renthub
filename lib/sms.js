// Provider-ready SMS adapter. Twilio is used when all three env vars exist;
// otherwise calls are skipped and reported as not configured (no secrets leak).
const TWILIO_BASE = "https://api.twilio.com/2010-04-01";

export function smsConfigured() {
  return Boolean(
    process.env.TWILIO_ACCOUNT_SID &&
    process.env.TWILIO_AUTH_TOKEN &&
    (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM)
  );
}

export function normalizePhone(phone) {
  const raw = String(phone || "").replace(/[^\d+]/g, "");
  if (!raw) return null;
  // Australian local numbers: 04xx xxx xxx -> +614xx xxx xxx.
  if (/^04\d{8}$/.test(raw)) return `+61${raw.slice(1)}`;
  if (/^\+61\d{9}$/.test(raw)) return raw;
  if (/^\+[1-9]\d{6,14}$/.test(raw)) return raw;
  return null;
}

export async function sendSms({ to, body }) {
  const phone = normalizePhone(to);
  if (!phone) return { sent: false, reason: "invalid_phone" };
  if (!smsConfigured()) return { sent: false, reason: "not_configured" };
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64");
  try {
    const res = await fetch(`${TWILIO_BASE}/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: phone,
        From: process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM,
        Body: String(body || "").slice(0, 1500),
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return { sent: false, reason: json?.message || `http_${res.status}` };
    return { sent: true, sid: json.sid || null, to: phone };
  } catch (e) {
    return { sent: false, reason: e?.message || "network_error" };
  }
}
