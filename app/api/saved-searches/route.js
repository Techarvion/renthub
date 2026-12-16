import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, created, ok } from "@/lib/http.js";
import { findSuburb } from "@/lib/sydney.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM saved_searches WHERE user_id = ? ORDER BY created_at DESC").all(user.id);
  return ok({ searches: rows.map((r) => ({ id: r.id, filters: JSON.parse(r.filters), createdAt: r.created_at })) });
}

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const filters = body.filters || {};
  if (!filters.suburb && !filters.propertyType && !filters.maxRentPerWeek && !filters.beds) {
    return fail("Provide at least one search criterion", 422);
  }
  const db = getDb();
  const id = uid();
  db.prepare("INSERT INTO saved_searches (id, user_id, filters, created_at) VALUES (?,?,?,?)")
    .run(id, user.id, JSON.stringify(filters), now());
  return created({ search: { id, filters, createdAt: now() } });
}
