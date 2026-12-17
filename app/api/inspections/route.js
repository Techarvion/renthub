import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, created } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const db = getDb();
  const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(body.listingId);
  if (!listing) return fail("Listing not found", 404);
  if (user.role === "agent" && !user.agent_subscribed) {
    return fail("Real estate agents must subscribe before booking inspections", 403, { code: "AGENT_PAYWALL" });
  }
  const slotStart = parseInt(body.slotStart, 10);
  if (!Number.isFinite(slotStart) || slotStart <= Date.now()) return fail("Invalid or past slot", 422);
  if ((slotStart % (15 * 60_000)) !== 0) return fail("Slots are 15 minutes", 422);

  const clash = db.prepare("SELECT id FROM inspections WHERE listing_id = ? AND slot_start = ? AND status='booked'").get(listing.id, slotStart);
  if (clash) return fail("That slot has just been booked. Please pick another.", 409);

  // One inspection per listing per tenant per day (Sydney local date). A tenant
  // can still book a different day, or cancel the existing booking and rebook.
  const sydneyDay = (ts) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
  const day = sydneyDay(slotStart);
  const sameListingDay = db
    .prepare("SELECT slot_start FROM inspections WHERE listing_id = ? AND tenant_id = ? AND status = 'booked'")
    .all(listing.id, user.id)
    .some((row) => sydneyDay(row.slot_start) === day);
  if (sameListingDay) {
    return fail(
      "You already have an inspection booked for this listing that day. Cancel it first or pick another day.",
      409,
      { code: "SAME_DAY_BOOKING" }
    );
  }

  const id = uid();
  db.prepare(
    "INSERT INTO inspections (id, listing_id, tenant_id, landlord_id, slot_start, slot_end, status, created_at) VALUES (?,?,?,?,?,?,?,?)"
  ).run(id, listing.id, user.id, listing.landlord_id, slotStart, slotStart + 15 * 60_000, "booked", now());

  // Notify the landlord.
  db.prepare(
    "INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at) VALUES (?,?,?,?,?,?,0,?)"
  ).run(uid(), listing.landlord_id, "inspection", "New inspection booked", `${user.first_name} booked an inspection for ${listing.title}.`, JSON.stringify({ listingId: listing.id, inspectionId: id }), now());

  return created({ inspection: { id, listingId: listing.id, slotStart, slotEnd: slotStart + 15 * 60_000, status: "booked" } });
}
