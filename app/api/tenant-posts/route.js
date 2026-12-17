import { getDb, now, uid, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, created, ok, publicTenantPost } from "@/lib/http.js";
import { validateTenantPost } from "@/lib/validate.js";
import { matchTenantPostToLandlords } from "@/lib/matching.js";

export const dynamic = "force-dynamic";

// Tenant requests stay live for a configurable period (PRD 5.4; default 14 days).
export function tenantPostTtlMs() {
  const days = Number(process.env.TENANT_POST_TTL_DAYS);
  return (Number.isFinite(days) && days > 0 ? days : 14) * 24 * 60 * 60 * 1000;
}

export async function GET(req) {
  const p = req.nextUrl.searchParams;
  const where = ["status='active'", "visibility='public'", "expires_at > ?"];
  const args = [now()];
  if (p.get("suburb")) { where.push("suburb = ?"); args.push(p.get("suburb")); }
  if (p.get("propertyType")) { where.push("property_type = ?"); args.push(p.get("propertyType")); }
  if (p.get("beds")) { where.push("beds = ?"); args.push(p.get("beds")); }
  const maxRent = parseInt(p.get("maxRent") || "", 10);
  if (Number.isFinite(maxRent)) { where.push("max_rent_per_week <= ?"); args.push(maxRent * 100); }
  const minRent = parseInt(p.get("minRent") || "", 10);
  if (Number.isFinite(minRent)) { where.push("(min_rent_per_week IS NULL OR min_rent_per_week >= ?)"); args.push(minRent * 100); }
  const q = (p.get("q") || "").trim();
  if (q) { where.push("(bio LIKE ? OR suburb LIKE ?)"); const like = `%${q}%`; args.push(like, like); }
  const limit = Math.min(parseInt(p.get("limit") || "50", 10) || 50, 100);
  const db = getDb();
  const total = db.prepare(`SELECT COUNT(*) c FROM tenant_posts WHERE ${where.join(" AND ")}`).get(...args).c;
  const rows = db.prepare(`SELECT * FROM tenant_posts WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ?`).all(...args, limit);
  return ok({ posts: rows.map(publicTenantPost), total });
}

export async function POST(req) {
  const { user, response } = await requireRole(req, ["tenant", "admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const { errors, value } = validateTenantPost(body);
  if (errors.length) return fail(errors[0], 422, { errors });

  const db = getDb();
  const id = uid();
  db.prepare(
    `INSERT INTO tenant_posts (id, tenant_id, property_type, beds, parking, pet_friendly, suburb, postcode, lat, lng, max_rent_per_week, bio, status, created_at, expires_at, baths, min_rent_per_week, move_in_date, occupants, contact_preference, visibility)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id, user.id, value.propertyType, value.beds, value.parking, value.petFriendly, value.suburb, value.postcode,
    value.lat, value.lng, value.maxRentPerWeek, value.bio, "active", now(), now() + tenantPostTtlMs(),
    value.baths, value.minRentPerWeek, value.moveInDate, value.occupants, value.contactPreference, "public"
  );

  audit(user.id, "tenant_post.create", "tenant_post", id, { suburb: value.suburb });
  const post = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  matchTenantPostToLandlords(post).catch(() => {});
  return created({ post: publicTenantPost(post) });
}
