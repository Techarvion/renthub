import { getDb } from "@/lib/db.js";
import { requireUser, ok } from "@/lib/http.js";
import { safeJson } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare(
    "SELECT * FROM inspections WHERE tenant_id = ? OR landlord_id = ? ORDER BY slot_start ASC"
  ).all(user.id, user.id);
  const items = rows.map((r) => {
    const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(r.listing_id);
    const otherId = r.landlord_id === user.id ? r.tenant_id : r.landlord_id;
    const other = db.prepare("SELECT * FROM users WHERE id = ?").get(otherId);
    return {
      id: r.id,
      listingId: r.listing_id,
      slotStart: r.slot_start,
      slotEnd: r.slot_end,
      status: r.status,
      role: r.landlord_id === user.id ? "landlord" : "tenant",
      listing: listing ? { id: listing.id, title: listing.title, suburb: listing.suburb, photo: safeJson(listing.photos, [])[0] || null } : null,
      other: other ? { firstName: other.first_name, verified: other.kyc_status === "approved" } : null,
    };
  });
  return ok({ inspections: items });
}
