import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";
import { safeJson } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const p = req.nextUrl.searchParams;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM listings ORDER BY created_at DESC LIMIT 200").all();
  return ok({
    listings: rows.map((r) => ({
      id: r.id,
      title: r.title,
      suburb: r.suburb,
      rentPerWeek: r.rent_per_week,
      status: r.status,
      premium: !!r.premium,
      pinned: !!r.pinned,
      views: r.views,
      createdAt: r.created_at,
      landlordId: r.landlord_id,
      photo: safeJson(r.photos, [])[0] || null,
    })),
  });
}
