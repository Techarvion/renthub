import { NextResponse } from "next/server";
import { getDb, now, uid, audit } from "@/lib/db.js";
import { hashPassword, signToken, publicUser, userEmailExists } from "@/lib/auth.js";
import { validateRegistration } from "@/lib/validate.js";
import { readJson, fail, created, setSessionCookie, clientIp } from "@/lib/http.js";
import { rateLimit } from "@/lib/rate-limit.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const ipLimit = rateLimit(`register-ip:${clientIp(req)}`, { limit: 10, windowMs: 60 * 60_000 });
  if (ipLimit.limited) return fail("Too many account attempts. Try again later.", 429);
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const { errors, value } = validateRegistration(body);
  if (errors.length) return fail(errors[0], 422, { errors });
  if (userEmailExists(value.email)) return fail("An account with this email already exists", 409);

  const db = getDb();
  const id = uid();
  const isAgent = value.role === "agent";
  db.prepare(
    `INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone, company, agency_licence, abn, kyc_status, agent_subscribed, agent_plan, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id,
    value.email,
    hashPassword(value.password),
    value.role,
    value.firstName,
    value.lastName,
    value.phone || null,
    value.company || null,
    isAgent ? (value.agencyLicence || null) : null,
    isAgent ? (value.abn || null) : null,
    "none",
    isAgent ? 0 : 0,
    null,
    now()
  );

  const user = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  audit(id, "auth.register", "user", id, { role: value.role, ip: clientIp(req) });
  const token = await signToken({ sub: id, role: user.role, sv: 0 });
  return setSessionCookie(created({ token, user: publicUser(user) }), token);
}
