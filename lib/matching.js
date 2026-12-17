import { getDb, now, uid } from "./db.js";
import { adapters } from "./adapters.js";
import { safeJson } from "./http.js";

export function bedsToNumber(beds) {
  if (typeof beds === "number") return beds;
  if (typeof beds === "string") {
    const n = parseInt(beds, 10);
    if (Number.isFinite(n)) return n;
  }
  const map = { B1: 1, B2: 2, B3: 3, "B4+": 4 };
  return map[beds] ?? 0;
}

// filters: { propertyType?, beds?, maxRentPerWeek?, parking?, petFriendly?, suburb?, radiusKm? }
export function matchesFilters(listing, filters) {
  if (!filters) return true;
  if (filters.propertyType && filters.propertyType !== listing.property_type) return false;
  if (filters.beds && listing.beds < bedsToNumber(filters.beds)) return false;
  if (filters.maxRentPerWeek && listing.rent_per_week > filters.maxRentPerWeek) return false;
  if (filters.parking && filters.parking !== "none" && listing.parking !== filters.parking) return false;
  if (
    (filters.petFriendly === "yes" || filters.petFriendly === "must-have") &&
    !listing.pet_friendly
  )
    return false;
  if (filters.suburb && filters.suburb !== listing.suburb) {
    // Allow a radius-based neighbourhood match when provided.
    if (!filters.radiusKm || !filters.lat || !filters.lng) return false;
    const { haversineKm } = requireSuburb();
    if (haversineKm(filters.lat, filters.lng, listing.lat, listing.lng) > filters.radiusKm)
      return false;
  }
  return true;
}

function requireSuburb() {
  // Lazy import to avoid a cycle in older bundlers.
  return { haversineKm: (a, b, c, d) => {
    const R = 6371;
    const dLat = ((c - a) * Math.PI) / 180;
    const dLng = ((d - b) * Math.PI) / 180;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos((a * Math.PI) / 180) * Math.cos((c * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  } };
}

export function notifyMatch(userId, type, title, body, data = {}) {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(uid(), userId, type, title, body, JSON.stringify(data), now());
  } catch (e) {
    console.error("notifyMatch failed", e);
  }
}

// Notify tenants whose saved searches match a newly published listing.
export async function matchListingToSavedSearches(listing) {
  const db = getDb();
  const rows = db.prepare("SELECT * FROM saved_searches").all();
  let hits = 0;
  for (const s of rows) {
    const filters = safeJson(s.filters, {});
    if (matchesFilters(listing, filters)) {
      hits++;
      notifyMatch(
        s.user_id,
        "match",
        "New match found",
        `${listing.title} in ${listing.suburb}, $${Math.round(listing.rent_per_week / 100)}/wk`,
        { listingId: listing.id }
      );
      const user = db.prepare("SELECT * FROM users WHERE id = ?").get(s.user_id);
      if (user && user.phone) {
        try {
          await adapters.sms.send({
            to: user.phone,
            body: `LANDLORDS & TENANTS DIRECT: ${listing.title} in ${listing.suburb} matches your search, $${Math.round(listing.rent_per_week / 100)}/wk. View it in the app.`,
          });
        } catch (e) {
          console.error("sms match failed", e);
        }
      }
    }
  }
  return hits;
}

// Notify landlords whose active listings are a good fit for a new tenant request.
// Type/beds/rent/parking/pets must match, and the listing must be in the same
// suburb or within TENANT_MATCH_RADIUS_KM of the requested suburb (so a Bondi
// landlord is not alerted about a tenant looking in Parramatta).
export const TENANT_MATCH_RADIUS_KM = 10;

export async function matchTenantPostToLandlords(post) {
  const db = getDb();
  const listings = db.prepare("SELECT * FROM listings WHERE status='active' AND expires_at > ?").all(now());
  const filters = {
    propertyType: post.property_type,
    beds: post.beds,
    maxRentPerWeek: post.max_rent_per_week,
    parking: post.parking,
    petFriendly: post.pet_friendly,
  };
  const { haversineKm } = requireSuburb();
  const nearRequest = (l) => {
    if (l.suburb === post.suburb) return true;
    if (!Number.isFinite(Number(post.lat)) || !Number.isFinite(Number(post.lng))) return false;
    return haversineKm(Number(post.lat), Number(post.lng), Number(l.lat), Number(l.lng)) <= TENANT_MATCH_RADIUS_KM;
  };
  const matched = listings.filter((l) => nearRequest(l) && matchesFilters(l, {
    ...filters,
    maxRentPerWeek: post.max_rent_per_week,
    minRentPerWeek: post.min_rent_per_week ?? undefined,
  }));
  // Optional minimum rent: do not alert a landlord whose listing is far below
  // the tenant's stated floor (only when the tenant gave one).
  const withinBudget = matched.filter((l) => !post.min_rent_per_week || l.rent_per_week >= post.min_rent_per_week);
  const seen = new Set();
  for (const l of withinBudget) {
    if (seen.has(l.landlord_id)) continue;
    seen.add(l.landlord_id);
    notifyMatch(
      l.landlord_id,
      "tenant_match",
      "A tenant is looking for your property",
      `"${post.bio}", seeking ${post.beds} in ${post.suburb} up to $${Math.round(post.max_rent_per_week / 100)}/wk`,
      { tenantPostId: post.id, listingId: l.id }
    );
  }
  return seen.size;
}
