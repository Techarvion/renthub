import { randomBytes } from "node:crypto";
import { audit, getDb, now, uid } from "@/lib/db.js";
import { hashPassword, publicUser, signToken } from "@/lib/auth.js";
import { googleConfigured, googleProfile, verifyGoogleIdToken } from "@/lib/google.js";
import { clientIp, fail, ok, readJson, setSessionCookie } from "@/lib/http.js";
import { rateLimit } from "@/lib/rate-limit.js";

export const dynamic = "force-dynamic";

const ROLES = ["tenant", "landlord", "agent"];

/**
 * Native Google Sign-In for the mobile app. The app obtains a Google ID token
 * (audience = the web OAuth client) and posts it here. The token is verified
 * against Google's JWKS; an account is then linked or created exactly like the
 * web callback, and a normal session token is returned.
 */
export async function POST(req) {
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const idToken = String(body?.idToken || "").trim();
  if (!idToken) return fail("A Google ID token is required");

  const ip = clientIp(req);
  const ipLimit = rateLimit(`login-ip:${ip}`, { limit: 40, windowMs: 5 * 60_000 });
  if (ipLimit.limited) {
    return fail("Too many attempts. Please wait a few minutes.", 429, { retryAfter: Math.ceil(ipLimit.retryAfterMs / 1000) });
  }
  if (!googleConfigured()) {
    return fail("Google sign-in is not configured on this server.", 503, { code: "GOOGLE_NOT_CONFIGURED" });
  }

  let payload;
  let profile;
  try {
    payload = await verifyGoogleIdToken(idToken);
    profile = googleProfile(payload);
    if (!profile.email) throw new Error("missing email");
  } catch {
    audit(null, "auth.google_failed", "user", null, { ip, channel: "mobile" });
    return fail("Google sign-in could not be verified. Please try again.", 401, { code: "GOOGLE_TOKEN_INVALID" });
  }

  const emailLimit = rateLimit(`login:${profile.email}`, { limit: 10, windowMs: 5 * 60_000 });
  if (emailLimit.limited) {
    return fail("Too many attempts. Please wait a few minutes.", 429, { retryAfter: Math.ceil(emailLimit.retryAfterMs / 1000) });
  }

  try {
    const db = getDb();
    let user = db.prepare("SELECT * FROM users WHERE google_sub = ?").get(payload.sub);
    let created = false;
    if (!user) {
      user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(profile.email);
      if (user?.google_sub && user.google_sub !== payload.sub) {
        return fail("This email is already linked to a different Google account.", 409, { code: "GOOGLE_CONFLICT" });
      }
      if (user && !user.google_sub) db.prepare("UPDATE users SET google_sub = ? WHERE id = ?").run(payload.sub, user.id);
    }
    if (!user) {
      const requested = String(body?.role || "tenant");
      const role = ROLES.includes(requested) ? requested : "tenant";
      const id = uid();
      const ts = now();
      db.prepare(
        `INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone, company, kyc_status, agent_subscribed, agent_plan, session_version, google_sub, last_login_at, email_verified_at, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        id, profile.email, hashPassword(randomBytes(32).toString("hex")),
        role, profile.firstName, profile.lastName, null, null, "none", 0, null, 0, payload.sub, ts, ts, ts
      );
      user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
      created = true;
    }
    if (!user) return fail("Google account could not be created.", 500);
    if (user.suspended) return fail("This account is suspended. Please contact support.", 403, { code: "ACCOUNT_SUSPENDED" });

    const loginAt = now();
    db.prepare("UPDATE users SET last_login_at = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").run(loginAt, loginAt, user.id);
    audit(user.id, created ? "auth.register_google" : "auth.login_google", "user", user.id, { ip, provider: "google", channel: "mobile" });
    const token = await signToken({ sub: user.id, role: user.role, sv: Number(user.session_version || 0) });
    return setSessionCookie(ok({ token, user: publicUser(user), created }), token);
  } catch {
    return fail("Google sign-in could not be completed. Please try again.", 500, { code: "GOOGLE_ACCOUNT_ERROR" });
  }
}
