import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db.js";

const SECRET_PATH = path.join(process.cwd(), "data", "secret.key");

function loadSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  try {
    const s = fs.readFileSync(SECRET_PATH, "utf8").trim();
    if (s) return s;
  } catch {
    /* first run */
  }
  const fresh = randomBytes(32).toString("hex");
  fs.mkdirSync(path.dirname(SECRET_PATH), { recursive: true });
  fs.writeFileSync(SECRET_PATH, fresh, { mode: 0o600 });
  return fresh;
}

const SECRET = new TextEncoder().encode(loadSecret());

export function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const test = scryptSync(String(password), salt, 64);
  const ref = Buffer.from(hash, "hex");
  return test.length === ref.length && timingSafeEqual(test, ref);
}

export async function signToken(payload, ttl = "7d") {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(ttl)
    .sign(SECRET);
}

export async function verifyToken(token) {
  try {
    const { payload } = await jwtVerify(token, SECRET);
    return payload;
  } catch {
    return null;
  }
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    email: u.email,
    role: u.role,
    firstName: u.first_name,
    lastName: u.last_name,
    company: u.company,
    agencyLicence: u.agency_licence ?? null,
    abn: u.abn ?? null,
    verified: u.kyc_status === "approved",
    kycStatus: u.kyc_status,
    agentSubscribed: !!u.agent_subscribed,
    agentPlan: u.agent_plan,
    createdAt: u.created_at,
  };
}

export async function getUserFromRequest(req) {
  const header = req.headers.get("authorization") || "";
  const bearer = header.startsWith("Bearer ") ? header.slice(7) : null;
  // Web sessions use an HttpOnly same-site cookie; the Flutter app keeps using
  // the Bearer token returned by login/register. Both resolve to the same JWT.
  const cookie = typeof req.cookies?.get === "function" ? req.cookies.get("rh_session")?.value : null;
  const token = bearer || cookie;
  if (!token) return null;
  const payload = await verifyToken(token);
  if (!payload || !payload.sub) return null;
  const db = getDb();
  const row = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.sub);
  if (!row) return null;
  // Password resets bump session_version, invalidating every older token.
  if (Number(payload.sv || 0) !== Number(row.session_version || 0)) return null;
  return row;
}

export function userEmailExists(email) {
  const db = getDb();
  return !!db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(String(email).trim());
}

