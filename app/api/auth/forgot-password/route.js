import { createHash, randomBytes } from "node:crypto";
import { getDb, now, uid, audit } from "@/lib/db.js";
import { rateLimit } from "@/lib/rate-limit.js";
import { readJson, fail, ok, clientIp } from "@/lib/http.js";
import { sendEmail, emailConfigured } from "@/lib/email.js";

export const dynamic = "force-dynamic";

function hashToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

export async function POST(req) {
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const email = String(body?.email || "").trim().toLowerCase();
  if (!email) return fail("Email is required", 422);
  const ipLimit = rateLimit(`forgot-ip:${clientIp(req)}`, { limit: 20, windowMs: 60 * 60_000 });
  if (ipLimit.limited) return fail("Too many reset requests. Please wait.", 429);
  const rl = rateLimit(`forgot:${email}`, { limit: 5, windowMs: 15 * 60_000 });
  if (rl.limited) return fail("Too many reset requests. Please wait 15 minutes.", 429, { retryAfter: Math.ceil(rl.retryAfterMs / 1000) });
  if (!emailConfigured() && process.env.NODE_ENV === "production") {
    return fail("Password reset is not available yet. Please contact support.", 503);
  }

  const db = getDb();
  const user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email);
  // Never reveal whether an account exists.
  if (!user || user.suspended) return ok({ sent: true });

  const token = randomBytes(32).toString("hex");
  const t = now();
  const resetId = uid();
  db.prepare("UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL").run(t, user.id);
  db.prepare(
    "INSERT INTO password_resets (id, user_id, token_hash, expires_at, created_at) VALUES (?,?,?,?,?)"
  ).run(resetId, user.id, hashToken(token), t + 60 * 60 * 1000, t);

  const base = String(process.env.APP_URL || req.nextUrl.origin).replace(/\/+$/, "");
  const resetUrl = `${base}/reset-password?token=${encodeURIComponent(token)}`;
  try {
    await sendEmail({
      to: user.email,
      subject: "Reset your Rent Hub password",
      text: `Use this link within one hour to reset your Rent Hub password:\n\n${resetUrl}\n\nIf you did not ask for this, you can ignore this email.`,
      html: `<p>Use the link below within one hour to reset your Rent Hub password.</p><p><a href="${resetUrl}">Reset my password</a></p><p>If you did not ask for this, you can ignore this email.</p>`,
    });
  } catch {
    // Do not leave a live token if delivery failed.
    db.prepare("UPDATE password_resets SET used_at = ? WHERE id = ?").run(now(), resetId);
    return fail("We could not send the reset email. Please try again shortly.", 502);
  }
  audit(user.id, "auth.password_reset_request", "user", user.id, { resetId });
  return ok({
    sent: true,
    ...(process.env.NODE_ENV !== "production" && !emailConfigured() ? { devLink: resetUrl } : {}),
  });
}
