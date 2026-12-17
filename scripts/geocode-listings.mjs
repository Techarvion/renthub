#!/usr/bin/env node
// One-off backfill: resolve lat/lng for existing listings from their street
// address (OpenStreetMap Nominatim, ~1 request/second) so map pins and
// "distance to station" use the property instead of the suburb centre.
//
//   node scripts/geocode-listings.mjs            # update rows that are still at the suburb centre
//   node scripts/geocode-listings.mjs --all      # re-resolve every geo-coded listing
//
// Uses the same local data/app.db as the app (run in the container in production).
import { getDb, now } from "../lib/db.js";
import { findSuburb } from "../lib/sydney.js";
import { geocodeListingAddress } from "../lib/geocode.js";

const all = process.argv.includes("--all");
const db = getDb();
const rows = db.prepare("SELECT id, title, address, suburb, postcode, lat, lng FROM listings ORDER BY created_at DESC").all();
let updated = 0;
let skipped = 0;
for (const row of rows) {
  const centre = findSuburb(row.suburb);
  if (!centre) { skipped += 1; continue; }
  const atCentre = Math.abs(Number(row.lat) - centre.lat) < 1e-5 && Math.abs(Number(row.lng) - centre.lng) < 1e-5;
  if (!all && !atCentre) { skipped += 1; continue; }
  const coords = await geocodeListingAddress({
    address: row.address,
    suburb: centre.name,
    postcode: row.postcode,
    centre: { lat: centre.lat, lng: centre.lng },
  });
  if (!coords) {
    console.log(`  · ${row.title} — no match (${row.address}, ${row.suburb})`);
    skipped += 1;
  } else {
    db.prepare("UPDATE listings SET lat = ?, lng = ?, updated_geo_at = ? WHERE id = ?")
      .run(coords.lat, coords.lng, now(), row.id);
    console.log(`  ✓ ${row.title} — ${row.address}, ${row.suburb} → ${coords.lat}, ${coords.lng}`);
    updated += 1;
  }
  await new Promise((r) => setTimeout(r, 1100)); // Nominatim rate limit: 1 req/sec
}
console.log(`Geocoded ${updated} listing(s); ${skipped} skipped.`);
