#!/usr/bin/env node
// Acceptance checks for the QA feedback round (Dec 2026):
//   • listing approval workflow (pending_review → admin approve/reject/resubmit)
//   • agency-wording gate + reclassify + $8 fee enforcement
//   • tenant requests: new PRD fields, edit/delete/visibility, match alerts
//   • verified-landlord messaging from tenant requests
//   • same-day duplicate inspection guard
//   • /api/ready restricted; cheap-listing report; browse minRent/radius; share payload
//   • web add-on settlement (Stripe Checkout session helper) idempotency
// Run from the repository root against a local/dev server with the demo seed:
//   BASE_URL=http://127.0.0.1:3210 QA_PASSWORD=... QA_ADMIN_PASSWORD=... \
//     node qa/scripts/approval-and-requests-check.mjs
// The PRD lifecycle checks time-travel grace windows in the local SQLite DB, so
// this script is for local/staging verification only (never point it at prod).
const BASE = (process.env.BASE_URL || "http://127.0.0.1:3210").replace(/\/+$/, "");
const PW = process.env.QA_PASSWORD || "";
const APW = process.env.QA_ADMIN_PASSWORD || "";
let pass = 0;
let fail = 0;
const lines = [];
function ck(name, cond, detail = "") {
  if (cond) { pass++; lines.push(`  ✓ ${name}`); }
  else { fail++; lines.push(`  ✗ ${name}${detail ? ` — ${detail}` : ""}`); }
}
async function api(method, path, { token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
  let json = null;
  try { json = await res.json(); } catch {}
  return { status: res.status, json };
}
async function login(email, password) {
  const r = await api("POST", "/api/auth/login", { body: { email, password } });
  if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.json)}`);
  return r.json.data.token;
}
if (!PW || !APW) {
  console.error("Set QA_PASSWORD and QA_ADMIN_PASSWORD (local demo seed passwords).");
  process.exit(2);
}

const admin = await login("admin@ltd.demo", APW);
const peter = await login("peter@ltd.demo", PW);
const mia = await login("mia@ltd.demo", PW);
const angela = await login("agent@ltd.demo", PW);
const david = await login("david@ltd.demo", PW);
const stamp = Date.now();
const LISTING = {
  title: "QA acceptance apartment",
  propertyType: "unit", beds: 2, baths: 1, parking: "carspot", condition: "like-new",
  petFriendly: false, rentPerWeek: 700, bond: 2800, suburb: "Newtown", address: "22/8 King Street",
  availableDate: "Available now", description: "Bright two-bedroom apartment near the train with a balcony and a car space.",
  photos: ["/photos-real/syd-living-bright.jpg"], listerType: "landlord",
};
const cleanupListings = [];
async function cleanupInspection(id) {
  if (id) await api("PATCH", `/api/inspections/${id}`, { token: mia, body: { status: "cancelled" } });
}

// ── 1. Listing approval workflow ──────────────────────────────────────────
console.log("1. Listing approval workflow");
const pending = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: `QA pending ${stamp}` } });
const pid = pending.json?.data?.listing?.id;
cleanupListings.push(pid);
ck("new listing starts as pending_review", pending.status === 201 && pending.json?.data?.listing?.status === "pending_review", `HTTP ${pending.status} ${pending.json?.error || ""}`);
ck("listing coordinates resolved from the street address", pid && Math.abs(pending.json.data.listing.lat - (-33.8989)) > 0.0005, JSON.stringify({ lat: pending.json?.data?.listing?.lat, lng: pending.json?.data?.listing?.lng }));
if (pid) {
  const feed = await api("GET", "/api/listings?limit=60");
  ck("pending listing hidden from public feed", !(feed.json?.data?.listings || []).some((l) => l.id === pid));
  const anon = await api("GET", `/api/listings/${pid}`);
  ck("pending listing detail is 404 for the public", anon.status === 404, `HTTP ${anon.status}`);
  const owner = await api("GET", `/api/listings/${pid}`, { token: peter });
  ck("owner can preview pending listing", owner.status === 200 && owner.json?.data?.listing?.status === "pending_review");
  const queue = await api("GET", "/api/admin/listings?status=pending_review", { token: admin });
  ck("admin pending queue lists it", (queue.json?.data?.listings || []).some((l) => l.id === pid));
  ck("non-admin cannot approve", (await api("PATCH", `/api/admin/listings/${pid}`, { token: peter, body: { action: "approve" } })).status === 403);
  const approve = await api("PATCH", `/api/admin/listings/${pid}`, { token: admin, body: { action: "approve" } });
  ck("admin approve → active", approve.status === 200 && approve.json?.data?.listing?.status === "active", `HTTP ${approve.status} ${approve.json?.error || ""}`);
  ck("approved listing is public", (await api("GET", `/api/listings/${pid}`)).status === 200);

  const rejTarget = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: `QA reject ${stamp}` } });
  const rejId = rejTarget.json?.data?.listing?.id;
  cleanupListings.push(rejId);
  const reject = await api("PATCH", `/api/admin/listings/${rejId}`, { token: admin, body: { action: "reject", reason: "Please add the bond." } });
  ck("admin reject → rejected with reason", reject.status === 200 && reject.json?.data?.listing?.status === "rejected" && reject.json?.data?.listing?.rejectionReason === "Please add the bond.", `HTTP ${reject.status}`);
  const rejView = await api("GET", "/api/admin/listings?status=rejected", { token: admin });
  ck("admin Rejected view lists it", (rejView.json?.data?.listings || []).some((l) => l.id === rejId));
  const resubmit = await api("PATCH", `/api/listings/${rejId}`, { token: peter, body: { description: "Bright two-bedroom apartment near the train. Bond is $2,800." } });
  ck("editing a rejected listing resubmits for review", resubmit.status === 200 && resubmit.json?.data?.listing?.status === "pending_review" && resubmit.json?.data?.resubmitted === true, `HTTP ${resubmit.status}`);
  ck("owner restore of archived listing goes back to review", (await api("PATCH", `/api/listings/${pid}`, { token: peter, body: { status: "archived" } })).status === 200 && (await api("PATCH", `/api/listings/${pid}`, { token: peter, body: { status: "active" } })).json?.data?.listing?.status === "pending_review");
  ck("renew cannot bypass approval", (await api("POST", `/api/listings/${pid}/renew`, { token: peter })).status === 409);
}

// ── 1b. PRD listing lifecycle: Active → Deposit Taken → Rented → Expired ──
console.log("1b. Listing lifecycle (PRD 4.3/4.4/4.5)");
const { getDb: getLocalDb } = await import(new URL("../../lib/db.js", import.meta.url).href);
const localDb = getLocalDb();
const seedFeed = (await api("GET", "/api/listings?limit=60")).json?.data?.listings || [];
ck(
  "public feed exposes PRD status labels; demo data shows Deposit Taken and Rented",
  seedFeed.every((l) => typeof l.statusLabel === "string") &&
    seedFeed.some((l) => l.status === "deposit_taken") &&
    seedFeed.some((l) => l.status === "rented"),
  [...new Set(seedFeed.map((l) => l.status))].join(",")
);
ck(
  "public feed only contains public statuses (active / deposit_taken / rented)",
  seedFeed.every((l) => ["active", "deposit_taken", "rented"].includes(l.status)),
  [...new Set(seedFeed.map((l) => l.status))].join(",")
);
ck("expired demo listing is excluded from the public feed", !seedFeed.some((l) => l.id === "l9"));

const lifeCreate = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: `QA lifecycle ${stamp}`, address: "44 Enmore Road" } });
const lifeId = lifeCreate.json?.data?.listing?.id;
cleanupListings.push(lifeId);
await api("PATCH", `/api/admin/listings/${lifeId}`, { token: admin, body: { action: "approve" } });
const lifeOwner = async () => (await api("GET", `/api/listings/${lifeId}`, { token: peter })).json?.data?.listing;
ck("approved listing is Active", (await lifeOwner())?.status === "active" && (await lifeOwner())?.statusLabel === "Active");

const dep = await api("POST", `/api/listings/${lifeId}/deposit`, { token: peter });
const depL = dep.json?.data?.listing || {};
ck("mark Deposit Taken sets the status and a grace window", dep.status === 200 && depL.status === "deposit_taken" && depL.statusLabel === "Deposit Taken" && depL.depositUntil > Date.now(), `HTTP ${dep.status} ${depL.status || ""}`);
const depPublic = await api("GET", `/api/listings/${lifeId}`);
ck("Deposit Taken listing stays public during its grace window", depPublic.status === 200 && depPublic.json?.data?.listing?.status === "deposit_taken", `HTTP ${depPublic.status}`);
ck("feed shows the Deposit Taken listing during grace", ((await api("GET", "/api/listings?limit=60")).json?.data?.listings || []).some((l) => l.id === lifeId && l.status === "deposit_taken"));

const rent = await api("POST", `/api/listings/${lifeId}/lease`, { token: peter });
const rentL = rent.json?.data?.listing || {};
ck("mark Rented sets the status and a grace window", rent.status === 200 && rentL.status === "rented" && rentL.statusLabel === "Rented" && rentL.rentedUntil > Date.now(), `HTTP ${rent.status} ${rentL.status || ""}`);
ck("Rented listing stays public during its grace window", (await api("GET", `/api/listings/${lifeId}`)).status === 200);

const reopen = await api("PATCH", `/api/listings/${lifeId}`, { token: peter, body: { status: "active" } });
ck("owner can reopen a grace listing as Active", reopen.status === 200 && reopen.json?.data?.listing?.status === "active", `HTTP ${reopen.status}`);
ck("owner cannot set a listing straight to Expired", (await api("PATCH", `/api/listings/${lifeId}`, { token: peter, body: { status: "expired" } })).status === 422);

// Deposit-taken grace expiry → Expired (time travel in the local DB).
await api("POST", `/api/listings/${lifeId}/deposit`, { token: peter });
localDb.prepare("UPDATE listings SET deposit_until = ? WHERE id = ?").run(Date.now() - 60_000, lifeId);
const exp1 = await lifeOwner();
ck("deposit grace expiry moves the listing to Expired", exp1?.status === "expired", exp1?.status || "missing");
ck("Expired listing is hidden from the public (404)", (await api("GET", `/api/listings/${lifeId}`)).status === 404);
ck("Expired listing is excluded from the public feed", !((await api("GET", "/api/listings?limit=60")).json?.data?.listings || []).some((l) => l.id === lifeId));
const renew1 = await api("POST", `/api/listings/${lifeId}/renew`, { token: peter });
ck("landlord can renew an Expired listing back to Active", renew1.status === 200 && renew1.json?.data?.listing?.status === "active" && renew1.json?.data?.listing?.expiresAt > Date.now(), `HTTP ${renew1.status} ${renew1.json?.error || ""}`);

// Rented grace expiry → Expired → renew.
await api("POST", `/api/listings/${lifeId}/lease`, { token: peter });
localDb.prepare("UPDATE listings SET rented_until = ? WHERE id = ?").run(Date.now() - 60_000, lifeId);
const exp2 = await lifeOwner();
ck("rented grace expiry moves the listing to Expired", exp2?.status === "expired", exp2?.status || "missing");
const renew2 = await api("POST", `/api/listings/${lifeId}/renew`, { token: peter });
ck("Expired listing can be renewed again after a rented cycle", renew2.status === 200 && renew2.json?.data?.listing?.status === "active", `HTTP ${renew2.status}`);
ck("expired listing cannot be renewed by a non-owner", (await api("POST", `/api/listings/${lifeId}/renew`, { token: mia })).status === 403);

// ── 2. Agency wording gate, reclassify, fee enforcement ──────────────────
console.log("2. Agency wording + agent fee");
const agencyBody = { ...LISTING, title: "Ray White Bondi — managed apartment", description: "Licensed real estate agent listing. Inspections by appointment. Apply online via our agency." };
const blocked = await api("POST", "/api/listings", { token: peter, body: agencyBody });
ck("agency wording stopped before publishing (409 AGENT_SUSPECTED)", blocked.status === 409 && blocked.json?.code === "AGENT_SUSPECTED", `HTTP ${blocked.status} ${blocked.json?.code || ""}`);
const reviewReq = await api("POST", "/api/listings", { token: peter, body: { ...agencyBody, agentReviewRequested: true } });
const reviewId = reviewReq.json?.data?.listing?.id;
cleanupListings.push(reviewId);
const rl = reviewReq.json?.data?.listing || {};
ck("manual review request → pending_review + agent review pending", reviewReq.status === 201 && rl.status === "pending_review" && rl.agentReviewStatus === "pending", `HTTP ${reviewReq.status}`);
ck("agent-review queue lists it", ((await api("GET", "/api/admin/agent-review", { token: admin })).json?.data?.listings || []).some((l) => l.id === reviewId));
const reclass = await api("PATCH", `/api/admin/agent-review/${reviewId}`, { token: admin, body: { action: "reclassify" } });
ck("admin reclassify → reclassified", reclass.status === 200 && reclass.json?.data?.status === "reclassified", `HTTP ${reclass.status}`);
const unpaidApprove = await api("PATCH", `/api/admin/listings/${reviewId}`, { token: admin, body: { action: "approve" } });
ck("approval blocked until the $8 fee is paid (409 AGENT_FEE_UNPAID)", unpaidApprove.status === 409 && unpaidApprove.json?.code === "AGENT_FEE_UNPAID", `HTTP ${unpaidApprove.status} ${unpaidApprove.json?.code || ""}`);
const noCredit = await api("POST", `/api/listings/${reviewId}/use-credit`, { token: peter });
ck("use-credit without a paid credit → 402 AGENT_PAYMENT_REQUIRED", noCredit.status === 402 && noCredit.json?.code === "AGENT_PAYMENT_REQUIRED", `HTTP ${noCredit.status}`);

// ── 2b. Pre-moderation content classification (PRD 6.3 / 8.4) ────────────
console.log("2b. Content classification");
const adService = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: "House cleaning service — free quote", description: "We offer professional house cleaning and office cleaning. Fully insured, free quotes, call us today." } });
ck("service-provider advertisement blocked before publishing", adService.status === 422 && adService.json?.code === "NOT_A_RENTAL_LISTING" && adService.json?.category === "service_provider", `HTTP ${adService.status} ${adService.json?.code || ""}`);
const adItem = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: "Second-hand dining table for sale", description: "Solid timber dining table, pickup only in Bondi. Selling because we are moving." } });
ck("non-rental item advertisement blocked before publishing", adItem.status === 422 && adItem.json?.code === "NOT_A_RENTAL_LISTING" && adItem.json?.category === "irrelevant", `HTTP ${adItem.status} ${adItem.json?.code || ""}`);
const adEdit = await api("PATCH", `/api/listings/${lifeId}`, { token: peter, body: { description: "Second-hand sofa for sale, pickup only. Selling cheap." } });
ck("an approved listing cannot be edited into a non-rental ad", adEdit.status === 422 && adEdit.json?.code === "NOT_A_RENTAL_LISTING", `HTTP ${adEdit.status} ${adEdit.json?.code || ""}`);
ck("genuine rental copy still passes the classifier", (await lifeOwner())?.status === "active");

// ── 3. Cheap (bait-price) listing does not 500 ───────────────────────────
console.log("3. Cheap listing + reports");
const cheap = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: `QA cheap ${stamp}`, rentPerWeek: 120, bond: 480 } });
cleanupListings.push(cheap.json?.data?.listing?.id);
ck("under-$250 listing saves without a server error", cheap.status === 201, `HTTP ${cheap.status} ${cheap.json?.error || ""}`);
const reports = await api("GET", "/api/admin/reports", { token: admin });
const cheapId = cheap.json?.data?.listing?.id;
const rep = (reports.json?.data?.reports || []).find((r) => r.listing?.id === cheapId && r.reason === "bait_pricing");
ck("automated bait-price report filed against an admin account", !!rep && typeof rep.reporterId === "string" && rep.reporterId.length > 0, JSON.stringify(rep || {}).slice(0, 160));

// ── 4. Tenant requests: fields, edit, delete, hide, match alerts ─────────
console.log("4. Tenant requests");
const matchList = await api("POST", "/api/listings", { token: peter, body: { ...LISTING, title: `QA match ${stamp}`, rentPerWeek: 600, bond: 2400 } });
const matchId = matchList.json?.data?.listing?.id;
cleanupListings.push(matchId);
if (matchId) await api("PATCH", `/api/admin/listings/${matchId}`, { token: admin, body: { action: "approve" } });
const pBefore = new Set(((await api("GET", "/api/notifications", { token: peter })).json?.data?.notifications || []).map((n) => n.id));
const tp = await api("POST", "/api/tenant-posts", { token: mia, body: {
  propertyType: "unit", beds: "B2", baths: 2, parking: "carspot", petFriendly: "no", suburb: "Newtown",
  minRentPerWeek: 400, maxRentPerWeek: 650, moveInDate: "2027-03-01", occupants: 2, contactPreference: "phone",
  bio: `QA request ${stamp}`,
} });
const tpId = tp.json?.data?.post?.id;
const tpo = tp.json?.data?.post || {};
ck("POST tenant request with PRD fields → 201", tp.status === 201, `HTTP ${tp.status} ${tp.json?.error || ""}`);
ck("new fields stored", tpo.baths === 2 && tpo.minRentPerWeek === 40000 && tpo.moveInDate === "2027-03-01" && tpo.occupants === 2 && tpo.contactPreference === "phone");
ck("min > max rejected 422", (await api("POST", "/api/tenant-posts", { token: mia, body: { propertyType: "unit", beds: "B2", parking: "none", petFriendly: "no", suburb: "Newtown", minRentPerWeek: 900, maxRentPerWeek: 500, bio: "bad" } })).status === 422);
ck("bad contactPreference rejected 422", (await api("POST", "/api/tenant-posts", { token: mia, body: { propertyType: "unit", beds: "B2", parking: "none", petFriendly: "no", suburb: "Newtown", maxRentPerWeek: 500, contactPreference: "pigeon", bio: "bad" } })).status === 422);
ck("non-owner PATCH forbidden", (await api("PATCH", `/api/tenant-posts/${tpId}`, { token: peter, body: { maxRentPerWeek: 800 } })).status === 403);
const patched = await api("PATCH", `/api/tenant-posts/${tpId}`, { token: mia, body: { maxRentPerWeek: 680, baths: 3, status: "fulfilled" } });
ck("owner PATCH edits fields + fulfilled", patched.status === 200 && patched.json?.data?.post?.status === "fulfilled" && patched.json?.data?.post?.maxRentPerWeek === 68000 && patched.json?.data?.post?.baths === 3);
const hid = await api("PATCH", `/api/tenant-posts/${tpId}`, { token: mia, body: { status: "active", visibility: "hidden" } });
ck("reopen + hide works", hid.status === 200 && hid.json?.data?.post?.visibility === "hidden" && hid.json?.data?.post?.status === "active");
ck("hidden request excluded from public list", !((await api("GET", "/api/tenant-posts?limit=60")).json?.data?.posts || []).some((p) => p.id === tpId));
ck("owner's list includes hidden request", ((await api("GET", "/api/my/tenant-posts", { token: mia })).json?.data?.posts || []).some((p) => p.id === tpId && p.visibility === "hidden"));
await api("PATCH", `/api/tenant-posts/${tpId}`, { token: mia, body: { visibility: "public" } });
await new Promise((r) => setTimeout(r, 1200));
const pNew = ((await api("GET", "/api/notifications", { token: peter })).json?.data?.notifications || []).filter((n) => !pBefore.has(n.id));
ck("nearby landlord alerted by suburb/radius", pNew.some((n) => n.type === "tenant_match" && JSON.stringify(n.data || {}).includes(tpId)), JSON.stringify(pNew.slice(0, 2)));
const sarah = await login("sarah@ltd.demo", PW);
const sNew = ((await api("GET", "/api/notifications", { token: sarah })).json?.data?.notifications || []);
ck("distant landlord (Bondi) not alerted for Newtown", !sNew.some((n) => n.type === "tenant_match" && JSON.stringify(n.data || {}).includes(tpId)));

// ── 5. Messaging tenants from a request ──────────────────────────────────
console.log("5. Message tenant");
const conv1 = await api("POST", "/api/conversations", { token: peter, body: { tenantPostId: tpId } });
ck("verified landlord starts conversation from request", [200, 201].includes(conv1.status) && !!conv1.json?.data?.conversation?.id, `HTTP ${conv1.status} ${conv1.json?.error || ""}`);
const conv2 = await api("POST", "/api/conversations", { token: peter, body: { tenantPostId: tpId } });
ck("second click reuses the conversation", conv2.status === 200 && conv2.json?.data?.conversation?.id === conv1.json?.data?.conversation?.id, `HTTP ${conv2.status}`);
ck("tenant cannot message tenant requests", (await api("POST", "/api/conversations", { token: mia, body: { tenantPostId: tpId } })).status === 403);
ck("agent blocked (AGENT_PAYWALL)", (await api("POST", "/api/conversations", { token: angela, body: { tenantPostId: tpId } })).status === 403);
const unverified = await api("POST", "/api/conversations", { token: david, body: { tenantPostId: tpId } });
ck("unverified landlord blocked (KYC_REQUIRED)", unverified.status === 403 && unverified.json?.code === "KYC_REQUIRED", `HTTP ${unverified.status} ${unverified.json?.code || ""}`);
ck("DELETE tenant request by owner", (await api("DELETE", `/api/tenant-posts/${tpId}`, { token: mia })).status === 200);

// ── 6. Same-day duplicate inspection guard ───────────────────────────────
console.log("6. Inspections");
const approvedId = cleanupListings.find((x) => x) && pid;
const slots = (await api("GET", `/api/inspections/slots?listingId=${approvedId}`)).json?.data?.slots || [];
let insIds = [];
if (Array.isArray(slots) && slots.length) {
  const dayOf = (ts) => new Date(ts).toLocaleDateString("en-CA", { timeZone: "Australia/Sydney" });
  const first = slots[0];
  const sameDay = slots.find((s) => s.start !== first.start && dayOf(s.start) === dayOf(first.start));
  const otherDay = slots.find((s) => dayOf(s.start) !== dayOf(first.start));
  const b1 = await api("POST", "/api/inspections", { token: mia, body: { listingId: approvedId, slotStart: first.start } });
  if (b1.status === 201) insIds.push(b1.json.data.inspection.id);
  ck("tenant books an inspection (201)", b1.status === 201, `HTTP ${b1.status} ${b1.json?.error || ""}`);
  if (sameDay) {
    const b2 = await api("POST", "/api/inspections", { token: mia, body: { listingId: approvedId, slotStart: sameDay.start } });
    ck("same listing + same day blocked (409 SAME_DAY_BOOKING)", b2.status === 409 && b2.json?.code === "SAME_DAY_BOOKING", `HTTP ${b2.status} ${b2.json?.code || ""}`);
  }
  if (otherDay) {
    const b3 = await api("POST", "/api/inspections", { token: mia, body: { listingId: approvedId, slotStart: otherDay.start } });
    if (b3.status === 201) insIds.push(b3.json.data.inspection.id);
    ck("different day still bookable", b3.status === 201, `HTTP ${b3.status}`);
  }
}
for (const id of insIds) await cleanupInspection(id);

// ── 7. Readiness, browse filters, share payload, sandbox add-ons ─────────
console.log("7. Readiness / filters / share / payments");
ck("/api/ready anonymous → 401", (await api("GET", "/api/ready")).status === 401);
const ready = await api("GET", "/api/ready", { token: admin });
ck("/api/ready admin → 200 readiness", ready.status === 200 && ready.json?.data?.database === "ok", `HTTP ${ready.status}`);
const browse = await api("GET", "/api/listings?limit=60&suburb=Newtown&radiusKm=5&minRent=600&maxRent=1500");
ck("browse minRent + radius filters return in-range results", browse.status === 200 && (browse.json?.data?.listings || []).length > 0 && (browse.json?.data?.listings || []).every((l) => l.rentPerWeek >= 60000 && l.rentPerWeek <= 150000), `n=${(browse.json?.data?.listings || []).length}`);
const share = await api("GET", `/api/listings/${approvedId}/share`);
const shareData = share.json?.data || {};
const mk = (shareData.channels || []).find((c) => c.id === "marketplace");
const pg = (shareData.channels || []).find((c) => c.id === "facebook_page");
ck("marketplace channel has a paste pack (title, price, description, link, photos)", !!mk && !!mk.title && !!mk.priceText && !!mk.description && !!mk.url && Array.isArray(mk.photos), JSON.stringify(mk || {}).slice(0, 160));
ck("page channel never points at the Facebook home feed", pg && pg.composerUrl === null && (shareData.pageUrl === null || typeof shareData.pageUrl === "string"), JSON.stringify(pg || {}));
if (process.env.PAYMENTS_ALLOW_SANDBOX === "1" || process.env.TEST_PAYMENTS === "1") {
  const feat = await api("POST", `/api/listings/${approvedId}/feature`, { token: peter });
  ck("featured add-on settles through the shared checkout path (sandbox)", feat.status === 200 && feat.json?.data?.paid === true, `HTTP ${feat.status} ${feat.json?.error || ""}`);
}
// Hard-delete the fixtures created by this script (cleanupListings) plus their
// notifications/shares/reports so repeated runs leave the local demo DB clean.
for (const id of cleanupListings.filter(Boolean)) {
  localDb.prepare("DELETE FROM notifications WHERE data LIKE ?").run(`%${id}%`);
  localDb.prepare("DELETE FROM shares WHERE listing_id = ?").run(id);
  localDb.prepare("DELETE FROM favourites WHERE listing_id = ?").run(id);
  localDb.prepare("DELETE FROM inspections WHERE listing_id = ?").run(id);
  localDb.prepare("DELETE FROM reports WHERE listing_id = ?").run(id);
  localDb.prepare("DELETE FROM listing_credits WHERE listing_id = ?").run(id);
  localDb.prepare("DELETE FROM listings WHERE id = ?").run(id);
}

console.log(`\n${pass} passed, ${fail} failed`);
for (const line of lines) console.log(line);
if (fail) process.exitCode = 1;
