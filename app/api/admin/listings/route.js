import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail, publicListing, safeJson } from "@/lib/http.js";

export const dynamic = "force-dynamic";

const STATUSES = ["pending_review", "active", "rejected", "leased", "archived"];

// Admin: listing moderation queue. `?status=pending_review|active|rejected|leased|archived`.
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const p = req.nextUrl.searchParams;
  const status = p.get("status");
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
