import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { getUserFromRequest, publicUser } from "./auth.js";
import { musicTrackById } from "./music.js";
import { listingStatusLabel } from "./listing-status.js";

export function clientIp(req) {
  const forwarded = req.headers.get("x-forwarded-for") || "";
  const first = forwarded.split(",")[0].trim();
  return first || req.headers.get("x-real-ip") || "unknown";
}

export const SESSION_COOKIE = "rh_session";
export const CSRF_COOKIE = "rh_csrf";
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function setSessionCookie(response, token) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  // Double-submit CSRF token: readable by the web app, checked by middleware.
  response.cookies.set(CSRF_COOKIE, randomUUID(), {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}

export function clearSessionCookie(response) {
  for (const [name, httpOnly] of [[SESSION_COOKIE, true], [CSRF_COOKIE, false]]) {
    response.cookies.set(name, "", {
      httpOnly,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }
  return response;
}

export function ok(data, init = {}) {
  return NextResponse.json({ ok: true, data }, { status: 200, ...init });
}

export function created(data, init = {}) {
  return NextResponse.json({ ok: true, data }, { status: 201, ...init });
}

export function fail(message, status = 400, extra = {}) {
  return NextResponse.json({ ok: false, error: message, ...extra }, { status });
}

export function unauthorized(message = "Authentication required") {
  return fail(message, 401);
}

export function forbidden(message = "Not permitted") {
  return fail(message, 403);
}

export async function readJson(req) {
  try {
    const body = await req.json();
    return { body, error: null };
  } catch {
    return { body: null, error: "Invalid JSON body" };
  }
}

export async function requireUser(req) {
  const user = await getUserFromRequest(req);
  if (!user) return { user: null, response: unauthorized() };
  if (user.suspended) return { user: null, response: forbidden("Account suspended") };
  return { user, response: null };
}

export async function requireRole(req, roles) {
  const { user, response } = await requireUser(req);
  if (!user) return { user: null, response };
  if (!roles.includes(user.role)) {
    return { user: null, response: forbidden("Insufficient permissions") };
  }
  return { user, response: null };
}

// Sanitize a listing row into the public API shape (redacts landlord PII).
export function publicListing(row, landlord = null) {
  const photos = safeJson(row.photos, []);
  const l = {
    id: row.id,
    title: row.title,
    propertyType: row.property_type,
    beds: row.beds,
    baths: row.baths,
    parking: row.parking,
    petFriendly: !!row.pet_friendly,
    condition: row.condition,
    rentPerWeek: row.rent_per_week,
    bond: row.bond,
    suburb: row.suburb,
    postcode: row.postcode,
    lat: row.lat,
    lng: row.lng,
    address: row.address,
    description: row.description,
    photos,
    photoCount: Math.min(photos.length, 6),
    availableDate: row.available_date,
    status: row.status,
    statusLabel: listingStatusLabel(row.status),
    featured: !!row.featured && (!row.featured_until || row.featured_until > Date.now()),
    featuredUntil: row.featured_until ?? null,
    premium: !!row.premium,
    pinned: !!row.pinned,
    views: row.views,
    amenities: safeJson(row.amenities, []),
    contactName: row.contact_name ?? null,
    contactPhone: row.contact_phone ?? null,
    contactEmail: row.contact_email ?? null,
    rejectionReason: row.rejection_reason ?? null,
    reviewedAt: row.reviewed_at ?? null,
    agentReviewStatus: row.agent_review_status || "none",
    agentReviewReason: row.agent_review_reason ?? null,
    source: row.source || "native",
    sourceAuthor: row.source_author ?? null,
    sourceUrl: row.source_url ?? null,
    listerType: row.lister_type || (landlord?.role === "agent" ? "agent" : "landlord"),
    listingPlan: row.listing_plan ?? null,
    listingFeeCents: row.listing_fee_cents ?? 0,
    listingPaidAt: row.listing_paid_at ?? null,
    depositTaken: !!row.deposit_taken_at,
    depositTakenAt: row.deposit_taken_at ?? null,
    depositUntil: row.deposit_until ?? null,
    music: musicTrackById(row.music_track_id),
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    rentedAt: row.rented_at ?? null,
    rentedUntil: row.rented_until ?? null,
    // Legacy aliases kept for older mobile builds; prefer rentedAt/rentedUntil.
    leasedAt: row.rented_at ?? null,
    leasedUntil: row.rented_until ?? null,
  };
  if (landlord) {
    l.landlord = {
      id: landlord.id,
      firstName: landlord.first_name,
      lastName: landlord.last_name,
      verified: landlord.kyc_status === "approved",
      company: landlord.company,
      agencyLicence: landlord.agency_licence ?? null,
      abn: landlord.abn ?? null,
      role: landlord.role,
      isAgent: (row.lister_type || (landlord.role === "agent" ? "agent" : "landlord")) === "agent",
      agentSubscribed: !!landlord.agent_subscribed,
      agentBadge: !!(landlord.agent_badge_until && landlord.agent_badge_until > Date.now()),
    };
  }
  return l;
}

export function publicTenantPost(row) {
  return {
    id: row.id,
    propertyType: row.property_type,
    beds: row.beds,
    baths: row.baths ?? null,
    parking: row.parking,
    petFriendly: row.pet_friendly,
    suburb: row.suburb,
    postcode: row.postcode,
    lat: row.lat,
    lng: row.lng,
    minRentPerWeek: row.min_rent_per_week ?? null,
    maxRentPerWeek: row.max_rent_per_week,
    moveInDate: row.move_in_date ?? null,
    occupants: row.occupants ?? null,
    contactPreference: row.contact_preference ?? null,
    visibility: row.visibility || "public",
    bio: row.bio,
    status: row.status,
    fulfilledAt: row.fulfilled_at ?? null,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
  };
}

export function safeJson(str, fallback) {
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}
