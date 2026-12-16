// Transactional email adapter. Resend is used because it is a one-line HTTPS
// API with no SDK. When it is not configured the caller must not pretend an
// email was delivered; development can surface a local reset link instead.
export function emailConfigured() {
  return Boolean(String(process.env.RESEND_API_KEY || "").trim() && String(process.env.EMAIL_FROM || "").trim());
}

export async function sendEmail({ to, subject, text, html, replyTo }) {
  if (!emailConfigured()) return { sent: false, reason: "email_not_configured" };
  const reply = replyTo || process.env.EMAIL_REPLY_TO || "";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [to],
      subject,
      text,
      ...(html ? { html } : {}),
      ...(reply ? { reply_to: reply } : {}),
    }),
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.message || `Email provider ${res.status}`);
    err.status = 502;
    throw err;
  }
  return { sent: true, id: data?.id || null };
}

export function emailFromAddress() {
  return String(process.env.EMAIL_FROM || "Rent Hub <hello@renthub.arviontech.org>");
}
