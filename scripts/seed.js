// Seed the database with a realistic Sydney demo dataset + generate legacy
// photo assets. Safe to re-run: demo rows are upserted by deterministic id and
// public photo files are never deleted.
import fs from "node:fs";
import path from "node:path";
import { getDb, now, uid, ensurePhotosDir } from "../lib/db.js";
import { hashPassword } from "../lib/auth.js";
import { LISTING_TTL_MS } from "../lib/scheduler.js";
import { findSuburb } from "../lib/sydney.js";
import { curatedPhotosFb, curatedPhotosReal, listPhotosLegacy, photoExists, rotatePick } from "../lib/photos.js";
import { MUSIC_TRACK_TEMPLATES, listMusicFiles } from "../lib/music.js";
import { adapterInfo, approveFbPostRow, runFacebookSync } from "../lib/facebook.js";

const DAY = 24 * 60 * 60 * 1000;
const FIXTURES_PATH = path.join(process.cwd(), "data", "fixtures", "fb-posts.json");
const CAPTURE_PATH = path.join(process.cwd(), "data", "fb-capture.json");
const MUSIC_META_PATH = path.join(process.cwd(), "data", "fixtures", "music.json");
const PHOTO_SETS_PATH = path.join(process.cwd(), "data", "fixtures", "photo-sets.json");
const PUBLIC_DIR = path.join(process.cwd(), "public");
// Local demo passwords: passed via env, or generated local-only defaults.
// Deployed demo credentials are never stored in this repository.
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "rent-hub-local-demo";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "rent-hub-local-admin";

function slug(value) {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function titleFromFilename(file) {
  return path
    .basename(file, path.extname(file))
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function readJsonIfPresent(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function localPublicFileExists(url) {
  return typeof url === "string" && url.startsWith("/") && fs.existsSync(path.join(PUBLIC_DIR, url.slice(1)));
}

// ── Legacy SVG photo placeholders (kept for older demo pages) ────────────────

function svgPhoto({ label, sub, from, to }) {
  const c1 = from || "#e77450";
  const c2 = to || "#2b2e36";
  const subLabel = sub || "Sydney";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0e2a3a"/><stop offset="1" stop-color="#1d4d61"/>
    </linearGradient>
  </defs>
  <rect width="800" height="600" fill="url(#sky)"/>
  <circle cx="640" cy="120" r="46" fill="#f4d58d" opacity="0.9"/>
  <rect x="0" y="330" width="800" height="270" fill="url(#g)"/>
  <rect x="150" y="250" width="500" height="180" rx="6" fill="${c1}" opacity="0.96"/>
  <polygon points="120,250 400,120 680,250" fill="#3d414c"/>
  <rect x="270" y="330" width="90" height="100" fill="#101115" opacity="0.85"/>
  <rect x="300" y="200" width="80" height="60" fill="#f6f6f7" opacity="0.9"/>
  <text x="400" y="520" font-family="Segoe UI, sans-serif" font-size="40" font-weight="700" fill="#ffffff" text-anchor="middle">${label}</text>
  <text x="400" y="562" font-family="Segoe UI, sans-serif" font-size="22" fill="#ffffff" opacity="0.85" text-anchor="middle">${subLabel}</text>
</svg>`;
}

function writeLegacyPhotos() {
  const dir = ensurePhotosDir();
  const specs = [
    ["bondi-unit", "Modern 2-Bed Unit", "Bondi Beach", "#3b82f6", "#1e3a8a"],
    ["parra-house", "Family Brick House", "Parramatta", "#e77450", "#6b261c"],
    ["chatswood-unit", "City 1-Bed Apartment", "Chatswood", "#10b981", "#064e3b"],
    ["manly-unit", "Beachside Studio", "Manly", "#06b6d4", "#164e63"],
    ["newtown-house", "Renovated Terrace", "Newtown", "#8b5cf6", "#4c1d95"],
    ["ryde-unit", "Sunlit 3-Bed Unit", "Ryde", "#f59e0b", "#78350f"],
    ["surry-unit", "Designer Loft Apartment", "Surry Hills", "#ec4899", "#831843"],
    ["castle-house", "Hilltop Family Home", "Castle Hill", "#84cc16", "#3f6212"],
    ["strath-unit", "Transit-Side Apartment", "Strathfield", "#64748b", "#1e293b"],
    ["mosman-house", "Harbourview Residence", "Mosman", "#0ea5e9", "#082f49"],
  ];
  for (const [file, label, sub, from, to] of specs) {
    fs.writeFileSync(path.join(dir, `${file}.svg`), svgPhoto({ label, sub, from, to }));
  }
}

// ── Users ────────────────────────────────────────────────────────────────────

function seedUsers(db) {
  const pw = (p) => hashPassword(p);
  // Demo passwords are never committed. Set DEMO_PASSWORD / ADMIN_PASSWORD in
  // the environment for local demo data (defaults below are local-dev only and
  // do not match any deployed account).
  const demoPw = DEMO_PASSWORD;
  const adminPw = ADMIN_PASSWORD;
  const users = [
    { id: "u-admin", email: "admin@ltd.demo", role: "admin", first: "Admin", last: "Console", pw: pw(adminPw) },
    { id: "u-peter", email: "peter@ltd.demo", role: "landlord", first: "Peter", last: "Morgan", phone: "+61400111222", pw: pw(demoPw), kyc: "approved" },
    { id: "u-sarah", email: "sarah@ltd.demo", role: "landlord", first: "Sarah", last: "Nguyen", phone: "+61400222333", pw: pw(demoPw), kyc: "approved" },
    { id: "u-david", email: "david@ltd.demo", role: "landlord", first: "David", last: "Rossi", phone: "+61400333444", pw: pw(demoPw), kyc: "none" },
    { id: "u-mia", email: "mia@ltd.demo", role: "tenant", first: "Mia", last: "Chen", phone: "+61400444555", pw: pw(demoPw) },
    { id: "u-liam", email: "liam@ltd.demo", role: "tenant", first: "Liam", last: "Walker", phone: "+61400555666", pw: pw(demoPw) },
    { id: "u-olivia", email: "olivia@ltd.demo", role: "tenant", first: "Olivia", last: "Patel", phone: "+61400666777", pw: pw(demoPw) },
    { id: "u-agent", email: "agent@ltd.demo", role: "agent", first: "Angela", last: "Sharp", company: "Sharp Realty", phone: "+61400777888", pw: pw(demoPw) },
    // System landlord account that owns listings approved from the Facebook
    // group. It is not a demo login (random password); attribution stays in
    // sourceAuthor so synced cards show the original poster, not an agent.
    { id: "u-community", email: "community@ltd.demo", role: "landlord", first: "Rent Hub", last: "", company: "Landlords & Tenants Direct", pw: pw(uid()), kyc: "approved" },
  ];
  const insertUser = db.prepare(
    `INSERT OR IGNORE INTO users (id, email, password_hash, role, first_name, last_name, phone, company, kyc_status, agent_subscribed, agent_plan, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  );
  for (const u of users) {
    insertUser.run(u.id, u.email, u.pw, u.role, u.first, u.last, u.phone || null, u.company || null, u.kyc || "none", 0, null, now() - 60 * DAY);
  }
  return users;
}

// ── Music ────────────────────────────────────────────────────────────────────

/**
 * Seed the soundtrack rows. Prefers data/fixtures/music.json metadata; falls
 * back to whatever mp3s exist in public/music. Tracks whose file is missing are
 * skipped (never seeded as broken URLs).
 */
function seedMusic(db) {
  const meta = readJsonIfPresent(MUSIC_META_PATH);
  const metaTracks = Array.isArray(meta) ? meta : Array.isArray(meta?.tracks) ? meta.tracks : null;
  const files = listMusicFiles();
  const rows = [];

  if (metaTracks?.length) {
    for (const t of metaTracks.slice(0, 8)) {
      if (!t || !t.id || !localPublicFileExists(t.url)) continue;
      rows.push({
        id: String(t.id),
        title: String(t.title || titleFromFilename(t.url)),
        mood: String(t.mood || "Warm"),
        durationSec: Math.max(1, Math.round(Number(t.durationSec) || 25)),
        url: String(t.url),
        credit: String(t.credit || "Rent Hub Studio"),
      });
    }
  }
  if (!rows.length) {
    // No usable metadata rows: derive tracks from the actual mp3 files.
    files.slice(0, 4).forEach((file, index) => {
      const template = MUSIC_TRACK_TEMPLATES[index % MUSIC_TRACK_TEMPLATES.length];
      const url = `/music/${file}`;
      rows.push({
        id: `m-${slug(path.basename(file, path.extname(file)))}`,
        title: titleFromFilename(file) || template.title,
        mood: template.mood,
        durationSec: template.durationSec,
        url,
        credit: template.credit,
      });
    });
  }

  const upsert = db.prepare(
    `INSERT INTO music_tracks (id, title, mood, duration_sec, url, credit, sort_order, created_at)
     VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET title = excluded.title, mood = excluded.mood,
       duration_sec = excluded.duration_sec, url = excluded.url, credit = excluded.credit,
       sort_order = excluded.sort_order`
  );
  rows.forEach((row, index) => upsert.run(row.id, row.title, row.mood, row.durationSec, row.url, row.credit, index, now()));
  return rows;
}

// ── Listings ─────────────────────────────────────────────────────────────────

const LISTING_COLUMNS = [
  "id", "landlord_id", "title", "property_type", "beds", "baths", "parking", "pet_friendly",
  "condition", "rent_per_week", "bond", "suburb", "postcode", "lat", "lng", "address", "description",
  "photos", "available_date", "status", "featured", "premium", "pinned", "views", "created_at",
  "expires_at", "rented_at", "rented_until", "deposit_taken_at", "deposit_until",
  "source", "source_author", "source_url", "fb_post_id", "music_track_id",
];

// Curated coherent galleries from data/fixtures/photo-sets.json: each set is
// one property (exterior/interior/kitchen/bedroom/bath). Photos in a set are
// never mixed with another set. Missing files are dropped defensively.
function loadPhotoSets() {
  const data = readJsonIfPresent(PHOTO_SETS_PATH);
  const raw = Array.isArray(data) ? data : Array.isArray(data?.sets) ? data.sets : [];
  return raw
    .map((entry, index) => ({
      id: entry?.id || `set-${index}`,
      label: entry?.label || "",
      photos: [...new Set((Array.isArray(entry) ? entry : entry?.photos || []).filter((photo) => typeof photo === "string" && photoExists(photo)))],
    }))
    .filter((set) => set.photos.length >= 4);
}

// Coherent galleries are grouped by property kind so a studio listing does not
// show a house exterior (the pool is cycled within each group).
function isHouseSet(set) {
  return /house|terrace|townhouse|town house|granny/i.test(`${set.id} ${set.label}`);
}

// Drop photo paths whose files are missing and de-duplicate within a listing.
function validatedPhotos(input) {
  const list = Array.isArray(input)
    ? input
    : (() => {
        try {
          return JSON.parse(input || "[]");
        } catch {
          return [];
        }
      })();
  return [...new Set(list.filter((photo) => typeof photo === "string" && photoExists(photo)))].slice(0, 6);
}

function upsertListing(db, listing) {
  const photos = validatedPhotos(listing.photos);
  if (!photos.length) console.warn(`  ! listing ${listing.id} has no photos that exist on disk`);
  const values = LISTING_COLUMNS.map((column) =>
    column === "photos" ? JSON.stringify(photos) : listing[column] ?? null
  );
  const updates = LISTING_COLUMNS.filter((c) => c !== "id")
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");
  db.prepare(
    `INSERT INTO listings (${LISTING_COLUMNS.join(", ")})
     VALUES (${LISTING_COLUMNS.map(() => "?").join(", ")})
     ON CONFLICT(id) DO UPDATE SET ${updates}`
  ).run(...values);
}

function seedNativeListings(db, musicIds) {
  const real = curatedPhotosReal();
  const fb = curatedPhotosFb();
  // Native listings use real rental photography; Facebook photos are reserved
  // for the "Synced from Facebook" listings (fallbacks keep the demo alive if
  // either pool is not populated yet).
  const pool = real.length ? real : fb.length ? fb : listPhotosLegacy();
  if (!pool.length) throw new Error("No photo files found under public/photos-real, public/photos-fb or public/photos");
  const photoSets = loadPhotoSets();

  const musicFor = (index) => (musicIds.length ? musicIds[index % musicIds.length] : null);

  const specs = [
    {
      id: "l1", landlord_id: "u-peter", title: "Bright 2-Bed Unit Steps from Bondi Beach", property_type: "unit",
      beds: 2, baths: 1, parking: "carspot", pet_friendly: 0, condition: "like-new", rent_per_week: 78000,
      bond: 312000, suburb: "Bondi Beach", address: "12/58 Hall Street, Bondi Beach",
      description: "Light-filled top-floor unit with ocean glimpses, polished floors and a north-facing balcony. Walk to the beach, cafes and express buses to the CBD. Gas kitchen, built-in robes and a secure car space.",
      available_date: "Available now", status: "active", featured: 1, premium: 1, views: 421, created_at: now() - 3 * DAY, photoCount: 6, music: true,
    },
    {
      id: "l2", landlord_id: "u-sarah", title: "Family Brick House, 4 Bed, 2 Bath, Double Garage", property_type: "house",
      beds: 4, baths: 2, parking: "garage", pet_friendly: 1, condition: "renovated", rent_per_week: 110000,
      bond: 440000, suburb: "Parramatta", address: "7 Wattle Grove, Parramatta",
      description: "Renovated four-bedroom family home on a quiet street, close to Parramatta Park and Westfield. Large yard, modern kitchen, ducted air-conditioning and a double lock-up garage. Pets considered on application.",
      available_date: "In 2 weeks", status: "active", featured: 1, views: 388, created_at: now() - 5 * DAY, photoCount: 5,
    },
    {
      id: "l3", landlord_id: "u-peter", title: "City 1-Bed Apartment near Chatswood Station", property_type: "unit",
      beds: 1, baths: 1, parking: "none", pet_friendly: 0, condition: "new", rent_per_week: 62000,
      bond: 248000, suburb: "Chatswood", address: "3/21 Anderson Street, Chatswood",
      description: "Brand-new one-bedroom apartment 400m from Chatswood station. Smeg appliances, stone benchtops, NBN ready and a shared rooftop garden. Perfect for professionals.",
      available_date: "Available now", status: "active", premium: 1, views: 205, created_at: now() - 2 * DAY, photoCount: 4, music: true,
    },
    {
      id: "l4", landlord_id: "u-david", title: "Beachside Studio, Walk to Manly Ferry", property_type: "studio",
      beds: 0, baths: 1, parking: "on-street", pet_friendly: 0, condition: "original", rent_per_week: 52000,
      bond: 208000, suburb: "Manly", address: "2/9 The Corso, Manly",
      description: "Compact studio in the heart of Manly, seconds from the ferry wharf and beach. Includes a kitchenette, laundry access and unlimited on-street parking permits.",
      available_date: "Available now", status: "active", views: 141, created_at: now() - 5 * DAY, photoCount: 4,
    },
    {
      id: "l5", landlord_id: "u-sarah", title: "Renovated 2-Bed Terrace with Courtyard", property_type: "house",
      beds: 2, baths: 1, parking: "on-street", pet_friendly: 1, condition: "renovated", rent_per_week: 85000,
      bond: 340000, suburb: "Newtown", address: "44 Enmore Road, Newtown",
      description: "Charming renovated terrace with original fireplaces, a private courtyard and a short walk to King Street's cafes, theatres and trains.",
      available_date: "In 3 weeks", status: "active", featured: 1, views: 312, created_at: now() - 6 * DAY, photoCount: 5,
    },
    {
      id: "l6", landlord_id: "u-peter", title: "Sunlit 3-Bed Unit, Quiet Top Ryde Pocket", property_type: "unit",
      beds: 3, baths: 2, parking: "garage", pet_friendly: 1, condition: "like-new", rent_per_week: 92000,
      bond: 368000, suburb: "Ryde", address: "5/30 Buffalo Road, Ryde",
      description: "Spacious three-bedroom unit with two bathrooms, secure garage and a large balcony overlooking landscaped gardens. Close to Top Ryde shopping centre and buses.",
      available_date: "Deposit taken", status: "deposit_taken", views: 98, created_at: now() - 4 * DAY, photoCount: 6,
      deposit_taken_at: now() - 4 * 3600_000, deposit_until: now() + 20 * 3600_000,
    },
    {
      id: "l7", landlord_id: "u-sarah", title: "Designer Loft, Surry Hills Lifestyle", property_type: "unit",
      beds: 1, baths: 1, parking: "none", pet_friendly: 0, condition: "like-new", rent_per_week: 72000,
      bond: 288000, suburb: "Surry Hills", address: "6/112 Crown Street, Surry Hills",
      description: "Architect-designed loft with exposed brick, double-height ceilings and a sun-drenched living space. Minutes from Central Station and Surry Hills' best dining.",
      available_date: "Available now", status: "active", views: 267, created_at: now() - 5 * DAY, photoCount: 4,
    },
    {
      id: "l8", landlord_id: "u-peter", title: "Hilltop 4-Bed Family Home", property_type: "house",
      beds: 4, baths: 3, parking: "garage", pet_friendly: 1, condition: "renovated", rent_per_week: 120000,
      bond: 480000, suburb: "Castle Hill", address: "19 Heritage Drive, Castle Hill",
      description: "Elevated family residence with sweeping district views, a media room, and a resort-style pool. Minutes from Castle Towers and quality schools.",
      available_date: "Rented", status: "rented", views: 511, created_at: now() - 12 * DAY,
      rented_at: now() - 2 * 3600_000, rented_until: now() + 22 * 3600_000, photoCount: 5,
    },
    {
      id: "l9", landlord_id: "u-david", title: "Transit-Side 2-Bed Apartment", property_type: "unit",
      beds: 2, baths: 1, parking: "carspot", pet_friendly: 0, condition: "original", rent_per_week: 64000,
      bond: 256000, suburb: "Strathfield", address: "8/11 The Boulevarde, Strathfield",
      description: "Well-kept apartment a short stroll to Strathfield station. Open-plan living and a leafy outlook.",
      available_date: "Expired", status: "expired", views: 173, created_at: now() - 32 * DAY,
      expires_at: now() - 4 * DAY, photoCount: 4,
    },
    {
      id: "l10", landlord_id: "u-agent", title: "Managed 2-Bed Apartment with Harbour Glimpses", property_type: "unit",
      beds: 2, baths: 1, parking: "carspot", pet_friendly: 0, condition: "like-new", rent_per_week: 95000,
      bond: 380000, suburb: "North Sydney", address: "14/100 Walker Street, North Sydney",
      description: "Professionally managed two-bedroom apartment with harbour glimpses, a study nook and secure parking. Walk to North Sydney station, cafes and the ferry. Agent-managed with 24-hour maintenance.",
      available_date: "Available now", status: "active", featured: 1, views: 156, created_at: now() - 1 * DAY, photoCount: 5, music: true,
    },
    {
      id: "l11", landlord_id: "u-sarah", title: "Sunny 2-Bed Apartment, 300m to Coogee Beach", property_type: "unit",
      beds: 2, baths: 1, parking: "none", pet_friendly: 1, condition: "renovated", rent_per_week: 89000,
      bond: 356000, suburb: "Coogee", address: "5/22 Carr Street, Coogee",
      description: "North-facing apartment with a sunlit living room, updated kitchen and a shared garden. A three-minute walk to Coogee Beach and the coastal walk. Pets considered.",
      available_date: "In 2 weeks", status: "active", views: 74, created_at: now() - 8 * 3600_000, photoCount: 4,
    },
    {
      id: "l12", landlord_id: "u-david", title: "Warehouse-Style 1-Bed with Private Courtyard", property_type: "unit",
      beds: 1, baths: 1, parking: "on-street", pet_friendly: 0, condition: "original", rent_per_week: 68000,
      bond: 272000, suburb: "Marrickville", address: "9/309 Illawarra Road, Marrickville",
      description: "Character-filled one-bedroom conversion with high ceilings, timber floors and a private courtyard. Steps from Marrickville station, breweries and the Sunday farmers market.",
      available_date: "Available now", status: "active", views: 63, created_at: now() - 5 * 3600_000, photoCount: 4,
    },
    {
      id: "l13", landlord_id: "u-sarah", title: "Light-Filled 1-Bed with Balcony, Zetland", property_type: "unit",
      beds: 1, baths: 1, parking: "carspot", pet_friendly: 0, condition: "new", rent_per_week: 73000,
      bond: 292000, suburb: "Zetland", address: "1203/1 Grandstand Parade, Zetland",
      description: "Modern one-bedroom apartment with a north-facing balcony, stone kitchen and a secure car space. Minutes to Green Square station, East Village and the CBD.",
      available_date: "In 1 week", status: "active", views: 41, created_at: now() - 3 * 3600_000, photoCount: 5,
    },
  ];

  const unitSets = photoSets.filter((set) => !isHouseSet(set));
  const houseSets = photoSets.filter((set) => isHouseSet(set));
  let unitCursor = 0;
  let houseCursor = 0;

  specs.forEach((spec, index) => {
    const suburb = findSuburb(spec.suburb);
    if (!suburb) throw new Error(`Seed listing ${spec.id} uses unknown suburb ${spec.suburb}`);
    // One coherent property set per listing, matched to the property kind and
    // cycled when there are more listings than sets. Sets are never mixed.
    let photos;
    if (photoSets.length) {
      const isHouse = spec.property_type === "house";
      const group = isHouse ? (houseSets.length ? houseSets : photoSets) : unitSets.length ? unitSets : photoSets;
      const set = isHouse ? group[houseCursor++ % group.length] : group[unitCursor++ % group.length];
      photos = rotatePick(set.photos, 0, 6);
    } else {
      photos = rotatePick(pool, index * 3, spec.photoCount || 4);
    }
    const createdAt = spec.created_at;
    upsertListing(db, {
      id: spec.id,
      landlord_id: spec.landlord_id,
      title: spec.title,
      property_type: spec.property_type,
      beds: spec.beds,
      baths: spec.baths,
      parking: spec.parking,
      pet_friendly: spec.pet_friendly,
      condition: spec.condition,
      rent_per_week: spec.rent_per_week,
      bond: spec.bond,
      suburb: suburb.name,
      postcode: suburb.postcode,
      lat: suburb.lat,
      lng: suburb.lng,
      address: spec.address,
      description: spec.description,
      photos,
      available_date: spec.available_date,
      status: spec.status,
      featured: spec.featured || 0,
      premium: spec.premium || 0,
      pinned: 0,
      views: spec.views || 0,
      created_at: createdAt,
      expires_at: spec.expires_at ?? createdAt + LISTING_TTL_MS,
      rented_at: spec.rented_at ?? null,
      rented_until: spec.rented_until ?? null,
      deposit_taken_at: spec.deposit_taken_at ?? null,
      deposit_until: spec.deposit_until ?? null,
      source: "native",
      source_author: null,
      source_url: null,
      fb_post_id: null,
      music_track_id: spec.music ? musicFor(index) : null,
    });
  });
  return specs.length;
}

// ── Other demo data ──────────────────────────────────────────────────────────

function seedTenantPosts(db) {
  const post = (p) => {
    const s = findSuburb(p.suburb);
    db.prepare(
      `INSERT INTO tenant_posts (id, tenant_id, property_type, beds, parking, pet_friendly, suburb, postcode, lat, lng, max_rent_per_week, bio, status, created_at, expires_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(id) DO UPDATE SET
         tenant_id = excluded.tenant_id, property_type = excluded.property_type,
         beds = excluded.beds, parking = excluded.parking, pet_friendly = excluded.pet_friendly,
         suburb = excluded.suburb, postcode = excluded.postcode, lat = excluded.lat, lng = excluded.lng,
         max_rent_per_week = excluded.max_rent_per_week, bio = excluded.bio,
         status = excluded.status, created_at = excluded.created_at, expires_at = excluded.expires_at`
    ).run(p.id, p.tenant_id, p.property_type, p.beds, p.parking, p.pet_friendly, s.name, s.postcode, s.lat, s.lng, p.max_rent_per_week, p.bio, p.status, p.created_at, p.created_at + 14 * DAY);
  };
  const t = now();
  post({ id: "tp1", tenant_id: "u-mia", property_type: "unit", beds: "B2", parking: "carspot", pet_friendly: "no", suburb: "Chatswood", max_rent_per_week: 75000, bio: "Clean, working professional couple looking for a quiet 2-bed unit near transit. Non-smokers, no pets.", status: "active", created_at: t - 2 * DAY });
  post({ id: "tp2", tenant_id: "u-liam", property_type: "house", beds: "B3", parking: "garage", pet_friendly: "yes", suburb: "Parramatta", max_rent_per_week: 95000, bio: "Young family with a friendly dog seeking a 3-bed house with a yard, near schools and parks.", status: "active", created_at: t - 3 * DAY });
  post({ id: "tp3", tenant_id: "u-olivia", property_type: "studio", beds: "B1", parking: "none", pet_friendly: "no", suburb: "Manly", max_rent_per_week: 55000, bio: "Solo professional, work near the ferry. Need a tidy studio, non-smoker, move-in flexible.", status: "active", created_at: t - 1 * DAY });
  post({ id: "tp4", tenant_id: "u-mia", property_type: "unit", beds: "B2", parking: "on-street", pet_friendly: "yes", suburb: "Newtown", max_rent_per_week: 80000, bio: "Couple with a small indoor cat looking for a character 2-bed unit with natural light.", status: "active", created_at: t - 5 * DAY });
  post({ id: "tp5", tenant_id: "u-liam", property_type: "unit", beds: "B4+", parking: "garage", pet_friendly: "no", suburb: "Ryde", max_rent_per_week: 110000, bio: "Share group of 3 professionals seeking a large 4-bed unit with two bathrooms and parking.", status: "active", created_at: t - 4 * DAY });
}

function seedSavedSearches(db) {
  const t = now();
  const insert = db.prepare(
    `INSERT INTO saved_searches (id, user_id, filters, created_at)
     SELECT ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM saved_searches WHERE user_id = ?)`
  );
  insert.run(uid(), "u-mia", JSON.stringify({ propertyType: "unit", beds: "B2", maxRentPerWeek: 78000, parking: "carspot", petFriendly: "no", suburb: "Bondi Beach" }), t - 1 * DAY, "u-mia");
  insert.run(uid(), "u-olivia", JSON.stringify({ propertyType: "studio", maxRentPerWeek: 60000, suburb: "Manly" }), t - 2 * DAY, "u-olivia");
}

function seedDemoActivity(db) {
  const t = now();
  db.prepare(
    `INSERT OR IGNORE INTO conversations (id, listing_id, tenant_post_id, landlord_id, tenant_id, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?)`
  ).run("c1", "l1", null, "u-peter", "u-mia", t - 2 * DAY, t - 6 * 3600_000);
  // Idempotent demo activity: "insert only if this demo relationship has no
  // row yet" keeps re-runs from duplicating rows created by older seed
  // versions (which used random ids) without deleting real user activity.
  const msg = db.prepare(`INSERT OR IGNORE INTO messages (id, conversation_id, sender_id, body, created_at) VALUES (?,?,?,?,?)`);
  msg.run("msg1", "c1", "u-mia", "Hi Peter, is the Bondi unit still available? I'd love to inspect it this Saturday.", t - 2 * DAY + 3600_000);
  msg.run("msg2", "c1", "u-peter", "Hi Mia! Yes it is. I have 10:00am and 10:15am slots on Saturday. Book the one that suits you.", t - 2 * DAY + 2 * 3600_000);

  const inspection = db.prepare(
    `INSERT INTO inspections (id, listing_id, tenant_id, landlord_id, slot_start, slot_end, status, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM inspections WHERE listing_id = ? AND tenant_id = ?)`
  );
  inspection.run("insp1", "l1", "u-mia", "u-peter", t + 3 * DAY, t + 3 * DAY + 15 * 60_000, "booked", t - 1 * DAY, "l1", "u-mia");
  inspection.run("insp2", "l2", "u-liam", "u-sarah", t + 2 * DAY, t + 2 * DAY + 15 * 60_000, "booked", t - 6 * 3600_000, "l2", "u-liam");

  db.prepare(
    `INSERT INTO kyc_requests (id, user_id, document_ref, status, submitted_at)
     SELECT ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM kyc_requests WHERE user_id = 'u-david' AND status = 'pending')`
  ).run("kyc1", "u-david", "kyc://doc/placeholder", "pending", t - 1 * DAY);

  db.prepare(
    `INSERT INTO reports (id, reporter_id, listing_id, reason, detail, status, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM reports WHERE reporter_id = 'u-mia' AND listing_id = 'l4' AND reason = 'suspicious_pricing')`
  ).run("report1", "u-mia", "l4", "suspicious_pricing", "Advertised rent seems far below market for Manly. Possible bait pricing.", "open", t - 1 * DAY);

  const notif = db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, body, data, read, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ?, ?
     WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE user_id = ? AND title = ?)`
  );
  notif.run("notif1", "u-mia", "match", "New match found", "Modern 2-Bed Unit in Bondi Beach, $780/wk", JSON.stringify({ listingId: "l1" }), 0, t - 1 * DAY, "u-mia", "New match found");
  notif.run("notif2", "u-peter", "inspection", "New inspection booked", "Mia booked a Saturday 10:00am inspection for your Bondi unit.", JSON.stringify({ listingId: "l1" }), 0, t - 1 * DAY, "u-peter", "New inspection booked");
}

// ── Facebook sync demo state ────────────────────────────────────────────────

/**
 * Build the deterministic sync demo: run the fixtures adapter, publish the 6
 * newest posts and leave the remaining ones pending for admin review. Re-run
 * safe: previously synced listings are rebuilt from the current fixtures.
 */
async function seedFacebookDemo(db) {
  const fixturesAvailable = fs.existsSync(FIXTURES_PATH);
  const captureAvailable = fs.existsSync(CAPTURE_PATH);
  if (!fixturesAvailable && !captureAvailable) {
    console.warn("! Facebook sync skipped: data/fixtures/fb-posts.json (or data/fb-capture.json) is missing.");
    return { adapter: null, published: 0, pending: 0 };
  }

  const info = adapterInfo();
  const adapter = info.adapter === "graph" ? "graph" : fixturesAvailable ? "fixtures" : "capture";

  if (adapter !== "graph") {
    // Rebuild the synced demo state from the current fixtures (approved posts
    // and their listings are demo data, so resetting keeps the seed repeatable).
    const oldListings = db.prepare("SELECT id FROM listings WHERE source = 'facebook'").all();
    for (const { id } of oldListings) {
      db.prepare("DELETE FROM shares WHERE listing_id = ?").run(id);
      db.prepare("DELETE FROM favourites WHERE listing_id = ?").run(id);
      db.prepare("DELETE FROM inspections WHERE listing_id = ?").run(id);
    }
    db.prepare("DELETE FROM listings WHERE source = 'facebook'").run();
    db.prepare("UPDATE fb_posts SET status = 'pending', listing_id = NULL").run();
  }

  const { run } = await runFacebookSync({ adapter });
  if (!run || run.status !== "success") {
    console.warn(`! Facebook sync failed (${adapter}): ${run?.error || "unknown error"}`);
    return { adapter, published: 0, pending: 0, error: run?.error || "unknown error" };
  }
  if (adapter === "graph") {
    console.log(`  Facebook sync (graph): imported ${run.imported}, updated ${run.updated}, skipped ${run.skipped}. awaiting admin approval.`);
    return { adapter, published: 0, pending: db.prepare("SELECT COUNT(*) c FROM fb_posts WHERE status='pending'").get().c };
  }

  const posts = db
    .prepare("SELECT * FROM fb_posts WHERE status = 'pending' ORDER BY posted_at DESC, fb_post_id ASC")
    .all();
  // Announcements/policy posts are never auto-published (approve refuses them
  // too); they stay pending so an admin can see and reject them.
  const eligible = posts.filter((post) => {
    try {
      const parsed = JSON.parse(post.parsed || "{}");
      // Auto-publish only complete rental posts. Announcements and posts with
      // no parseable rent stay pending for an admin to review/approve manually.
      return parsed.notAListing !== true && Number(parsed.rentPerWeek) > 0;
    } catch {
      return false;
    }
  });
  const toPublish = eligible.slice(0, 6);
  for (const post of toPublish) approveFbPostRow(db, post);
  return { adapter, published: toPublish.length, pending: posts.length - toPublish.length };
}

// ── Entry point ──────────────────────────────────────────────────────────────

export async function seed() {
  const db = getDb();
  const startedAt = now();
  writeLegacyPhotos();
  seedUsers(db);
  const musicTracks = seedMusic(db);
  const nativeCount = seedNativeListings(db, musicTracks.map((t) => t.id));
  seedTenantPosts(db);
  seedSavedSearches(db);
  seedDemoActivity(db);
  const fb = await seedFacebookDemo(db);

  // Seed data should reflect the production agent plan: agent-owned demo
  // listings are paid 4-week listings, not free listings.
  db.prepare(`UPDATE listings
              SET lister_type = 'agent', listing_plan = 'agent-4-week',
                  listing_fee_cents = 800, listing_paid_at = created_at
              WHERE landlord_id IN (SELECT id FROM users WHERE role = 'agent')`).run();

  const listingCount = db.prepare("SELECT COUNT(*) c FROM listings").get().c;
  const agentListing = db
    .prepare("SELECT COUNT(*) c FROM listings l JOIN users u ON u.id = l.landlord_id WHERE u.role = 'agent'")
    .get().c;
  console.log(`Seed complete in ${now() - startedAt}ms.`);
  console.log(`  Users:    ${db.prepare("SELECT COUNT(*) c FROM users").get().c} (8 demo accounts)`);
  console.log(`  Listings: ${listingCount} total. ${nativeCount} native, ${fb.published} synced published, ${fb.pending} sync drafts pending`);
  console.log(`  Agent listings: ${agentListing} (agent@ltd.demo)`);
  console.log(`  Music:    ${musicTracks.length} track(s)${musicTracks.length ? `. ${musicTracks.map((t) => t.title).join(", ")}` : ""}`);
  if (!musicTracks.length) {
    console.warn("! No music tracks seeded: add mp3 files under public/music/ (and optionally data/fixtures/music.json).");
  }
  console.log("Demo logins (set DEMO_PASSWORD / ADMIN_PASSWORD env to override):");
  console.log(`  Admin    admin@ltd.demo / ${ADMIN_PASSWORD}`);
  console.log(`  Landlord peter@ltd.demo / ${DEMO_PASSWORD}`);
  console.log(`  Tenant   mia@ltd.demo   / ${DEMO_PASSWORD}`);
  console.log(`  Agent    agent@ltd.demo / ${DEMO_PASSWORD}`);
}

if (process.argv[1] && process.argv[1].endsWith("seed.js")) {
  await seed();
}
