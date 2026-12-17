import { getDb, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";
import { safeJson } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const p = req.nextUrl.searchParams;
  const status = p.get("status") || null;
  const db = getDb();
  const rows = status
    ? db.prepare("SELECT * FROM reports WHERE status = ? ORDER BY created_at DESC").all(status)
    : db.prepare("SELECT * FROM reports ORDER BY created_at DESC").all();
  const items = rows.map((r) => {
    const listing = r.listing_id ? db.prepare("SELECT * FROM listings WHERE id = ?").get(r.listing_id) : null;
    return {
      id: r.id,
      reason: r.reason,
      reporterId: r.reporter_id,
      detail: r.detail,
      status: r.status,
      createdAt: r.created_at,
      listing: listing ? { id: listing.id, title: listing.title, suburb: listing.suburb, status: listing.status, photo: safeJson(listing.photos, [])[0] || null } : null,
    };
  });
  return ok({ reports: items });
}
