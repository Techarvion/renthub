// Facebook group sync, the headline v3 feature.
//
// The group is the top of the rental funnel: admins review captured posts and
// publish them as listings that keep the original author and permalink.
// Adapters are interchangeable so the demo runs offline (`fixtures`), can use a
// local read-only capture (`capture`), or talk to the official Graph API
// (`graph`). Every adapter normalises to the same shape and rows are upserted
// by `fb_post_id`, so repeated runs never duplicate posts.
//
// How to connect a real group, adapter modes, moderation flow and consent/ToS
// notes: docs/v3/SYNC.md.
import fs from "node:fs";
import path from "node:path";
import { getDb, now, uid, audit } from "./db.js";
import { sanitizeText, PARKING_OPTIONS, PROPERTY_TYPES } from "./validate.js";
import { findSuburb, findSuburbInText } from "./sydney.js";
import { LISTING_TTL_MS } from "./scheduler.js";
import { isCuratedPhoto, rotatePick, stableHash, syncedPhotoPool } from "./photos.js";

const FIXTURES_PATH = path.join(process.cwd(), "data", "fixtures", "fb-posts.json");
const CAPTURE_PATH = path.join(process.cwd(), "data", "fb-capture.json");
const GRAPH_VERSION = "v19.0";
const GRAPH_TIMEOUT_MS = 15000;
// A capture file older than this is treated as stale (not a live connection).
const CAPTURE_FRESH_MS = 24 * 60 * 60 * 1000;
const MAX_POSTS_PER_RUN = 100;

export const ADAPTERS = ["auto", "graph", "capture", "fixtures"];
const SYNC_OWNER_EMAIL = () => process.env.FB_SYNC_OWNER_EMAIL || "community@ltd.demo";

const FALLBACK_SUBURB = { name: "Sydney", postcode: "2000", lat: -33.8688, lng: 151.2093 };

// ── Adapter selection ────────────────────────────────────────────────────────

function graphConfigured() {
  return Boolean(String(process.env.FB_GROUP_ID || "").trim() && String(process.env.FB_GROUP_TOKEN || "").trim());
}

export function facebookSyncEnabled() {
  // The scheduler only runs when explicitly enabled (FB_SYNC_ENABLED=1); seeding
  // and the admin "Sync now" action work regardless.
  return ["1", "true", "yes"].includes(String(process.env.FB_SYNC_ENABLED || "").trim().toLowerCase());
}

function captureFile() {
  if (!fs.existsSync(CAPTURE_PATH)) return null;
  try {
    return JSON.parse(fs.readFileSync(CAPTURE_PATH, "utf8"));
  } catch {
    return null;
  }
}

/** A capture file counts as "connected" only while it is fresh (< 24h old). */
export function captureFresh() {
  const capture = captureFile();
  const capturedAt = Number(capture?.capturedAt);
  return Number.isFinite(capturedAt) && Date.now() - capturedAt <= CAPTURE_FRESH_MS;
}

export function groupUrl() {
  const configured = String(process.env.FB_GROUP_URL || "").trim();
  if (configured) return configured;
  const id = String(process.env.FB_GROUP_ID || "").trim();
  return id ? `https://www.facebook.com/groups/${encodeURIComponent(id)}/` : null;
}

/** Resolve the adapter actually in use, plus its connection state. */
export function adapterInfo() {
  const requested = String(process.env.SYNC_ADAPTER || "auto").trim().toLowerCase();
  const normalised = ADAPTERS.includes(requested) ? requested : "auto";
  let adapter = normalised;
  if (normalised === "auto") {
    // Prefer live sources; a stale capture falls back to the offline fixtures.
    if (graphConfigured()) adapter = "graph";
    else if (captureFresh()) adapter = "capture";
    else adapter = "fixtures";
  }
  // "connected" is honest: live Graph credentials or a FRESH capture file only.
  const connected =
    adapter === "graph" ? graphConfigured() : adapter === "capture" ? captureFresh() : false;
  return {
    enabled: facebookSyncEnabled(),
    adapter,
    mode: adapter === "fixtures" ? "demo" : "live",
    connected,
    groupUrl: groupUrl(),
  };
}

// ── Normalisation ────────────────────────────────────────────────────────────

function readJsonFile(filePath, label) {
  let raw;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch {
    throw new Error(`${label} not found at ${path.relative(process.cwd(), filePath)}`);
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${label} is not valid JSON (${path.relative(process.cwd(), filePath)})`);
  }
}

function asPostArray(payload) {
  if (Array.isArray(payload)) return payload;
  if (payload && Array.isArray(payload.posts)) return payload.posts;
  if (payload && Array.isArray(payload.data)) return payload.data;
  return [];
}

function pickMedia(raw) {
  const media = [];
  const push = (value) => {
    if (typeof value !== "string") return;
    const v = value.trim();
    if (!v || media.length >= 10 || media.includes(v)) return;
    media.push(v);
  };
  if (Array.isArray(raw.media)) raw.media.forEach(push);
  push(raw.full_picture);
  push(raw.fullPicture);
  const attachments = Array.isArray(raw.attachments) ? raw.attachments : raw.attachments?.data;
  if (Array.isArray(attachments)) {
    for (const attachment of attachments) {
      push(attachment?.media?.image?.src);
      const sub = Array.isArray(attachment?.subattachments?.data)
        ? attachment.subattachments.data
        : Array.isArray(attachment?.subattachments)
          ? attachment.subattachments
          : [];
      for (const child of sub) push(child?.media?.image?.src);
    }
  }
  return media;
}

function pickPostedAt(raw) {
  const value = raw.postedAt ?? raw.posted_at ?? raw.created_time ?? raw.createdAt ?? null;
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (/^\d+$/.test(String(value))) return Number(value);
  const parsed = Date.parse(String(value));
  return Number.isFinite(parsed) ? parsed : null;
}

function pickPermalink(raw) {
  const value = String(raw.permalink ?? raw.permalink_url ?? raw.url ?? "").trim();
  if (!value) return null;
  if (value.startsWith("/")) return `https://www.facebook.com${value}`;
  return value;
}

/** Normalise one raw post from any adapter into the canonical shape. */
export function normalizePost(raw) {
  if (!raw || typeof raw !== "object") return null;
  const source = { ...raw };
  const fbPostId = String(
    source.fbPostId ?? source.fb_post_id ?? source.id ?? source.postId ?? ""
  ).trim();
  const author = String(
    source.author ?? source.from?.name ?? source.fromName ?? source.authorName ?? "Facebook member"
  ).trim();
  const text = cleanText(source.text ?? source.message ?? source.body ?? source.story ?? "");
  const media = pickMedia(source);
  const postedAt = pickPostedAt(source);
  const permalink = pickPermalink(source);
  if (!fbPostId || !text) return null;
  return { fbPostId, author, text, media, postedAt, permalink };
}

function cleanText(raw) {
  return sanitizeText(raw)
    .replace(/\r\n?/g, "\n")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ── Parser ───────────────────────────────────────────────────────────────────

const RENT_PATTERNS = [
  /\$\s?([\d,]+(?:\.\d{1,2})?)\s*(?:per\s*week|p\/w|pw\b|a\s*week|weekly|\/\s*wk|\/\s*week|wk\b)/i,
  /\b([\d]{3,4})\s*(?:per\s*week|p\/w|pw\b|weekly|\/\s*wk|a\s*week)/i,
  /(?:rent|asking|price)[^\d$]{0,20}\$\s?([\d,]+)/i,
  /\$\s?([\d,]+)/,
];

function parseRent(text) {
  for (const pattern of RENT_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Math.round(Number(String(match[1]).replace(/,/g, "")));
    if (Number.isFinite(value) && value >= 50 && value <= 20000) return value;
  }
  return null;
}

function parseCount(text, pattern) {
  const match = String(text || "").match(pattern);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function detectPropertyType(text, beds) {
  if (/\bstudio\b/i.test(text) || beds === 0) return "studio";
  if (/\b(house|townhouse|town house|terrace|villa|duplex|family home)\b/i.test(text)) return "house";
  if (/\b(unit|apartment|flat|loft)\b/i.test(text)) return "unit";
  return "unit";
}

function detectParking(text) {
  // "no parking" / "no garage" is an explicit absence, not a car space.
  if (/\bno (?:parking|car ?space|garage|carspot)\b/i.test(text)) return "none";
  if (/\b(?:double|single|lock[- ]?up|secure)?\s*garage\b/i.test(text)) return "garage";
  if (/\b(?:car ?space|carspot|car park|parking space|carport|1 car|2 cars)\b/i.test(text)) return "carspot";
  if (/\b(?:on[- ]?street|street parking)\b/i.test(text)) return "on-street";
  if (/\bparking\b/i.test(text)) return "carspot";
  return "none";
}

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*";
const AVAIL = "(?:available|avail)";
const AVAILABLE_PATTERNS = [
  { re: new RegExp(`\\b${AVAIL}\\s+(now|immediately|today)\\b`, "i"), build: () => "Available now" },
  { re: new RegExp(`\\b${AVAIL}\\s+(?:from\\s+|on\\s+)?(\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH})`, "i"), build: (m) => `Available ${m[1]}` },
  { re: new RegExp(`\\b${AVAIL}\\s+(?:from\\s+|on\\s+)?(${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?)`, "i"), build: (m) => `Available ${m[1]}` },
  { re: new RegExp(`\\b${AVAIL}\\s+(?:from\\s+|on\\s+)?([^.,;\\n]{3,40})`, "i"), build: (m) => `Available ${m[1].trim()}` },
  { re: /\b(?:move in|move-in)\s+(now|immediately)\b/i, build: () => "Available now" },
];

function parseAvailableDate(text) {
  for (const { re, build } of AVAILABLE_PATTERNS) {
    const match = text.match(re);
    if (match) return build(match).replace(/\s+/g, " ").trim();
  }
  return null;
}

function stripEmoji(text) {
  return String(text || "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

function clampCount(value, min, max, fallback) {
  if (!Number.isInteger(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

const TYPE_WORD = { studio: "Studio", unit: "Unit", house: "House" };

// Human-readable title generated from parsed fields, never raw post text.
// e.g. "3-Bed House in Parramatta", "Studio in Roselands", "2-Bed Unit in Chatswood".
function buildHumanTitle(parsed, suburb, text = "") {
  if (parsed.notAListing) return "Group post (not a listing)";
  const isRoom = !Number.isInteger(parsed.beds) && /\broom\b/i.test(text);
  const type = isRoom ? "Room" : TYPE_WORD[parsed.propertyType] || "Unit";
  const base = !isRoom && Number(parsed.beds) > 0 ? `${parsed.beds}-Bed ${type}` : type;
  const place = suburb?.name ? ` in ${suburb.name}` : "";
  return `${base}${place}`.slice(0, 120).trim();
}

// Remove Australian phone numbers from captured group text (mobile, landline,
// +61 forms) so published listings do not leak contact numbers around the app.
const PHONE_PATTERNS = [
  /(?:\+?61[\s.-]?)?0?4\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b/g,
  /(?:\+?61[\s.-]?)?0[2-9][\s.-]?\d{4}[\s.-]?\d{4}\b/g,
];

function scrubPhoneNumbers(text) {
  let out = String(text || "");
  // Remove the whole "call ... number" phrase first so no dangling "Call or."
  out = out.replace(
    /\b(?:call|phone|contact|text|sms|ring|mob(?:ile)?)\b[^.\n]*?\b(?:\+?61[\s.-]?)?0?\d[\d\s.-]{7,}\d/gi,
    ""
  );
  for (const pattern of PHONE_PATTERNS) out = out.replace(pattern, "");
  return out
    .replace(/\s+(?:or|and)\s*([.,!?])/gi, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([.,!?])/g, "$1")
    .replace(/\.{2,}/g, ".")
    .trim();
}

function parseDescription(text) {
  // Published copy avoids em dashes (house style); raw group text is retained
  // only in fb_posts.text for attribution/audit.
  const clean = scrubPhoneNumbers(text).replace(/\s*\u2014\s*/g, ", ");
  if (clean.length >= 10) return clean.slice(0, 4800);
  return `Synced from the Landlords & Tenants Direct Facebook group. ${clean}`.slice(0, 4800);
}

/**
 * Turn a normalised Facebook post's free text into listing-ready fields.
 * Tolerant by design: real group posts are messy, so missing values become 0 /
 * null (never a rejection) and `incomplete` records what could not be parsed.
 */
export function parseFbPost(post) {
  const text = cleanText(post?.text ?? "");
  const warnings = [];

  const rentPerWeek = parseRent(text);
  if (rentPerWeek === null) warnings.push("rent not found");

  let beds = parseCount(text, /\b(\d+)\s*(?:bed(?:room)?s?|br\b|bdr\b)/i);
  if (beds === null && /\bstudio\b/i.test(text)) beds = 0;
  if (beds === null) warnings.push("beds not found");
  beds = Number.isInteger(beds) ? clampCount(beds, 0, 12, null) : null;

  // Bathrooms are often not mentioned in group posts; a missing count is
  // optional (approval defaults it to 1) and must not mark the post incomplete.
  let baths = parseCount(text, /\b(\d+)\s*(?:bath(?:room)?s?|ba\b)/i);
  baths = Number.isInteger(baths) ? clampCount(baths, 1, 12, null) : null;

  const suburb = findSuburbInText(text);
  if (!suburb) warnings.push("suburb not found");

  const propertyType = detectPropertyType(text, beds);
  const parking = detectParking(text);
  const availableDate = parseAvailableDate(text);

  // Group posts are not all rentals: admin announcements, policy/land-tax
  // discussion and memes must never become listings. A post is treated as
  // "not a listing" when it has no price/bed signals AND either reads like an
  // announcement or contains no rental intent at all.
  const notAListing = detectNotAListing(text, { rentPerWeek, beds });
  if (notAListing) warnings.push("not a rental listing");

  const parsed = {
    title: buildHumanTitle({ beds, propertyType, notAListing }, suburb, text),
    rentPerWeek: rentPerWeek ?? 0,
    beds,
    baths,
    parking,
    suburb: suburb?.name ?? null,
    propertyType,
    availableDate,
    description: parseDescription(text),
    incomplete: warnings.length > 0,
    notAListing,
    warnings,
  };
  return parsed;
}

const NON_LISTING_TOPICS =
  /\b(?:land\s*tax|landtax|capital gains|negative gearing|stamp duty|interest rates?|rba|policy|legislation|government|treasury|council rates?|tax(?:ed|es|ation)?)\b/i;
const ANNOUNCEMENT_TOPICS =
  /\b(?:join (?:our|the) group|group rules|admin|administrator|moderator|scam|spam|beware|announcement|notice)\b/i;
const RENTAL_INTENT =
  /\b(?:for rent|rental|renting|rent|lease|tenancy|tenant|available|avail|inspect(?:ion)?|apply|application|bond|per week|p\/w|pw|bedroom|bed|unit|apartment|studio|townhouse|granny flat|room|parking|garage|bathroom|bath)\b/i;

function detectNotAListing(text, { rentPerWeek, beds }) {
  // Missing rent AND beds means there is no listing signal at all.
  if (rentPerWeek !== null || Number.isInteger(beds)) return false;
  if (NON_LISTING_TOPICS.test(text) || ANNOUNCEMENT_TOPICS.test(text)) return true;
  return !RENTAL_INTENT.test(text);
}

// ── Adapters ─────────────────────────────────────────────────────────────────

function normalisePayload(payload) {
  return asPostArray(payload)
    .map(normalizePost)
    .filter(Boolean)
    .slice(0, MAX_POSTS_PER_RUN);
}

function readLocalAdapter(filePath, label) {
  return normalisePayload(readJsonFile(filePath, label));
}

async function readGraphAdapter() {
  const groupId = String(process.env.FB_GROUP_ID || "").trim();
  const token = String(process.env.FB_GROUP_TOKEN || "").trim();
  if (!groupId || !token) throw new Error("Facebook Graph adapter requires FB_GROUP_ID and FB_GROUP_TOKEN");
  const params = new URLSearchParams({
    fields: [
      "id",
      "message",
      "created_time",
      "permalink_url",
      "from",
      "full_picture",
      "attachments{media{image{src}},subattachments{data{media{image{src}}}}}",
    ].join(","),
    limit: String(MAX_POSTS_PER_RUN),
    access_token: token,
  });
  const res = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(groupId)}/feed?${params}`, {
    signal: AbortSignal.timeout(GRAPH_TIMEOUT_MS),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.error?.message || `Facebook Graph ${res.status}`);
  }
  return normalisePayload(data);
}

/** Fetch and normalise posts from a specific adapter (default: auto). */
export async function readAdapterPosts(adapter) {
  const resolved = adapter === "auto" || !adapter ? adapterInfo().adapter : adapter;
  if (!ADAPTERS.includes(resolved)) throw new Error(`Unknown sync adapter: ${resolved}`);
  if (resolved === "graph") return readGraphAdapter();
  if (resolved === "capture") return readLocalAdapter(CAPTURE_PATH, "Facebook capture file");
  return readLocalAdapter(FIXTURES_PATH, "Facebook fixtures file");
}

// ── Ingest + run records ─────────────────────────────────────────────────────

/** Upsert normalised posts by fb_post_id. Returns {imported,updated,skipped}. */
export function ingestPosts(db, posts) {
  const stats = { imported: 0, updated: 0, skipped: 0 };
  const seen = new Set();
  const t = now();
  const findExisting = db.prepare("SELECT * FROM fb_posts WHERE fb_post_id = ?");
  const updateExisting = db.prepare(
    `UPDATE fb_posts SET author = ?, text = ?, media = ?, posted_at = ?, permalink = ?, parsed = ?, updated_at = ?
     WHERE id = ?`
  );
  const insertNew = db.prepare(
    `INSERT INTO fb_posts (id, fb_post_id, author, text, media, posted_at, permalink, status, listing_id, parsed, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?, 'pending', NULL, ?, ?, ?)`
  );

  for (const post of posts) {
    if (!post || !post.fbPostId || !post.text || seen.has(post.fbPostId)) {
      stats.skipped += 1;
      continue;
    }
    seen.add(post.fbPostId);
    const parsed = JSON.stringify(parseFbPost(post));
    const media = JSON.stringify(post.media || []);
    const postedAt = post.postedAt ?? null;
    const permalink = post.permalink ?? null;
    const author = post.author ?? null;
    const existing = findExisting.get(post.fbPostId);
    if (!existing) {
      insertNew.run(uid(), post.fbPostId, author, post.text, media, postedAt, permalink, parsed, t, t);
      stats.imported += 1;
      continue;
    }
    const unchanged =
      existing.author === author &&
      existing.text === post.text &&
      existing.media === media &&
      existing.posted_at === postedAt &&
      existing.permalink === permalink &&
      existing.parsed === parsed;
    if (unchanged) {
      stats.skipped += 1;
      continue;
    }
    updateExisting.run(author, post.text, media, postedAt, permalink, parsed, t, existing.id);
    stats.updated += 1;
  }
  return stats;
}

export function publicRun(row) {
  if (!row) return null;
  return {
    id: row.id,
    startedAt: row.started_at,
    finishedAt: row.finished_at,
    adapter: row.adapter,
    imported: row.imported,
    updated: row.updated,
    skipped: row.skipped,
    status: row.status,
    error: row.error,
  };
}

/**
 * Run one sync. Safe to call repeatedly: posts are deduped by fb_post_id.
 * Never throws for adapter/runtime failures, the run row records the error so
 * the admin UI can show it.
 */
export async function runFacebookSync({ adapter = null } = {}) {
  const db = getDb();
  const info = adapterInfo();
  const requested = adapter && adapter !== "auto" ? adapter : info.adapter;
  if (!ADAPTERS.includes(requested)) {
    throw new Error(`Unknown sync adapter: ${requested}`);
  }
  const runId = uid();
  const startedAt = now();
  db.prepare("INSERT INTO sync_runs (id, started_at, adapter, status) VALUES (?,?,?, 'running')")
    .run(runId, startedAt, requested);

  try {
    const posts = await readAdapterPosts(requested);
    const stats = ingestPosts(db, posts);
    db.prepare(
      "UPDATE sync_runs SET finished_at = ?, imported = ?, updated = ?, skipped = ?, status = 'success' WHERE id = ?"
    ).run(now(), stats.imported, stats.updated, stats.skipped, runId);
    audit(null, "sync.facebook", "sync_run", runId, { adapter: requested, ...stats });
    return { run: publicRun(db.prepare("SELECT * FROM sync_runs WHERE id = ?").get(runId)), stats };
  } catch (e) {
    const message = String(e?.message || "Facebook sync failed").slice(0, 500);
    db.prepare("UPDATE sync_runs SET finished_at = ?, status = 'error', error = ? WHERE id = ?")
      .run(now(), message, runId);
    console.error("facebook sync failed:", message);
    return { run: publicRun(db.prepare("SELECT * FROM sync_runs WHERE id = ?").get(runId)), stats: null };
  }
}

/** Status payload for GET /api/sync/facebook. */
export function syncSummary() {
  const db = getDb();
  const info = adapterInfo();
  const count = (status) => db.prepare("SELECT COUNT(*) c FROM fb_posts WHERE status = ?").get(status).c;
  const lastRow = db.prepare("SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 1").get();
  const recent = db.prepare("SELECT * FROM sync_runs ORDER BY started_at DESC LIMIT 10").all();
  // Report the adapter that actually produced the last run (falling back to the
  // resolved adapter when nothing has run yet), so the admin panel never claims
  // "live capture" while the demo is running on fixtures.
  const effectiveAdapter = lastRow?.adapter || info.adapter;
  const mode = effectiveAdapter === "fixtures" ? "demo" : "live";
  const connected =
    effectiveAdapter === "graph" ? graphConfigured() : effectiveAdapter === "capture" ? captureFresh() : false;
  return {
    enabled: info.enabled,
    adapter: effectiveAdapter,
    mode,
    connected,
    groupUrl: info.groupUrl,
    lastRun: publicRun(lastRow),
    stats: {
      total: db.prepare("SELECT COUNT(*) c FROM fb_posts").get().c,
      pending: count("pending"),
      published: count("published"),
      rejected: count("rejected"),
    },
    recentRuns: recent.map(publicRun),
  };
}

// ── Admin review actions ─────────────────────────────────────────────────────

function safeJsonObject(raw) {
  try {
    const value = JSON.parse(raw || "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function resolveSyncOwnerId(db) {
  const email = SYNC_OWNER_EMAIL();
  let row = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(email);
  if (!row) row = db.prepare("SELECT id FROM users WHERE role = 'agent' ORDER BY created_at LIMIT 1").get();
  if (!row) row = db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at LIMIT 1").get();
  if (!row) row = db.prepare("SELECT id FROM users ORDER BY created_at LIMIT 1").get();
  return row?.id || null;
}

// Synced listing galleries stay short (2–4 photos) and prefer the photos that
// came with the original group post, which are local /photos-fb/ files.
function resolveSyncedPhotos(post) {
  const media = [...new Set(safeJsonArray(post.media).filter(isCuratedPhoto))];
  // Synced cards must be visually attributable to the Facebook capture. Do not
  // mix in generic stock photos from /photos-real/; use the Facebook pool
  // instead when the capture has fewer than two photos.
  const photos = media.filter((url) => url.startsWith("/photos-fb/")).slice(0, 4);
  if (photos.length < 2) {
    const pool = syncedPhotoPool().filter((url) => url.startsWith("/photos-fb/"));
    const offset = stableHash(post.fb_post_id);
    for (let i = 0; photos.length < 2 && i < pool.length; i += 1) {
      const candidate = pool[(offset + i) % pool.length];
      if (!photos.includes(candidate)) photos.push(candidate);
    }
  }
  return rotatePick(photos, 0, 4);
}

function safeJsonArray(raw) {
  try {
    const value = JSON.parse(raw || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function cleanSyncedTitle(value, fallback) {
  const title = stripEmoji(String(value || "")).trim();
  const humanPattern = /^(?:\d+-Bed (?:Unit|House|Granny Flat|Sharehouse)|Studio|Room)\b/;
  if (title.length >= 8 && humanPattern.test(title) && !/[$]|\/wk|per week|DM me|INBOX/i.test(title)) {
    return title.slice(0, 120);
  }
  return fallback;
}

/**
 * Approve a captured post: create (or return) its published listing with
 * source=facebook, keeping the original author and permalink.
 */
export function approveFbPostRow(db, post, { ownerId = null } = {}) {
  if (!post) throw new Error("Facebook post not found");
  if (post.status === "published" && post.listing_id) {
    const existing = db.prepare("SELECT * FROM listings WHERE id = ?").get(post.listing_id);
    if (existing) return existing;
  }

  const parsed = safeJsonObject(post.parsed);
  const text = cleanText(post.text || "");
  if (parsed.notAListing) {
    const err = new Error("Post does not look like a rental listing");
    err.code = "NOT_A_LISTING";
    throw err;
  }
  const suburb = findSuburb(parsed.suburb) || findSuburbInText(text) || FALLBACK_SUBURB;
  const owner = ownerId || resolveSyncOwnerId(db);
  if (!owner) throw new Error("No owner account available for synced listings");

  const beds = clampCount(Number(parsed.beds), 0, 12, 1);
  const baths = clampCount(Number(parsed.baths), 1, 12, 1);
  const rentDollars =
    Number.isFinite(Number(parsed.rentPerWeek)) && Number(parsed.rentPerWeek) >= 50 && Number(parsed.rentPerWeek) <= 20000
      ? Math.round(Number(parsed.rentPerWeek))
      : 0;
  const propertyType = PROPERTY_TYPES.includes(parsed.propertyType) ? parsed.propertyType : "unit";
  const parking = PARKING_OPTIONS.includes(parsed.parking) ? parsed.parking : "none";
  const typeWord = {
    unit: "Unit",
    house: "House",
    studio: "Studio",
    "granny-flat": "Granny Flat",
    room: "Room",
    sharehouse: "Sharehouse",
  }[propertyType] || "Unit";
  const fallbackTitle = beds > 0 ? `${beds}-Bed ${typeWord} in ${suburb.name}` : `Studio in ${suburb.name}`;
  const title = cleanSyncedTitle(parsed.title, fallbackTitle);
  const description = String(parsed.description || text).trim().slice(0, 5000) ||
    "Synced from the Landlords & Tenants Direct Facebook group.";
  const availableDate = String(parsed.availableDate || "").trim() || "Available now";
  const photos = resolveSyncedPhotos(post);

  const dbId = uid();
  const t = now();
  db.prepare(
    `INSERT INTO listings (id, landlord_id, title, property_type, beds, baths, parking, pet_friendly, condition,
       rent_per_week, bond, suburb, postcode, lat, lng, address, description, photos, available_date, status,
       featured, premium, pinned, views, created_at, expires_at, source, source_author, source_url, fb_post_id, music_track_id)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    dbId, owner, title, propertyType, beds, baths, parking, 0, "like-new",
    rentDollars * 100, rentDollars * 400, suburb.name, suburb.postcode, suburb.lat, suburb.lng,
    `${suburb.name}, NSW ${suburb.postcode}`, description, JSON.stringify(photos), availableDate,
    "active", 0, 0, 0, 0, t, t + LISTING_TTL_MS,
    "facebook", post.author || null, post.permalink || null, post.fb_post_id || null, null
  );

  db.prepare("UPDATE fb_posts SET status = 'published', listing_id = ?, updated_at = ? WHERE id = ?")
    .run(dbId, t, post.id);
  audit(owner, "fb_post.approve", "fb_post", post.id, { listingId: dbId });
  return db.prepare("SELECT * FROM listings WHERE id = ?").get(dbId);
}

export function rejectFbPostRow(db, post) {
  if (!post) throw new Error("Facebook post not found");
  const t = now();
  db.prepare("UPDATE fb_posts SET status = 'rejected', updated_at = ? WHERE id = ?").run(t, post.id);
  // A rejected post must not stay visible: archive its listing if one exists.
  if (post.listing_id) {
    db.prepare("UPDATE listings SET status = 'archived' WHERE id = ?").run(post.listing_id);
  }
  audit(null, "fb_post.reject", "fb_post", post.id, { listingId: post.listing_id || null });
  return db.prepare("SELECT * FROM fb_posts WHERE id = ?").get(post.id);
}

export function reparseFbPostRow(db, post) {
  if (!post) throw new Error("Facebook post not found");
  const parsed = parseFbPost(post);
  db.prepare("UPDATE fb_posts SET parsed = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(parsed), now(), post.id);
  return db.prepare("SELECT * FROM fb_posts WHERE id = ?").get(post.id);
}

/** Public shape for the admin queue. */
export function publicFbPost(row) {
  return {
    id: row.id,
    fbPostId: row.fb_post_id,
    author: row.author,
    text: row.text,
    media: safeJsonArray(row.media),
    postedAt: row.posted_at,
    permalink: row.permalink,
    status: row.status,
    listingId: row.listing_id,
    parsed: safeJsonObject(row.parsed),
  };
}

// ── Scheduler ────────────────────────────────────────────────────────────────

/**
 * Same global-guard pattern as startScheduler(): one timer per process.
 * Runs once on boot, then every SYNC_INTERVAL_MIN minutes (default 15).
 */
export function startFbSync() {
  if (globalThis.__ltdFbSyncStarted) return;
  globalThis.__ltdFbSyncStarted = true;
  if (!facebookSyncEnabled()) return;

  const tick = () => {
    runFacebookSync().catch((e) => console.error("facebook sync scheduler failed", e));
  };
  tick();

  const minutes = Math.max(1, parseInt(process.env.SYNC_INTERVAL_MIN || "15", 10) || 15);
  const timer = setInterval(tick, minutes * 60_000);
  if (typeof timer.unref === "function") timer.unref();
}
