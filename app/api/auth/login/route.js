import { getDb, now, audit } from "@/lib/db.js";
import { rateLimit, clearRateLimit } from "@/lib/rate-limit.js";
import { verifyPassword, hashPassword, signToken, publicUser } from "@/lib/auth.js";
import { readJson, fail, ok, setSessionCookie, clientIp } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// Performs the same scrypt work for unknown emails so response timing does not
// reveal whether an account exists.
const DUMMY_HASH = hashPassword("rent-hub-dummy-password");

export async function POST(req) {
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!email || !password) return fail("Email and password are required");

  const ip = clientIp(req);
  const ipLimit = rateLimit(`login-ip:${ip}`, { limit: 40, windowMs: 5 * 60_000 });
  if (ipLimit.limited) return fail("Too many attempts. Please wait a few minutes.", 429, { retryAfter: Math.ceil(ipLimit.retryAfterMs / 1000) });
  const rl = rateLimit(`login:${email}`, { limit: 10, windowMs: 5 * 60_000 });
  if (rl.limited) return fail("Too many attempts. Please wait a few minutes.", 429, { retryAfter: Math.ceil(rl.retryAfterMs / 1000) });

  const db = getDb();
  const user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email);
  const passwordOk = user ? verifyPassword(password, user.password_hash) : (verifyPassword(password, DUMMY_HASH), false);
  if (!user || !passwordOk) {
    audit(null, "auth.login_failed", "user", null, { ip });
    return fail("Invalid email or password", 401);
  }
  if (user.suspended) return fail("This account is suspended. Please contact support.", 403);

  db.prepare("UPDATE users SET last_login_at = ? WHERE id = ?").run(now(), user.id);
  clearRateLimit(`login:${email}`);
  audit(user.id, "auth.login", "user", user.id, { ip });
  const token = await signToken({ sub: user.id, role: user.role, sv: Number(user.session_version || 0) });
  return setSessionCookie(ok({ token, user: publicUser(user) }), token);
}
