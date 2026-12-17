import { findSuburb } from "./sydney.js";
import { musicTrackExists } from "./music.js";
import { AMENITIES } from "./amenities.js";

export { AMENITIES };

export const PROPERTY_TYPES = ["studio", "unit", "house", "granny-flat", "room", "sharehouse"];
export const BED_OPTIONS = ["B1", "B2", "B3", "B4+"];
export const PARKING_OPTIONS = ["garage", "carspot", "on-street", "none"];
export const PET_OPTIONS = ["yes", "no", "must-have"];
export const CONDITIONS = ["new", "like-new", "renovated", "original"];

export const CONTACT_PREFERENCES = ["message", "phone", "email"];
export const TENANT_POST_STATUSES = ["active", "fulfilled", "closed"];
export const TENANT_POST_VISIBILITIES = ["public", "hidden"];

export function validateAmenities(input) {
  if (input === undefined) return { error: null, value: undefined };
  if (!Array.isArray(input)) return { error: "amenities must be a list", value: null };
  const picked = [...new Set(input.map((a) => String(a)).filter((a) => AMENITIES.includes(a)))];
  if (picked.length > AMENITIES.length) return { error: "too many amenities", value: null };
  return { error: null, value: picked };
}

// Optional listing-specific contact details (fall back to the account when missing).
export function validateListingContact(body) {
  const out = { contactName: null, contactPhone: null, contactEmail: null };
  if (body.contactName !== undefined && body.contactName !== null && String(body.contactName).trim() !== "") {
    const name = sanitizeText(body.contactName).slice(0, 80);
    if (!name) return { error: "contactName is invalid" };
    out.contactName = name;
  }
  if (body.contactPhone !== undefined && body.contactPhone !== null && String(body.contactPhone).trim() !== "") {
    const phone = sanitizeText(body.contactPhone).replace(/[^\d+()\s-]/g, "").slice(0, 40);
    if (phone.replace(/\D/g, "").length < 6) return { error: "contactPhone is invalid" };
    out.contactPhone = phone;
  }
  if (body.contactEmail !== undefined && body.contactEmail !== null && String(body.contactEmail).trim() !== "") {
    const email = String(body.contactEmail).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) return { error: "contactEmail is invalid" };
    out.contactEmail = email;
  }
  return { error: null, value: out };
}

// Hard product limit: no listing (native or synced) carries more than 6 photos.
export const PHOTO_MAX = 6;
export const PHOTO_LIMIT_CODE = "PHOTO_LIMIT";
export const PHOTO_LIMIT_MESSAGE = "Maximum 6 photos per listing";

// Allowed local photo path prefixes. Remote URLs and traversal are rejected.
const PHOTO_PATH_RE = /^\/(photos|photos-real|photos-fb|uploads)\/[A-Za-z0-9._-]+$/;

export function countWords(s) {
  return String(s || "").trim().split(/\s+/).filter(Boolean).length;
}

// Defense-in-depth: strip HTML/script from user-authored free-text fields.
// (Rendering layers also escape text; this guards any future non-escaping client.)
export function sanitizeText(s) {
  return String(s ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/javascript:/gi, "")
    .replace(/on\w+\s*=/gi, "")
    .replace(/&lt;script/gi, "")
    .trim();
}

/**
 * Validate a `photos` array for listing create/patch and uploads.
 * Returns { error: {message, code} | null, photos }.
 * More than 6 photos is a hard 422, truncation is never silent.
 */
export function validatePhotos(input) {
  if (!Array.isArray(input)) return { error: null, photos: [] };
  if (input.length > PHOTO_MAX) {
    return { error: { message: PHOTO_LIMIT_MESSAGE, code: PHOTO_LIMIT_CODE }, photos: [] };
  }
  const photos = input
    .filter((p) => typeof p === "string" && p.length <= 500 && PHOTO_PATH_RE.test(p))
    .slice(0, PHOTO_MAX);
  return { error: null, photos };
}

/** musicTrackId is optional; null clears it. Unknown ids are a 422 BAD_MUSIC. */
export function validateMusicTrackId(input) {
  if (input === undefined || input === null || input === "") return { error: null, id: null };
  const id = String(input);
  if (!musicTrackExists(id)) {
    return { error: { message: "Unknown music track", code: "BAD_MUSIC" }, id: null };
  }
  return { error: null, id };
}

export function validateTenantPost(body) {
  const errors = [];
  if (!PROPERTY_TYPES.includes(body.propertyType)) errors.push("propertyType must be studio|unit|house|granny-flat|room|sharehouse");
  if (!BED_OPTIONS.includes(body.beds)) errors.push("beds must be B1|B2|B3|B4+");
  const parking = body.parking || "none";
  if (typeof parking === "string" && !PARKING_OPTIONS.includes(parking)) errors.push("parking invalid");
  if (!PET_OPTIONS.includes(body.petFriendly)) errors.push("petFriendly must be yes|no|must-have");
  const suburb = findSuburb(body.suburb);
  if (!suburb) errors.push("suburb must be a recognised Sydney suburb");
  const maxRent = Math.round(Number(body.maxRentPerWeek));
  if (!Number.isFinite(maxRent) || maxRent < 50 || maxRent > 10000) errors.push("maxRentPerWeek must be between $50 and $10,000");
  const bio = sanitizeText(body.bio);
  const words = countWords(bio);
  if (words < 1) errors.push("bio is required");
  if (words > 40) errors.push(`bio must be 40 words or fewer (currently ${words})`);

  // Optional PRD fields. Omitted values stay null (backwards compatible with
  // older clients that only send the original fields).
  let baths = null;
  if (body.baths !== undefined && body.baths !== null && body.baths !== "") {
    baths = Math.round(Number(body.baths));
    if (!Number.isFinite(baths) || baths < 0 || baths > 12) errors.push("baths must be between 0 and 12");
  }
  let minRent = null;
  if (body.minRentPerWeek !== undefined && body.minRentPerWeek !== null && body.minRentPerWeek !== "") {
    minRent = Math.round(Number(body.minRentPerWeek));
    if (!Number.isFinite(minRent) || minRent < 50 || minRent > 10000) errors.push("minRentPerWeek must be between $50 and $10,000");
    else if (Number.isFinite(maxRent) && minRent > maxRent) errors.push("minRentPerWeek cannot be higher than maxRentPerWeek");
  }
  let occupants = null;
  if (body.occupants !== undefined && body.occupants !== null && body.occupants !== "") {
    occupants = Math.round(Number(body.occupants));
    if (!Number.isFinite(occupants) || occupants < 1 || occupants > 20) errors.push("occupants must be between 1 and 20");
  }
  let moveInDate = null;
  if (body.moveInDate !== undefined && body.moveInDate !== null && String(body.moveInDate).trim() !== "") {
    moveInDate = sanitizeText(body.moveInDate).slice(0, 40);
    if (!moveInDate) errors.push("moveInDate is invalid");
  }
  let contactPreference = null;
  if (body.contactPreference !== undefined && body.contactPreference !== null && body.contactPreference !== "") {
    contactPreference = String(body.contactPreference);
    if (!CONTACT_PREFERENCES.includes(contactPreference)) errors.push("contactPreference must be message|phone|email");
  }

  return {
    errors,
    value: suburb
      ? {
          ...body,
          suburb: suburb.name,
          postcode: suburb.postcode,
          lat: suburb.lat,
          lng: suburb.lng,
          parking,
          maxRentPerWeek: maxRent * 100,
          bio,
          baths,
          minRentPerWeek: minRent === null ? null : minRent * 100,
          moveInDate,
          occupants,
          contactPreference,
        }
      : null,
  };
}

export function validateListing(body) {
  const errors = [];
  if (!PROPERTY_TYPES.includes(body.propertyType)) errors.push("propertyType must be studio|unit|house|granny-flat|room|sharehouse");
  if (!Number.isInteger(body.beds) || body.beds < 0 || body.beds > 12) errors.push("beds invalid");
  if (!Number.isInteger(body.baths) || body.baths < 0 || body.baths > 12) errors.push("baths invalid");
  if (!PARKING_OPTIONS.includes(body.parking)) errors.push("parking must be garage|carspot|on-street|none");
  if (!CONDITIONS.includes(body.condition)) errors.push("condition must be new|like-new|renovated|original");
  const rent = Math.round(Number(body.rentPerWeek));
  if (!Number.isFinite(rent) || rent < 50 || rent > 20000) errors.push("rentPerWeek must be between $50 and $20,000");
  const bond = Math.round(Number(body.bond));
  if (!Number.isFinite(bond) || bond < 0) errors.push("bond invalid");
  const suburb = findSuburb(body.suburb);
  if (!suburb) errors.push("suburb must be a recognised Sydney suburb");
  if (!String(body.title || "").trim()) errors.push("title is required");
  if (!String(body.address || "").trim()) errors.push("address is required");
  const desc = String(body.description || "").trim();
  if (desc.length < 10) errors.push("description must be at least 10 characters");
  if (String(body.title || "").trim().length > 120) errors.push("title must be 120 characters or fewer");
  if (desc.length > 5000) errors.push("description must be 5000 characters or fewer");
  if (!String(body.availableDate || "").trim()) errors.push("availableDate is required");
  const { error: photoError, photos } = validatePhotos(body.photos);
  if (photoError) errors.push(photoError.message);

  return {
    errors,
    value: suburb
      ? {
          ...body,
          beds: body.beds,
          baths: body.baths,
          // Clients submit dollars; storage is cents (matches seed data, PATCH, filters and display).
          rentPerWeek: rent * 100,
          bond: bond * 100,
          suburb: suburb.name,
          postcode: suburb.postcode,
          lat: suburb.lat,
          lng: suburb.lng,
          title: sanitizeText(body.title),
          address: sanitizeText(body.address),
          description: sanitizeText(body.description),
          petFriendly: body.petFriendly ? 1 : 0,
          photos,
        }
      : null,
  };
}

// Optional agency/business details collected for agent accounts (PRD 4.1/6.2).
// ABN is stored as 11 digits; a licence number is free text (state registers vary).
export function validateAgencyDetails(body) {
  const out = { company: undefined, agencyLicence: null, abn: null };
  if (body.company !== undefined && body.company !== null && String(body.company).trim() !== "") {
    const c = sanitizeText(body.company).slice(0, 80);
    if (!c) return { error: "company is invalid" };
    out.company = c;
  }
  if (body.agencyLicence !== undefined && body.agencyLicence !== null && String(body.agencyLicence).trim() !== "") {
    const l = sanitizeText(body.agencyLicence).slice(0, 40);
    if (!l) return { error: "agencyLicence is invalid" };
    out.agencyLicence = l;
  }
  if (body.abn !== undefined && body.abn !== null && String(body.abn).trim() !== "") {
    const digits = String(body.abn).replace(/[\s-]/g, "");
    if (!/^\d{11}$/.test(digits)) return { error: "ABN must be 11 digits" };
    out.abn = digits;
  }
  return { error: null, value: out };
}

export function validateRegistration(body) {
  const errors = [];
  const email = String(body.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("valid email required");
  if (!body.password || String(body.password).length < 8) errors.push("password must be at least 8 characters");
  if (!["landlord", "tenant", "agent"].includes(body.role)) errors.push("role must be landlord|tenant|agent");
  if (!String(body.firstName || "").trim()) errors.push("firstName required");
  if (!String(body.lastName || "").trim()) errors.push("lastName required");
  const agency = body.role === "agent" ? validateAgencyDetails(body) : { error: null, value: { company: undefined, agencyLicence: null, abn: null } };
  if (agency.error) errors.push(agency.error);
  return {
    errors,
    value: errors.length ? null : {
      ...body,
      email,
      firstName: String(body.firstName).trim(),
      lastName: String(body.lastName).trim(),
      company: agency.value.company,
      agencyLicence: agency.value.agencyLicence,
      abn: agency.value.abn,
    },
  };
}

// Keyword-based Fair Trading / anti-discrimination compliance scan.
// Uses specific exclusionary phrasing (not bare identity words) to avoid
// false positives on innocuous text such as "race-condition" or "religion class".
const FORBIDDEN_TERMS = [
  /no (indians|chinese|asians|muslims|arabs|africans|pakistanis|nepalese|filipinos|islanders|aboriginal|indigenous)/i,
  /only (indians|chinese|asians|muslims|arabs|africans|pakistanis|nepalese|filipinos|islanders|aboriginal|indigenous|english)/i,
  /no (singles|students|kids|children|families with|single (mums|mothers|dads|fathers))/i,
  /only (women|men|males|females|married|christians|australians)/i,
  /no (centrelink|pension|dole|unemployed|benefits)/i,
  /no (wo?men|males|females) (tenants|applicants|renters)/i,
  /\b(australians only|english only|christians only|no aboriginals)\b/i,
];

export function complianceScan(text) {
  const hits = FORBIDDEN_TERMS.filter((re) => re.test(String(text))).map((re) => String(re));
  return { flagged: hits.length > 0, hits };
}

export function baitPriceScan(rentPerWeek, suburb) {
  // Flag rents dramatically below the Sydney floor as deceptive "bait" pricing.
  // rentPerWeek is in cents; $250/wk is the floor.
  return rentPerWeek < 25000;
}
