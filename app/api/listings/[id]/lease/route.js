import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { LEASED_BUFFER_MS } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

// Mark as leased → visible "LEASED" badge for exactly 24 hours before purge.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  const t = now();
  db.prepare("UPDATE listings SET status='leased', leased_at=?, leased_until=? WHERE id=?")
    .run(t, t + LEASED_BUFFER_MS, id);
  audit(user.id, "listing.lease", "listing", id);
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user) });
}
