import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, created, ok, publicListing } from "@/lib/http.js";
import { ensureFresh } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

// List the current user's favourited (shortlisted) listings.
export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  ensureFresh();
  const db = getDb();
  const rows = db.prepare(
    `SELECT l.*, f.created_at AS fav_at FROM favourites f
     JOIN listings l ON l.id = f.listing_id
     WHERE f.user_id = ? ORDER BY f.created_at DESC`
  ).all(user.id);
  const landlordIds = [...new Set(rows.map((r) => r.landlord_id))];
  const landlords = {};
  for (const id of landlordIds) {
    const u = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (u) landlords[id] = u;
  }
  return ok({ listings: rows.map((r) => publicListing(r, landlords[r.landlord_id])) });
}

// Add a listing to the shortlist (idempotent).
export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const listingId = String(body.listingId || "");
  const db = getDb();
  const listing = db.prepare("SELECT id FROM listings WHERE id = ?").get(listingId);
  if (!listing) return fail("Listing not found", 404);
  db.prepare(
    "INSERT INTO favourites (id, user_id, listing_id, created_at) VALUES (?,?,?,?) ON CONFLICT(user_id, listing_id) DO NOTHING"
  ).run(uid(), user.id, listingId, now());
  return created({ favourited: true, listingId });
}
