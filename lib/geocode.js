// Forward-geocode a listing's street address with OpenStreetMap Nominatim so
// map pins and "distance to the nearest station" use the property, not the
// suburb's centre point. Best-effort: callers fall back to the suburb centre
// when geocoding is unavailable, disabled, or returns an implausible match.
import { haversineKm } from "./sydney.js";

const ENDPOINT = "https://nominatim.openstreetmap.org/search";
// A valid match must stay close to the suburb centre — guards against a
// same-named street in another state or a partial match landing elsewhere.
const MAX_OFFSET_KM = 25;
// Nominatim's usage policy allows at most 1 request/second. Serialise our own
// calls with a small in-process queue; if the queue would delay a listing
// submission by more than MAX_WAIT_MS, skip geocoding and fall back to the
// suburb centre instead of making the user wait.
const MIN_INTERVAL_MS = 1100;
const MAX_WAIT_MS = 2500;
let nextSlotAt = 0;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function reserveSlot() {
  const now = Date.now();
  const wait = Math.max(0, nextSlotAt - now);
  if (wait > MAX_WAIT_MS) return false;
  nextSlotAt = Math.max(now, nextSlotAt) + MIN_INTERVAL_MS;
  if (wait > 0) await sleep(wait);
  return true;
}

function disabled() {
  return process.env.GEOCODE_DISABLED === "1";
}

export function geocodingEnabled() {
  return !disabled();
}

/**
 * Returns { lat, lng } for the address, or null when it can't be resolved.
 * Never throws; the request timeout keeps listing submission fast.
 */
export async function geocodeListingAddress({ address, suburb, postcode, centre }) {
  if (disabled()) return null;
  const line = [String(address || "").trim(), String(suburb || "").trim(), "NSW", String(postcode || "").trim(), "Australia"]
    .filter(Boolean)
    .join(", ");
  if (line.length < 8) return null;
  if (!(await reserveSlot())) return null;
  try {
    const url = `${ENDPOINT}?format=jsonv2&limit=1&countrycodes=au&addressdetails=0&q=${encodeURIComponent(line)}`;
    let res = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": "RentHub/1.0 (listing geocoding; hello@renthub.arviontech.org)",
      },
      signal: AbortSignal.timeout(3500),
    });
    // One polite retry when the upstream asks us to slow down.
    if (res.status === 429 || res.status >= 500) {
      await sleep(MIN_INTERVAL_MS);
      res = await fetch(url, {
        headers: {
          Accept: "application/json",
          "User-Agent": "RentHub/1.0 (listing geocoding; hello@renthub.arviontech.org)",
        },
        signal: AbortSignal.timeout(3500),
      });
    }
    if (!res.ok) return null;
    const rows = await res.json();
    const hit = Array.isArray(rows) ? rows[0] : null;
    const lat = Number(hit?.lat);
    const lng = Number(hit?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (centre && Number.isFinite(Number(centre.lat)) && Number.isFinite(Number(centre.lng))) {
      if (haversineKm(Number(centre.lat), Number(centre.lng), lat, lng) > MAX_OFFSET_KM) return null;
    }
    return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  } catch {
    return null;
  }
}
