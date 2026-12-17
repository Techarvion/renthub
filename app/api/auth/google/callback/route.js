import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { audit, getDb, now, uid } from "@/lib/db.js";
import { hashPassword, signToken } from "@/lib/auth.js";
import { appOrigin, exchangeGoogleCode, googleProfile, verifyGoogleIdToken } from "@/lib/google.js";
import { clientIp, setSessionCookie } from "@/lib/http.js";

export const dynamic = "force-dynamic";

function clearOauthCookie(res) {
  res.cookies.set("rh_google_oauth", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}

export async function GET(req) {
  const origin = appOrigin(req);
  const fail = (reason) => clearOauthCookie(NextResponse.redirect(new URL(`/login?google_error=${reason}`, origin)));
  const url = new URL(req.url);
  if (url.searchParams.get("error")) return fail("google_cancelled");
  const code = url.searchParams.get("code");
  if (!code) return fail("google_missing_code");

  const raw = req.cookies.get("rh_google_oauth")?.value;
  let stored = null;
  try { stored = raw ? JSON.parse(raw) : null; } catch { stored = null; }
  if (!stored?.state || stored.state !== url.searchParams.get("state")) return fail("google_state");

  let payload;
  let profile;
  try {
    const tokens = await exchangeGoogleCode(code, stored.redirectUri || `${origin}/api/auth/google/callback`);
    payload = await verifyGoogleIdToken(tokens.id_token);
    profile = googleProfile(payload);
    if (!profile.email) return fail("google_email");
  } catch {
    return fail("google_exchange");
  }

  try {
    const db = getDb();
    let user = db.prepare("SELECT * FROM users WHERE google_sub = ?").get(payload.sub);
    let created = false;
    if (!user) {
      user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(profile.email);
      if (user?.google_sub && user.google_sub !== payload.sub) return fail("google_conflict");
      if (user && !user.google_sub) db.prepare("UPDATE users SET google_sub = ? WHERE id = ?").run(payload.sub, user.id);
    }
    if (!user) {
      const role = ["tenant", "landlord", "agent"].includes(stored.role) ? stored.role : "tenant";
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
    if (!user || user.suspended) return fail("google_suspended");
    const loginAt = now();
    db.prepare("UPDATE users SET last_login_at = ?, email_verified_at = COALESCE(email_verified_at, ?) WHERE id = ?").run(loginAt, loginAt, user.id);
    audit(user.id, created ? "auth.register_google" : "auth.login_google", "user", user.id, { ip: clientIp(req), provider: "google" });
    const token = await signToken({ sub: user.id, role: user.role, sv: Number(user.session_version || 0) });
    const fallback = user.role === "admin" ? "/secure-hq" : "/dashboard";
    const next = (() => {
      const n = String(stored.next || "").trim();
      if (!n || !n.startsWith("/") || n.startsWith("//") || n.includes("://") || n.includes("\\")) return null;
      return n.slice(0, 300);
    })();
    const target = next || fallback;
    const res = NextResponse.redirect(new URL(target, origin));
    setSessionCookie(res, token);
    return clearOauthCookie(res);
  } catch {
    return fail("google_account");
  }
}
