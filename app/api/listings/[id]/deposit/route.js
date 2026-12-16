import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { LEASED_BUFFER_MS } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

// Deposit taken: keep the active listing visible for another 24 hours, then
// the scheduler archives it automatically. This is intentionally separate from
// "leased", which uses its own 24-hour buffer.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  if (row.status !== "active") return fail("Only an active listing can be marked deposit taken", 409);
  const t = now();
  db.prepare("UPDATE listings SET deposit_taken_at = ?, deposit_until = ? WHERE id = ?")
    .run(t, t + LEASED_BUFFER_MS, id);
  audit(user.id, "listing.deposit_taken", "listing", id);
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user) });
}
