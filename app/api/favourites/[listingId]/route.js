import { getDb } from "@/lib/db.js";
import { requireUser, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// Remove a listing from the shortlist (idempotent).
export async function DELETE(req, ctx) {
  const { listingId } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  db.prepare("DELETE FROM favourites WHERE user_id = ? AND listing_id = ?").run(user.id, listingId);
  return ok({ favourited: false, listingId });
}

// Check whether a listing is favourited.
export async function GET(req, ctx) {
  const { listingId } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT id FROM favourites WHERE user_id = ? AND listing_id = ?").get(user.id, listingId);
  return ok({ favourited: !!row, listingId });
}
