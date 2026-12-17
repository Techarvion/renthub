import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail, publicListing, safeJson } from "@/lib/http.js";
import { ensureFresh } from "@/lib/scheduler.js";
import { LISTING_STATUSES } from "@/lib/listing-status.js";

export const dynamic = "force-dynamic";

const STATUSES = [...LISTING_STATUSES];

// Admin: listing moderation queue.
// `?status=pending_review|active|deposit_taken|rented|expired|rejected|archived`.
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  ensureFresh();
  const p = req.nextUrl.searchParams;
  const rawStatus = p.get("status");
  const status = rawStatus === "leased" ? "rented" : rawStatus;
  if (status && !STATUSES.includes(status)) {
    return fail(`status must be one of ${STATUSES.join("|")}`, 422);
  }
  const db = getDb();
  const rows = status
    ? db.prepare("SELECT * FROM listings WHERE status = ? ORDER BY created_at DESC LIMIT 200").all(status)
    : db.prepare("SELECT * FROM listings ORDER BY created_at DESC LIMIT 200").all();

  const counts = {};
  for (const s of STATUSES) {
    counts[s] = db.prepare("SELECT COUNT(*) c FROM listings WHERE status = ?").get(s).c;
  }
  // Convenience aliases for older clients/UI.
  counts.leased = counts.rented;
  const listings = rows.map((r) => {
    const owner = db.prepare("SELECT * FROM users WHERE id = ?").get(r.landlord_id);
    return {
      ...publicListing(r, owner),
      photo: safeJson(r.photos, [])[0] || null,
      ownerEmail: owner?.email || null,
      ownerName: owner ? `${owner.first_name || ""} ${owner.last_name || ""}`.trim() : null,
      ownerCompany: owner?.company || null,
      ownerRole: owner?.role || null,
    };
  });
  return ok({ listings, counts, status: status || "all" });
}
