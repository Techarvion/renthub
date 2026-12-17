import { getDb, now, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { DEPOSIT_GRACE_MS } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

// Mark Deposit Taken: the listing stays visible in the marketplace for the
// configured deposit grace period (DEPOSIT_TAKEN_GRACE_HOURS, default 24h),
// then the scheduler marks it Expired (PRD 4.3/4.4).
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  if (!["active", "deposit_taken"].includes(row.status)) {
    return fail("Only an active listing can be marked as Deposit Taken", 409);
  }
  const t = now();
  const depositUntil = t + DEPOSIT_GRACE_MS;
  db.prepare(
    "UPDATE listings SET status = 'deposit_taken', deposit_taken_at = ?, deposit_until = ?, rented_at = NULL, rented_until = NULL WHERE id = ?"
  ).run(t, depositUntil, id);
  audit(user.id, "listing.deposit_taken", "listing", id, { depositUntil });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), depositUntil });
}
