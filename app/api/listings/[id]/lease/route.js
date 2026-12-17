import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { RENTED_GRACE_MS } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

// Mark Rented → the listing keeps a visible "Rented" badge for the configured
// grace window (RENTED_GRACE_HOURS, default 24h) before the scheduler moves it
// to Expired (PRD 4.3/4.4).
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  if (!["active", "deposit_taken"].includes(row.status)) {
    return fail("Only an active or deposit-taken listing can be marked as Rented", 409);
  }
  const t = now();
  const rentedUntil = t + RENTED_GRACE_MS;
  db.prepare("UPDATE listings SET status='rented', rented_at=?, rented_until=? WHERE id=?")
    .run(t, rentedUntil, id);
  audit(user.id, "listing.rented", "listing", id, { rentedUntil });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), rentedUntil });
}
