#!/usr/bin/env node
// End-to-end contract verification for API v3.
// Run against the dev server:  npm run verify:api
// Env: BASE_URL (default http://127.0.0.1:3210)
//
// No test framework: each assertion is a check() that records pass/fail and the
// process exits non-zero if anything fails.

import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.BASE_URL || "http://127.0.0.1:3210").replace(/\/+$/, "");
// QA credentials come from the environment — nothing committed.
const QA_PASSWORD = process.env.QA_PASSWORD || "";
const QA_ADMIN_PASSWORD = process.env.QA_ADMIN_PASSWORD || "";

// Coherent gallery sets from data/fixtures/photo-sets.json. Some photos are
// intentionally shared between sets, so coherence is checked as "every photo
// in the listing belongs to at least one single set".
function loadPhotoSets() {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "data", "fixtures", "photo-sets.json"), "utf8"));
    const sets = Array.isArray(raw) ? raw : Array.isArray(raw?.sets) ? raw.sets : [];
    return sets
      .map((entry) => (Array.isArray(entry) ? entry : Array.isArray(entry?.photos) ? entry.photos : []))
      .filter((photos) => photos.length);
  } catch {
    return [];
  }
}
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

let passed = 0;
const failures = [];

function check(name, condition, detail = "") {
  if (condition) {
    passed += 1;
    console.log(`  ✓ ${name}`);
    return true;
  }
  failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`);
  return false;
}

async function api(method, path, { token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) {
    payload = form;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: payload,
    signal: AbortSignal.timeout(15000),
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, json };
}

async function login(email, password) {
  const { status, json } = await api("POST", "/api/auth/login", { body: { email, password } });
  if (status !== 200 || !json?.ok) throw new Error(`login failed for ${email}: HTTP ${status}`);
  return { token: json.data.token, user: json.data.user };
}

function isListingShape(l) {
  return (
    l &&
    typeof l.id === "string" &&
    ["native", "facebook"].includes(l.source) &&
    Number.isInteger(l.photoCount) &&
    l.photoCount >= 0 &&
    l.photoCount <= 6 &&
    Array.isArray(l.photos) &&
    l.photos.length === l.photoCount &&
    Object.prototype.hasOwnProperty.call(l, "music") &&
    (l.music === null ||
      (typeof l.music === "object" && typeof l.music.id === "string" && typeof l.music.url === "string")) &&
    l.landlord &&
    typeof l.landlord.role === "string" &&
    typeof l.landlord.isAgent === "boolean"
  );
}

// Restore the seeded sync demo state (6 published + 2 pending). Seed publishes
// only posts with a parseable rent; drafts approved by earlier verify runs have
// rentPerWeek 0, so they are safe to roll back without touching real seed data.
async function restoreSyncDemoState() {
  try {
    const { getDb } = await import("../lib/db.js");
    const db = getDb();
    const published = db.prepare("SELECT * FROM fb_posts WHERE status = 'published'").all();
    for (const post of published) {
      let parsed = {};
      try {
        parsed = JSON.parse(post.parsed || "{}");
      } catch {
        /* ignore malformed */
      }
      if (Number(parsed.rentPerWeek) > 0) continue;
      if (post.listing_id) {
        db.prepare("DELETE FROM shares WHERE listing_id = ?").run(post.listing_id);
        db.prepare("DELETE FROM listings WHERE id = ?").run(post.listing_id);
      }
      db.prepare("UPDATE fb_posts SET status = 'pending', listing_id = NULL WHERE id = ?").run(post.id);
    }
  } catch {
    /* best-effort only */
  }
}

function uniquePhotos(listings, count) {
  const out = [];
  for (const listing of listings) {
    for (const photo of listing.photos || []) {
      if (!out.includes(photo)) out.push(photo);
      if (out.length >= count) return out;
    }
  }
  return out;
}

async function main() {
  console.log(`API v3 verification against ${BASE}\n`);

  // ── Auth ──────────────────────────────────────────────────────────────────
  console.log("Auth");
  let admin;
  let agent;
  let landlord;
  let tenant;
  try {
    admin = await login("admin@ltd.demo", QA_ADMIN_PASSWORD);
    agent = await login("agent@ltd.demo", QA_PASSWORD);
    landlord = await login("peter@ltd.demo", QA_PASSWORD);
    tenant = await login("mia@ltd.demo", QA_PASSWORD);
    check("admin login returns admin role", admin.user.role === "admin", admin.user.role);
    check("agent login returns agent role", agent.user.role === "agent", agent.user.role);
    check("tenant login works (fixtures for authz checks)", tenant.user.role === "tenant");
  } catch (e) {
    check("demo accounts can log in", false, e.message);
    summary();
    return;
  }
  // Verification must be repeatable: clear any paid agent credits left by a
  // previous run or a manual test before asserting the unpaid path.
  try {
    const { getDb } = await import("../lib/db.js");
    getDb().prepare("DELETE FROM listing_credits WHERE user_id = ?").run(agent.user.id);
  } catch (e) {
    check("test setup can clear agent credits", false, e.message);
  }

  const { status: meStatus, json: meJson } = await api("GET", "/api/auth/me", { token: agent.token });
  check("GET /api/auth/me works with bearer token", meStatus === 200 && meJson?.data?.user?.role === "agent", `HTTP ${meStatus}`);
  const providers = await api("GET", "/api/auth/providers");
  check("auth providers endpoint reports Google availability", providers.status === 200 && typeof providers.json?.data?.google === "boolean", `HTTP ${providers.status}`);

  // ── Email/password lifecycle ─────────────────────────────────────────────
  console.log("\nEmail/password auth");
  const stamp = Date.now();
  const authEmail = `qa-auth-${stamp}@example.test`;
  const authPassword = "AuthTest123!";
  const register = await api("POST", "/api/auth/register", {
    body: { role: "tenant", firstName: "QA", lastName: "Auth", email: authEmail, password: authPassword },
  });
  const authUserId = register.json?.data?.user?.id;
  check("registration creates an email/password account", register.status === 201 && typeof authUserId === "string", `HTTP ${register.status} ${register.json?.error || ""}`);
  const duplicate = await api("POST", "/api/auth/register", {
    body: { role: "tenant", firstName: "QA", lastName: "Auth", email: authEmail, password: authPassword },
  });
  check("duplicate registration is rejected", duplicate.status === 409, `HTTP ${duplicate.status}`);
  const wrongLogin = await api("POST", "/api/auth/login", { body: { email: authEmail, password: "WrongPassword!" } });
  check("wrong password is rejected", wrongLogin.status === 401, `HTTP ${wrongLogin.status}`);
  const forgot = await api("POST", "/api/auth/forgot-password", { body: { email: authEmail } });
  const resetUrl = forgot.json?.data?.devLink;
  check("password reset is available or safely disabled without email", forgot.status === 200 || forgot.status === 503, `HTTP ${forgot.status}`);
  if (resetUrl) {
    check("password reset issues a one-time link", forgot.status === 200 && typeof resetUrl === "string", `HTTP ${forgot.status}`);
    const resetToken = new URL(resetUrl).searchParams.get("token");
    const newPassword = "AuthTest456!";
    const reset = await api("POST", "/api/auth/reset-password", { body: { token: resetToken, password: newPassword } });
    check("password reset succeeds with the token", reset.status === 200 && reset.json?.data?.reset === true, `HTTP ${reset.status}`);
    const oldLogin = await api("POST", "/api/auth/login", { body: { email: authEmail, password: authPassword } });
    const newLogin = await api("POST", "/api/auth/login", { body: { email: authEmail, password: newPassword } });
    check("old password no longer works after reset", oldLogin.status === 401, `HTTP ${oldLogin.status}`);
    check("new password works after reset", newLogin.status === 200, `HTTP ${newLogin.status}`);
    const replay = await api("POST", "/api/auth/reset-password", { body: { token: resetToken, password: "AuthTest789!" } });
    check("reset token cannot be replayed", replay.status === 410, `HTTP ${replay.status}`);
  } else {
    console.log("  · password-reset token checks skipped: email delivery is not configured in this environment");
  }
  const suspendEmail = `qa-suspend-${stamp}@example.test`;
  const suspended = await api("POST", "/api/auth/register", {
    body: { role: "tenant", firstName: "QA", lastName: "Suspend", email: suspendEmail, password: authPassword },
  });
  const suspendedId = suspended.json?.data?.user?.id;
  if (suspendedId) {
    const { getDb } = await import("../lib/db.js");
    const db = getDb();
    db.prepare("UPDATE users SET suspended = 1 WHERE id = ?").run(suspendedId);
    const suspendedLogin = await api("POST", "/api/auth/login", { body: { email: suspendEmail, password: authPassword } });
    check("suspended account cannot sign in", suspendedLogin.status === 403, `HTTP ${suspendedLogin.status}`);
    db.prepare("DELETE FROM password_resets WHERE user_id IN (?, ?)").run(authUserId, suspendedId);
    db.prepare("DELETE FROM notifications WHERE user_id IN (?, ?)").run(authUserId, suspendedId);
    db.prepare("DELETE FROM audit_log WHERE entity = 'user' AND entity_id IN (?, ?)").run(authUserId, suspendedId);
    db.prepare("DELETE FROM users WHERE id IN (?, ?)").run(authUserId, suspendedId);
  }

  const readyAnon = await api("GET", "/api/ready");
  check("GET /api/ready is not public (401 without an admin/monitor token)", readyAnon.status === 401 && !readyAnon.json?.data, `HTTP ${readyAnon.status}`);
  const ready = await api("GET", "/api/ready", { token: admin.token });
  check("GET /api/ready reports db/uploads/schema readiness to admins", ready.status === 200 && ready.json?.data?.database === "ok" && ready.json?.data?.uploads === "ok" && ready.json?.data?.schema?.listingCredits === true, `HTTP ${ready.status} ${ready.json?.error || ""}`);
  // ── Local services advertising ───────────────────────────────────────────
  console.log("\nAdvertising");
  const adEmail = `qa-ad-${Date.now()}@example.test`;
  const adApply = await api("POST", "/api/ads/apply", {
    body: {
      businessName: "QA Harbour Cleaning",
      contactName: "QA Tester",
      email: adEmail,
      phone: "0400000000",
      website: "https://example.test",
      category: "cleaning",
      headline: "QA end-of-lease cleaning",
      body: "Verification advertisement for the local services strip.",
      suburb: "Chatswood",
    },
  });
  const adId = adApply.json?.data?.id;
  check("local business can apply to advertise", adApply.status === 201 && typeof adId === "string", `HTTP ${adApply.status} ${adApply.json?.error || ""}`);
  const adQueue = await api("GET", "/api/admin/ads?status=pending", { token: admin.token });
  check("admin sees pending advertising applications", adQueue.status === 200 && (adQueue.json?.data?.advertisements || []).some((a) => a.id === adId), `HTTP ${adQueue.status}`);
  const adApprove = await api("PATCH", `/api/admin/ads/${adId}`, { token: admin.token, body: { action: "approve" } });
  check("admin can approve an advertisement", adApprove.status === 200 && adApprove.json?.data?.advertisement?.status === "active", `HTTP ${adApprove.status}`);
  const adPublic = await api("GET", "/api/ads");
  check("approved ad appears in the public local-services strip", adPublic.status === 200 && (adPublic.json?.data?.ads || []).some((a) => a.id === adId), `HTTP ${adPublic.status}`);
  try {
    const { getDb } = await import("../lib/db.js");
    getDb().prepare("DELETE FROM advertisements WHERE id = ?").run(adId);
  } catch { /* best-effort */ }

  // ── Listings ──────────────────────────────────────────────────────────────
  console.log("\nListings");
  const feed = await api("GET", "/api/listings?limit=60");
  const listings = feed.json?.data?.listings || [];
  check("GET /api/listings returns 200", feed.status === 200);
  check("feed has at least 12 listings", listings.length >= 12, `got ${listings.length}`);
  check(
    "public feed only contains public PRD statuses (active / deposit_taken / rented)",
    listings.every((l) => ["active", "deposit_taken", "rented"].includes(l.status)),
    [...new Set(listings.map((l) => l.status))].join(",")
  );
  check("public listings carry a statusLabel", listings.every((l) => typeof l.statusLabel === "string" && l.statusLabel.length > 0));
  const badShape = listings.find((l) => !isListingShape(l));
  check("every feed listing has v3 shape (source/photoCount/music/landlord)", !badShape, badShape?.id);
  const photoCounts = listings.map((l) => l.photoCount);
  const completePhotoListings = listings.filter((l) => l.photoCount >= 4 && l.photoCount <= 6);
  check(
    "at least 12 demo listings carry 4–6 unique photos",
    completePhotoListings.length >= 12,
    `counts: ${[...new Set(photoCounts)].join(",")}`
  );
  check(
    "agent listing exists in feed (landlord.isAgent)",
    listings.some((l) => l.landlord.isAgent === true)
  );

  const nativeListings = listings.filter((l) => l.source === "native");
  check("feed contains at least 12 native listings", nativeListings.length >= 12, `got ${nativeListings.length}`);
  const demoNatives = nativeListings.filter((l) => /^l\d+$/.test(l.id));
  check(
    "native demo listings use /photos-real/ photos",
    demoNatives.length >= 12 &&
      demoNatives.every((l) => l.photos.length >= 4 && l.photos.every((p) => p.startsWith("/photos-real/"))),
    `native demo listings: ${demoNatives.length}`
  );
  check(
    "native demo listings have unique photos within each listing",
    demoNatives.every((l) => new Set(l.photos).size === l.photos.length)
  );
  const photoSets = loadPhotoSets();
  if (photoSets.length) {
    check(
      "native demo galleries stay within one coherent photo set per listing",
      demoNatives.every((l) => photoSets.some((set) => l.photos.every((photo) => set.includes(photo)))),
      demoNatives.map((l) => l.id).join(",")
    );
  }
  // No listing may point at a file that does not exist (browser 404s).
  const missingPhotoFiles = [];
  for (const listing of listings) {
    for (const photo of listing.photos) {
      if (!photo.startsWith("/")) continue;
      if (!fs.existsSync(path.join(process.cwd(), "public", photo.slice(1)))) {
        missingPhotoFiles.push(`${listing.id}:${photo}`);
      }
    }
  }
  check("every listing photo resolves to a file on disk (no 404s)", missingPhotoFiles.length === 0, missingPhotoFiles.slice(0, 5).join(", "));

  const detailId = listings[0]?.id;
  const detail = await api("GET", `/api/listings/${detailId}`);
  check("GET /api/listings/:id returns the listing", detail.status === 200 && detail.json?.data?.listing?.id === detailId);
  check("listing detail has v3 shape", isListingShape(detail.json?.data?.listing));

  const fbFeed = await api("GET", "/api/listings?source=facebook&limit=60");
  const fbListings = fbFeed.json?.data?.listings || [];
  check("?source=facebook filter returns only synced listings", fbListings.length >= 6 && fbListings.every((l) => l.source === "facebook"), `got ${fbListings.length}`);
  check("?source=facebook listings carry sourceAuthor", fbListings.every((l) => typeof l.sourceAuthor === "string" && l.sourceAuthor.length > 0));
  check(
    "synced titles are human-generated (no raw price/emoji/DM text)",
    fbListings.every(
      (l) =>
        /^(?:\d+-Bed (?:Unit|House)|Studio|Room)\b/.test(l.title) &&
        l.title.length <= 120 &&
        !/\$|\/wk|per week|DM me|✅|INBOX/i.test(l.title)
    ),
    fbListings.map((l) => l.title).join(" | ")
  );
  check(
    "synced listings are owned by the Rent Hub system landlord (no Agent badge)",
    fbListings.every(
      (l) =>
        l.landlord.role === "landlord" &&
        l.landlord.isAgent === false &&
        l.landlord.firstName === "Rent Hub" &&
        l.landlord.company === "Landlords & Tenants Direct"
    )
  );
  check(
    "seeded synced listings have 2–4 photos from /photos-fb/",
    fbListings.length >= 6 &&
      fbListings.every(
        (l) => l.photoCount >= 2 && l.photoCount <= 4 && l.photos.filter((p) => p.startsWith("/photos-fb/")).length >= 2
      ),
    fbListings.map((l) => l.photoCount).join(",")
  );

  // Photo hard limit (create + patch).
  const sixPhotos = uniquePhotos(listings, 6);
  check("feed provides at least 6 unique local photos for create tests", sixPhotos.length === 6, `got ${sixPhotos.length}`);
  const baseListingBody = {
    title: "Verification two-bed near Chatswood station",
    propertyType: "unit",
    beds: 2,
    baths: 1,
    parking: "carspot",
    petFriendly: false,
    condition: "like-new",
    rentPerWeek: 720,
    bond: 2880,
    suburb: "Chatswood",
    address: "1/1 Verification Street, Chatswood",
    description: "Created by scripts/verify-api.mjs to assert the v3 contract end to end.",
    availableDate: "Available now",
    photos: sixPhotos,
  };
  const seven = await api("POST", "/api/listings", {
    token: landlord.token,
    body: { ...baseListingBody, photos: [...sixPhotos, "/photos-real/interior-bedroom.jpg"] },
  });
  check("create listing with 7 photos → 422 PHOTO_LIMIT", seven.status === 422 && seven.json?.code === "PHOTO_LIMIT", `HTTP ${seven.status} ${seven.json?.code || seven.json?.error || ""}`);

  // PATCH authorization depends on ownership; the admin account can patch any listing.
  const patchSevenAdmin = await api("PATCH", `/api/listings/${detailId}`, {
    token: admin.token,
    body: { photos: [...sixPhotos, "/photos-real/interior-bedroom.jpg"] },
  });
  check("PATCH listing with 7 photos → 422 PHOTO_LIMIT", patchSevenAdmin.status === 422 && patchSevenAdmin.json?.code === "PHOTO_LIMIT", `HTTP ${patchSevenAdmin.status} ${patchSevenAdmin.json?.code || ""}`);

  // ── Music ─────────────────────────────────────────────────────────────────
  console.log("\nMusic");
  const music = await api("GET", "/api/music");
  const tracks = music.json?.data?.tracks || [];
  check("GET /api/music returns 200", music.status === 200);
  check("seeded 4 music tracks", tracks.length >= 4, `got ${tracks.length}`);
  check(
    "track shape is {id,title,mood,durationSec,url,credit}",
    tracks.every(
      (t) =>
        typeof t.id === "string" &&
        typeof t.title === "string" &&
        typeof t.mood === "string" &&
        Number.isInteger(t.durationSec) &&
        t.url.startsWith("/music/") &&
        typeof t.credit === "string"
    )
  );
  const trackId = tracks[0]?.id;

  // ── Agents pay for a 4-week listing + music attach ─────────────────────
  console.log("\nAgent publishing + music");
  check("agent account is not subscribed (pay-per-listing model)", agent.user.agentSubscribed === false);
  const unpaidAgent = await api("POST", "/api/listings", {
    token: agent.token,
    body: { ...baseListingBody, title: "Verification unpaid agent listing" },
  });
  check("agent cannot publish without a paid listing credit", unpaidAgent.status === 402 && unpaidAgent.json?.code === "AGENT_PAYMENT_REQUIRED", `HTTP ${unpaidAgent.status} ${unpaidAgent.json?.code || unpaidAgent.json?.error || ""}`);
  const creditResponse = await api("POST", "/api/listing-credits", {
    token: agent.token,
    body: { plan: "agent-4-week" },
  });
  check("agent can buy a 4-week listing credit", creditResponse.status === 200 && creditResponse.json?.data?.paid === true, `HTTP ${creditResponse.status} ${creditResponse.json?.error || ""}`);
  const agentCreate = await api("POST", "/api/listings", {
    token: agent.token,
    body: { ...baseListingBody, title: "Verification agent-managed two-bed in Chatswood", musicTrackId: trackId, listerType: "agent" },
  });
  const agentListing = agentCreate.json?.data?.listing;
  check("agent can create a listing after paying", agentCreate.status === 201, `HTTP ${agentCreate.status} ${agentCreate.json?.error || ""}`);
  check("agent listing carries the paid 4-week plan", agentListing?.listerType === "agent" && agentListing?.listingPlan === "agent-4-week" && agentListing?.listingFeeCents === 800, `${agentListing?.listerType}/${agentListing?.listingPlan}/${agentListing?.listingFeeCents}`);
  check("agent listing carries landlord.isAgent:true", agentListing?.landlord?.isAgent === true);
  check("agent listing stores musicTrackId as a music object", agentListing?.music?.id === trackId, `${agentListing?.music?.id} vs ${trackId}`);
  check("agent listing photoCount is 6", agentListing?.photoCount === 6, String(agentListing?.photoCount));
  // Clean up the listing this script just created (soft delete) so repeated
  // verification runs do not accumulate test listings in the demo feed.
  if (agentListing?.id) {
    // PRD 4.4 + 4.5 / open question 7: an expired agent listing renews by
    // purchasing a new 4-week credit. (New listings start pending_review, so
    // approve the paid agent listing first.)
    const approveAgent = await api("PATCH", `/api/admin/listings/${agentListing.id}`, { token: admin.token, body: { action: "approve" } });
    check(
      "admin approves the paid agent listing",
      approveAgent.status === 200 && approveAgent.json?.data?.listing?.status === "active",
      `HTTP ${approveAgent.status} ${approveAgent.json?.error || ""}`
    );
    const renewCredit = await api("POST", "/api/listing-credits", { token: agent.token, body: { plan: "agent-4-week" } });
    check("agent can buy a new credit for an expired listing", renewCredit.status === 200 && renewCredit.json?.data?.paid === true, `HTTP ${renewCredit.status}`);
    try {
      const { getDb } = await import("../lib/db.js");
      getDb().prepare("UPDATE listings SET expires_at = ? WHERE id = ?").run(Date.now() - 60_000, agentListing.id);
    } catch { /* best-effort time travel */ }
    const expiredForOwner = await api("GET", `/api/listings/${agentListing.id}`, { token: agent.token });
    check(
      "ended listing shows Expired to its owner",
      expiredForOwner.status === 200 && expiredForOwner.json?.data?.listing?.status === "expired",
      `HTTP ${expiredForOwner.status} ${expiredForOwner.json?.data?.listing?.status || ""}`
    );
    const expiredForPublic = await api("GET", `/api/listings/${agentListing.id}`);
    check("expired listing is hidden from the public", expiredForPublic.status === 404, `HTTP ${expiredForPublic.status}`);
    const renewExpired = await api("POST", `/api/listings/${agentListing.id}/renew`, { token: agent.token });
    check(
      "expired agent listing renews with the new credit",
      renewExpired.status === 200 &&
        renewExpired.json?.data?.listing?.status === "active" &&
        Number(renewExpired.json?.data?.listing?.expiresAt) > Date.now(),
      `HTTP ${renewExpired.status} ${renewExpired.json?.error || ""}`
    );
    const cleanup = await api("DELETE", `/api/listings/${agentListing.id}`, { token: agent.token });
    check("DELETE /api/listings/:id archives the caller's listing", cleanup.status === 200 && cleanup.json?.data?.archived === true, `HTTP ${cleanup.status}`);
    // The DELETE endpoint is a soft archive (row retained by design). As a test
    // harness we hard-remove our own fixture row so repeated runs leave no
    // "Verification…" listings behind in the demo database.
    try {
      const { getDb } = await import("../lib/db.js");
      const db = getDb();
      db.prepare("DELETE FROM shares WHERE listing_id = ?").run(agentListing.id);
      db.prepare("DELETE FROM listings WHERE id = ?").run(agentListing.id);
    } catch {
      /* best-effort cleanup only */
    }
  }
  // ── Listing approval workflow ────────────────────────────────────────────
  console.log("\nListing approval workflow");
  const pendingCreate = await api("POST", "/api/listings", {
    token: landlord.token,
    body: { ...baseListingBody, title: "Verification pending approval" },
  });
  const pendingListing = pendingCreate.json?.data?.listing;
  const pendingId = pendingListing?.id;
  check(
    "new listings start as pending_review",
    pendingCreate.status === 201 && pendingListing?.status === "pending_review",
    `HTTP ${pendingCreate.status} ${pendingListing?.status || ""}`
  );
  if (pendingId) {
    const pubFeed = await api("GET", "/api/listings?limit=60");
    check("pending listing is hidden from the public feed", !(pubFeed.json?.data?.listings || []).some((l) => l.id === pendingId));
    const anonPending = await api("GET", `/api/listings/${pendingId}`);
    check("pending listing detail is hidden from the public (404)", anonPending.status === 404, `HTTP ${anonPending.status}`);
    const ownerPending = await api("GET", `/api/listings/${pendingId}`, { token: landlord.token });
    check("owner can preview a pending listing", ownerPending.status === 200 && ownerPending.json?.data?.listing?.status === "pending_review");
    const queue = await api("GET", "/api/admin/listings?status=pending_review", { token: admin.token });
    check("admin pending queue contains the listing", queue.status === 200 && (queue.json?.data?.listings || []).some((l) => l.id === pendingId));
    const ownerApprove = await api("PATCH", `/api/admin/listings/${pendingId}`, { token: landlord.token, body: { action: "approve" } });
    check("non-admin cannot approve a listing", ownerApprove.status === 403, `HTTP ${ownerApprove.status}`);
    const approve = await api("PATCH", `/api/admin/listings/${pendingId}`, { token: admin.token, body: { action: "approve" } });
    check("admin approve makes the listing active", approve.status === 200 && approve.json?.data?.listing?.status === "active", `HTTP ${approve.status} ${approve.json?.error || ""}`);
    const anonApproved = await api("GET", `/api/listings/${pendingId}`);
    check("approved listing is publicly visible", anonApproved.status === 200, `HTTP ${anonApproved.status}`);

    const rejectTarget = await api("POST", "/api/listings", { token: landlord.token, body: { ...baseListingBody, title: "Verification rejected listing" } });
    const rejectId = rejectTarget.json?.data?.listing?.id;
    const rejected = await api("PATCH", `/api/admin/listings/${rejectId}`, { token: admin.token, body: { action: "reject", reason: "Please add the bond." } });
    check(
      "admin reject marks the listing rejected with a reason",
      rejected.status === 200 && rejected.json?.data?.listing?.status === "rejected" && rejected.json?.data?.listing?.rejectionReason === "Please add the bond.",
      `HTTP ${rejected.status}`
    );
    const rejectedView = await api("GET", "/api/admin/listings?status=rejected", { token: admin.token });
    check("admin Rejected view lists the rejected listing", (rejectedView.json?.data?.listings || []).some((l) => l.id === rejectId));
    const resubmit = await api("PATCH", `/api/listings/${rejectId}`, { token: landlord.token, body: { description: `${baseListingBody.description} Bond included.` } });
    check("editing a rejected listing resubmits it for review", resubmit.status === 200 && resubmit.json?.data?.listing?.status === "pending_review", `HTTP ${resubmit.status} ${resubmit.json?.data?.listing?.status || ""}`);
    const renewBlocked = await api("POST", `/api/listings/${rejectId}/renew`, { token: landlord.token });
    check("renew cannot bypass approval for a listing under review", renewBlocked.status === 409, `HTTP ${renewBlocked.status}`);
    try {
      const { getDb } = await import("../lib/db.js");
      const db = getDb();
      for (const cleanupId of [pendingId, rejectId]) {
        db.prepare("DELETE FROM notifications WHERE data LIKE ?").run(`%${cleanupId}%`);
        db.prepare("DELETE FROM shares WHERE listing_id = ?").run(cleanupId);
        db.prepare("DELETE FROM listings WHERE id = ?").run(cleanupId);
      }
    } catch { /* best-effort fixture cleanup */ }
  }

  // ── Agent detection + admin review + deposit lifecycle ───────────────────
  console.log("\nAgent review + deposit lifecycle");
  const suspected = await api("POST", "/api/listings", {
    token: landlord.token,
    body: {
      ...baseListingBody,
      title: "Verification LJ Hooker managed unit",
      description: "Professionally managed by LJ Hooker. Contact our agency for an inspection by appointment.",
      listerType: "landlord",
    },
  });
  check(
    "agency-style wording is stopped before publishing (409 AGENT_SUSPECTED)",
    suspected.status === 409 && suspected.json?.code === "AGENT_SUSPECTED",
    `HTTP ${suspected.status} ${suspected.json?.code || ""}`
  );
  const reviewReq = await api("POST", "/api/listings", {
    token: landlord.token,
    body: {
      ...baseListingBody,
      title: "Verification LJ Hooker managed unit",
      description: "Professionally managed by LJ Hooker. Contact our agency for an inspection by appointment.",
      listerType: "landlord",
      agentReviewRequested: true,
    },
  });
  const suspectedListing = reviewReq.json?.data?.listing;
  check(
    "manual review request queues it as pending_review + agent review pending",
    reviewReq.status === 201 && suspectedListing?.status === "pending_review" && suspectedListing?.agentReviewStatus === "pending",
    `HTTP ${reviewReq.status} ${suspectedListing?.status || ""} ${suspectedListing?.agentReviewStatus || ""}`
  );
  const agentQueue = await api("GET", "/api/admin/agent-review", { token: admin.token });
  check("admin agent-review queue contains the flagged listing", agentQueue.status === 200 && (agentQueue.json?.data?.listings || []).some((l) => l.id === suspectedListing?.id), `HTTP ${agentQueue.status}`);
  if (suspectedListing?.id) {
    const allow = await api("PATCH", `/api/admin/agent-review/${suspectedListing.id}`, { token: admin.token, body: { action: "allow" } });
    check("admin can allow a suspected agent listing", allow.status === 200 && allow.json?.data?.status === "allowed", `HTTP ${allow.status}`);
    const approveSuspected = await api("PATCH", `/api/admin/listings/${suspectedListing.id}`, { token: admin.token, body: { action: "approve" } });
    check("approved suspected listing goes live", approveSuspected.status === 200 && approveSuspected.json?.data?.listing?.status === "active", `HTTP ${approveSuspected.status}`);
    const deposit = await api("POST", `/api/listings/${suspectedListing.id}/deposit`, { token: landlord.token });
    check(
      "deposit taken moves the listing to Deposit Taken with a grace window",
      deposit.status === 200 &&
        deposit.json?.data?.listing?.status === "deposit_taken" &&
        deposit.json?.data?.listing?.depositTaken === true &&
        Number(deposit.json?.data?.listing?.depositUntil) > Date.now(),
      `HTTP ${deposit.status} ${deposit.json?.data?.listing?.status || ""}`
    );
    const depositPublic = await api("GET", `/api/listings/${suspectedListing.id}`);
    check(
      "deposit-taken listing stays public during its grace window",
      depositPublic.status === 200 && depositPublic.json?.data?.listing?.status === "deposit_taken",
      `HTTP ${depositPublic.status} ${depositPublic.json?.data?.listing?.status || ""}`
    );
    const rented = await api("POST", `/api/listings/${suspectedListing.id}/lease`, { token: landlord.token });
    check(
      "marking rented moves the listing to Rented with a grace window",
      rented.status === 200 &&
        rented.json?.data?.listing?.status === "rented" &&
        Number(rented.json?.data?.listing?.rentedUntil) > Date.now(),
      `HTTP ${rented.status} ${rented.json?.data?.listing?.status || ""}`
    );
    const rentedPublic = await api("GET", `/api/listings/${suspectedListing.id}`);
    check(
      "rented listing stays public during its grace window",
      rentedPublic.status === 200 && rentedPublic.json?.data?.listing?.status === "rented",
      `HTTP ${rentedPublic.status}`
    );
    try {
      const { getDb } = await import("../lib/db.js");
      const db = getDb();
      db.prepare("DELETE FROM notifications WHERE data LIKE ?").run(`%${suspectedListing.id}%`);
      db.prepare("DELETE FROM shares WHERE listing_id = ?").run(suspectedListing.id);
      db.prepare("DELETE FROM listings WHERE id = ?").run(suspectedListing.id);
    } catch { /* best-effort fixture cleanup */ }
  }

  const badMusic = await api("POST", "/api/listings", {
    token: agent.token,
    body: { ...baseListingBody, title: "Verification bad music", musicTrackId: "does-not-exist" },
  });
  check("unknown musicTrackId → 422 BAD_MUSIC", badMusic.status === 422 && badMusic.json?.code === "BAD_MUSIC", `HTTP ${badMusic.status} ${badMusic.json?.code || ""}`);

  const compliance = await api("POST", "/api/listings", {
    token: landlord.token,
    body: { ...baseListingBody, title: "Verification compliance", description: "Nice unit but no students need apply, sorry everyone." },
  });
  check("compliance scan still blocks discriminatory copy", compliance.status === 422 && compliance.json?.code === "COMPLIANCE", `HTTP ${compliance.status} ${compliance.json?.code || ""}`);

  const serviceAd = await api("POST", "/api/listings", {
    token: landlord.token,
    body: { ...baseListingBody, title: "House cleaning service — free quote", description: "We offer professional house cleaning and office cleaning. Fully insured, free quotes, call us today." },
  });
  check("service-provider advertisement blocked before publishing", serviceAd.status === 422 && serviceAd.json?.code === "NOT_A_RENTAL_LISTING", `HTTP ${serviceAd.status} ${serviceAd.json?.code || ""}`);
  const itemAd = await api("POST", "/api/listings", {
    token: landlord.token,
    body: { ...baseListingBody, title: "Second-hand dining table for sale", description: "Solid timber dining table, pickup only. Selling because we are moving." },
  });
  check("non-rental item advertisement blocked before publishing", itemAd.status === 422 && itemAd.json?.code === "NOT_A_RENTAL_LISTING", `HTTP ${itemAd.status} ${itemAd.json?.code || ""}`);

  // ── Share ─────────────────────────────────────────────────────────────────
  console.log("\nShare");
  const shareTarget = listings.find((l) => l.id === detailId) || listings[0];
  const share = await api("GET", `/api/listings/${shareTarget.id}/share`);
  const shareData = share.json?.data;
  const channelIds = (shareData?.channels || []).map((c) => c.id);
  check("GET /api/listings/:id/share returns 200", share.status === 200);
  check("share url points at /listing/:id", typeof shareData?.url === "string" && shareData.url.endsWith(`/listing/${shareTarget.id}`), shareData?.url);
  check("caption mentions rent and Rent Hub", /\/wk/.test(shareData?.caption || "") && /Rent Hub/.test(shareData?.caption || ""));
  check(
    "share channels match the contract (6 channels)",
    ["facebook_feed", "facebook_page", "marketplace", "instagram", "whatsapp", "copy"].every((id) => channelIds.includes(id)) && channelIds.length === 6,
    channelIds.join(",")
  );
  check(
    "facebook feed channel is a sharer link",
    (shareData?.channels || []).find((c) => c.id === "facebook_feed")?.url?.includes("facebook.com/sharer/sharer.php?u=")
  );
  check(
    "facebook page channel exposes configured flag + page URL/null (never the home feed)",
    typeof (shareData?.channels || []).find((c) => c.id === "facebook_page")?.configured === "boolean" &&
      ((shareData?.channels || []).find((c) => c.id === "facebook_page")?.composerUrl === null ||
        typeof (shareData?.channels || []).find((c) => c.id === "facebook_page")?.composerUrl === "string") &&
      (shareData?.pageUrl === null || typeof shareData?.pageUrl === "string")
  );
  check(
    "whatsapp channel is a wa.me link",
    (shareData?.channels || []).find((c) => c.id === "whatsapp")?.url?.startsWith("https://wa.me/?text=")
  );
  const shareLog = await api("POST", `/api/listings/${shareTarget.id}/share`, { body: { channel: "whatsapp" } });
  check("anonymous share logging works", shareLog.status === 200 && shareLog.json?.data?.logged === true && shareLog.json?.data?.channel === "whatsapp", `HTTP ${shareLog.status}`);
  const badChannel = await api("POST", `/api/listings/${shareTarget.id}/share`, { body: { channel: "myspace" } });
  check("unknown share channel → 422 BAD_CHANNEL", badChannel.status === 422 && badChannel.json?.code === "BAD_CHANNEL");

  // Owner-or-admin: use the admin account so the assertion does not depend on
  // which featured listing the feed returns first.
  const social = await api("POST", `/api/listings/${shareTarget.id}/social-post`, {
    token: admin.token,
    body: { channel: "facebook_page" },
  });
  const socialData = social.json?.data;
  check("POST social-post never 500s without page credentials", social.status === 200, `HTTP ${social.status}`);
  check(
    "social-post falls back to composer (posted:false + caption) when unconfigured",
    socialData?.posted === true || (socialData?.posted === false && socialData?.configured === false && typeof socialData?.caption === "string"),
    JSON.stringify(socialData)
  );
  const instagramPost = await api("POST", `/api/listings/${shareTarget.id}/social-post`, {
    token: admin.token,
    body: { channel: "instagram" },
  });
  check(
    "Instagram posting never 500s and reports its configured state",
    instagramPost.status === 200 && instagramPost.json?.data?.channel === "instagram" && typeof instagramPost.json?.data?.posted === "boolean",
    `HTTP ${instagramPost.status} ${instagramPost.json?.code || instagramPost.json?.error || ""}`
  );

  // ── Facebook sync + admin queue + approve ────────────────────────────────
  console.log("\nFacebook sync");
  const syncUnauth = await api("GET", "/api/sync/facebook");
  check("GET /api/sync/facebook requires auth (401)", syncUnauth.status === 401, `HTTP ${syncUnauth.status}`);
  const syncTenant = await api("GET", "/api/sync/facebook", { token: tenant.token });
  check("GET /api/sync/facebook rejects non-admin (403)", syncTenant.status === 403, `HTTP ${syncTenant.status}`);
  const syncAdmin = await api("GET", "/api/sync/facebook", { token: admin.token });
  const syncData = syncAdmin.json?.data;
  check("admin can read sync status", syncAdmin.status === 200 && typeof syncData?.enabled === "boolean" && typeof syncData?.adapter === "string");
  check(
    "sync status shape includes groupUrl/lastRun/stats/recentRuns",
    Object.prototype.hasOwnProperty.call(syncData || {}, "groupUrl") &&
      ["total", "pending", "published", "rejected"].every((k) => Number.isInteger(syncData?.stats?.[k])) &&
      Array.isArray(syncData?.recentRuns)
  );
  check(
    "sync status is honest about the adapter actually used (adapter/mode/connected)",
    ["live", "demo"].includes(syncData?.mode) &&
      (syncData?.lastRun ? syncData.adapter === syncData.lastRun.adapter : typeof syncData?.adapter === "string") &&
      (syncData?.mode !== "demo" || syncData.connected === false) &&
      (syncData?.adapter !== "fixtures" || syncData.connected === false)
  );
  const syncForbidden = await api("POST", "/api/sync/facebook", { token: tenant.token, body: {} });
  check("POST /api/sync/facebook rejects non-admin (403)", syncForbidden.status === 403, `HTTP ${syncForbidden.status}`);

  const run1 = await api("POST", "/api/sync/facebook", { token: admin.token, body: { adapter: "fixtures" } });
  const run = run1.json?.data?.run;
  check("POST /api/sync/facebook runs the fixtures adapter", run1.status === 200 && run?.adapter === "fixtures", `HTTP ${run1.status} ${run?.adapter || run1.json?.error || ""}`);
  check("sync run succeeds", run?.status === "success", run?.error || String(run1.status));
  check("sync run reports imported/updated/skipped", run && run.imported + run.updated + run.skipped > 0, JSON.stringify(run));
  const run2 = await api("POST", "/api/sync/facebook", { token: admin.token, body: { adapter: "fixtures" } });
  const run2Data = run2.json?.data?.run;
  check("sync is idempotent (second run imports 0)", run2Data?.imported === 0, `imported ${run2Data?.imported}`);
  const syncAfter = (await api("GET", "/api/sync/facebook", { token: admin.token })).json?.data;
  check(
    "after a fixtures run the status reports demo mode, fixtures adapter, connected:false",
    syncAfter?.adapter === "fixtures" && syncAfter?.mode === "demo" && syncAfter?.connected === false &&
      syncAfter?.lastRun?.adapter === "fixtures",
    JSON.stringify({ adapter: syncAfter?.adapter, mode: syncAfter?.mode, connected: syncAfter?.connected })
  );

  await restoreSyncDemoState();
  const queueUnauth = await api("GET", "/api/admin/fb-posts?status=pending");
  check("GET /api/admin/fb-posts requires auth (401)", queueUnauth.status === 401, `HTTP ${queueUnauth.status}`);
  const queueTenant = await api("GET", "/api/admin/fb-posts?status=pending", { token: tenant.token });
  check("GET /api/admin/fb-posts rejects non-admin (403)", queueTenant.status === 403, `HTTP ${queueTenant.status}`);
  const queue = await api("GET", "/api/admin/fb-posts?status=pending&limit=50", { token: admin.token });
  const pendingPosts = queue.json?.data?.posts || [];
  check("admin queue returns at least 2 pending drafts", queue.status === 200 && pendingPosts.length >= 2, `got ${pendingPosts.length}`);
  check(
    "pending post shape includes fbPostId/author/text/media/parsed",
    pendingPosts.every(
      (p) =>
        typeof p.id === "string" &&
        typeof p.fbPostId === "string" &&
        typeof p.text === "string" &&
        Array.isArray(p.media) &&
        typeof p.parsed === "object" &&
        p.status === "pending"
    )
  );
  const notListing = pendingPosts.find((p) => p.parsed?.notAListing === true);
  if (notListing) {
    const refuse = await api("POST", `/api/admin/fb-posts/${notListing.id}/approve`, { token: admin.token });
    check(
      "announcement post is flagged notAListing and cannot be published",
      notListing.parsed?.notAListing === true && refuse.status === 422 && refuse.json?.code === "NOT_A_LISTING",
      `HTTP ${refuse.status} ${refuse.json?.code || ""}`
    );
  } else {
    console.log("  · no notAListing draft in fixtures — announcement guard not exercised");
  }
  const pending = pendingPosts.find((p) => p.parsed?.notAListing !== true) || pendingPosts[0];
  const reparse = await api("POST", `/api/admin/fb-posts/${pending?.id}/reparse`, { token: admin.token });
  check("reparse returns refreshed parsed fields", reparse.status === 200 && typeof reparse.json?.data?.post?.parsed === "object", `HTTP ${reparse.status}`);

  const approve = await api("POST", `/api/admin/fb-posts/${pending?.id}/approve`, { token: admin.token });
  const approved = approve.json?.data?.listing;
  check("approve creates a published listing", approve.status === 200 && typeof approved?.id === "string", `HTTP ${approve.status} ${approve.json?.error || ""}`);
  check("approved listing has source:facebook", approved?.source === "facebook", approved?.source);
  check("approved listing carries sourceAuthor", typeof approved?.sourceAuthor === "string" && approved.sourceAuthor.length > 0);
  check("approved listing carries sourceUrl", typeof approved?.sourceUrl === "string" && approved.sourceUrl.length > 0, approved?.sourceUrl);
  check("approved listing has publishable photos (2–4 unique, from /photos-fb/)", approved?.photoCount >= 2 && approved?.photoCount <= 4 && approved.photos.filter((p) => p.startsWith("/photos-fb/")).length >= 2, String(approved?.photoCount));
  const approveAgain = await api("POST", `/api/admin/fb-posts/${pending?.id}/approve`, { token: admin.token });
  check("approve is idempotent (same listing id)", approveAgain.status === 200 && approveAgain.json?.data?.listing?.id === approved?.id);

  const fbAfter = await api("GET", "/api/listings?source=facebook&limit=60");
  check(
    "approved synced listing appears in the facebook feed",
    (fbAfter.json?.data?.listings || []).some((l) => l.id === approved?.id && l.source === "facebook")
  );
  const approvedDetail = await api("GET", `/api/listings/${approved?.id}`);
  check(
    "approved listing detail keeps source author/url",
    approvedDetail.status === 200 &&
      approvedDetail.json?.data?.listing?.source === "facebook" &&
      approvedDetail.json?.data?.listing?.sourceAuthor === approved?.sourceAuthor
  );

  // Restore the seeded sync state so repeated verify runs see the same
  // 6 published + 2 pending demo (the approve action mutates real data).
  await restoreSyncDemoState();

  // ── Upload hard limit ────────────────────────────────────────────────────
  console.log("\nUpload");
  const pngBytes = Buffer.from(TINY_PNG_BASE64, "base64");
  const makeForm = (count) => {
    const form = new FormData();
    for (let i = 0; i < count; i += 1) {
      form.append("files", new Blob([pngBytes], { type: "image/png" }), `photo-${i}.png`);
    }
    return form;
  };
  const uploadSeven = await api("POST", "/api/upload", { token: landlord.token, form: makeForm(7) });
  check("POST /api/upload with 7 files → 422 PHOTO_LIMIT", uploadSeven.status === 422 && uploadSeven.json?.code === "PHOTO_LIMIT", `HTTP ${uploadSeven.status} ${uploadSeven.json?.code || ""}`);
  const uploadOne = await api("POST", "/api/upload", { token: landlord.token, form: makeForm(1) });
  check("POST /api/upload with 1 file still works", uploadOne.status === 200 && uploadOne.json?.data?.urls?.length === 1, `HTTP ${uploadOne.status}`);

  // ── Logout revokes the old token ─────────────────────────────────────────
  console.log("\nSession revocation");
  const sessionLogin = await api("POST", "/api/auth/login", { body: { email: "mia@ltd.demo", password: QA_PASSWORD } });
  const sessionToken = sessionLogin.json?.data?.token;
  const logout = await api("POST", "/api/auth/logout", { token: sessionToken });
  const afterLogout = await api("GET", "/api/auth/me", { token: sessionToken });
  check("logout revokes the old bearer token", sessionLogin.status === 200 && logout.status === 200 && afterLogout.status === 401, `login=${sessionLogin.status} logout=${logout.status} me=${afterLogout.status}`);

  summary();
}

function summary() {
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.log("\nFailures:");
    for (const failure of failures) console.log(`  - ${failure}`);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("\nverify-api crashed:", e);
  process.exitCode = 1;
});
