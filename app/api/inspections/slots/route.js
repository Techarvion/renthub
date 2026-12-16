import { getDb } from "@/lib/db.js";
import { ok, fail } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// Generate 15-minute inspection slots for the next `days` days (09:00–16:45),
// excluding already-booked slots for the listing.
export async function GET(req) {
  const p = req.nextUrl.searchParams;
  const listingId = p.get("listingId");
  const days = Math.min(parseInt(p.get("days") || "7", 10) || 7, 14);
  const db = getDb();
  const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(listingId);
  if (!listing) return fail("Listing not found", 404);

  const booked = new Set(
    db.prepare("SELECT slot_start FROM inspections WHERE listing_id = ? AND status='booked'").all(listingId).map((r) => r.slot_start)
  );

  const slots = [];
  const startOfDay = (d) => { d.setHours(0, 0, 0, 0); return d.getTime(); };
  const today = new Date();
  for (let day = 0; day < days; day++) {
    const base = new Date(today.getFullYear(), today.getMonth(), today.getDate() + day);
    const open = base.getTime() + 9 * 3600_000; // 09:00
    const close = base.getTime() + 16 * 3600_000 + 45 * 60_000; // 16:45 inclusive
    for (let t = open; t <= close; t += 15 * 60_000) {
      if (t <= Date.now()) continue;
      slots.push({ start: t, end: t + 15 * 60_000, booked: booked.has(t) });
    }
  }
  return ok({ slots });
}
