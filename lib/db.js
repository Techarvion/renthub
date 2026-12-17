import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import path from "node:path";
import fs from "node:fs";

const DB_PATH = path.join(process.cwd(), "data", "app.db");
const PHOTOS_DIR = path.join(process.cwd(), "public", "photos");

export const now = () => Date.now();
export const uid = () => randomUUID();

let _db = null;

export function getDb() {
  if (_db) return _db;
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  _db = new DatabaseSync(DB_PATH);
  _db.exec("PRAGMA journal_mode = WAL;");
  _db.exec("PRAGMA foreign_keys = ON;");
  _db.exec("PRAGMA busy_timeout = 5000;");
  _db.exec("PRAGMA synchronous = NORMAL;");
  initSchema(_db);
  return _db;
}

// Idempotent additive column migration, never drops or rewrites data.
export function ensureColumn(db, table, name, ddl) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!columns.some((c) => c.name === name)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${ddl}`);
  }
}


// SQLite cannot alter a CHECK constraint, so older listings tables are
// rebuilt once with the expanded property types and listing statuses
// (including the admin-approval workflow: pending_review / rejected).
// Columns are copied by name; no rows are lost and the operation is idempotent.
const LISTINGS_DDL = `
  CREATE TABLE listings (
    id TEXT PRIMARY KEY,
    landlord_id TEXT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    property_type TEXT NOT NULL CHECK (property_type IN ('studio','unit','house','granny-flat','room','sharehouse')),
    beds INTEGER NOT NULL,
    baths INTEGER NOT NULL,
    parking TEXT NOT NULL CHECK (parking IN ('garage','carspot','on-street','none')),
    pet_friendly INTEGER NOT NULL DEFAULT 0,
    condition TEXT NOT NULL CHECK (condition IN ('new','like-new','renovated','original')),
    rent_per_week INTEGER NOT NULL,
    bond INTEGER NOT NULL,
    suburb TEXT NOT NULL,
    postcode TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    address TEXT NOT NULL,
    description TEXT NOT NULL,
    photos TEXT NOT NULL DEFAULT '[]',
    available_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','active','deposit_taken','rented','expired','rejected','archived')),
    featured INTEGER NOT NULL DEFAULT 0,
    premium INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    rented_at INTEGER,
    rented_until INTEGER,
    featured_until INTEGER,
    source TEXT NOT NULL DEFAULT 'native',
    source_author TEXT,
    source_url TEXT,
    fb_post_id TEXT,
    music_track_id TEXT,
    lister_type TEXT NOT NULL DEFAULT 'landlord',
    listing_plan TEXT,
    listing_fee_cents INTEGER NOT NULL DEFAULT 0,
    listing_paid_at INTEGER,
    agent_review_status TEXT NOT NULL DEFAULT 'none',
    agent_review_reason TEXT,
    deposit_taken_at INTEGER,
    deposit_until INTEGER,
    amenities TEXT,
    contact_name TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    reviewed_by TEXT,
    reviewed_at INTEGER,
    rejection_reason TEXT,
    updated_geo_at INTEGER
  );`;

const LISTINGS_COLUMNS = [
  "id","landlord_id","title","property_type","beds","baths","parking","pet_friendly","condition",
  "rent_per_week","bond","suburb","postcode","lat","lng","address","description","photos",
  "available_date","status","featured","premium","pinned","views","created_at","expires_at",
  "rented_at","rented_until","featured_until","source","source_author","source_url","fb_post_id",
  "music_track_id","lister_type","listing_plan","listing_fee_cents","listing_paid_at",
  "agent_review_status","agent_review_reason","deposit_taken_at","deposit_until","amenities",
  "contact_name","contact_phone","contact_email","reviewed_by","reviewed_at","rejection_reason","updated_geo_at",
];

function migrateListings(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='listings'").get();
  if (!row) return;
  // PRD 4.3 statuses: Pending Review, Active, Deposit Taken, Rented, Expired,
  // Rejected. Rebuild once if the table predates deposit_taken/rented/expired.
  const upToDate =
    row.sql.includes("'rented'") &&
    row.sql.includes("'deposit_taken'") &&
    row.sql.includes("'expired'") &&
    !row.sql.includes("'leased'");
  if (upToDate) return;

  const existing = new Set(db.prepare("PRAGMA table_info(listings)").all().map((c) => c.name));
  const t = now();
  // Rewrite historical statuses to the PRD vocabulary and rename leased_* to
  // rented_*: a leased listing still inside its grace window becomes `rented`,
  // otherwise the ended listing becomes `expired`; a deposit-taken listing is
  // `deposit_taken` while visible; old auto-archived/ended rows become `expired`.
  const statusExpr = `CASE
      WHEN status = 'leased' THEN CASE WHEN leased_until IS NOT NULL AND leased_until > ${t} THEN 'rented' ELSE 'expired' END
      WHEN status = 'active' AND deposit_until IS NOT NULL THEN CASE WHEN deposit_until > ${t} THEN 'deposit_taken' ELSE 'expired' END
      WHEN status = 'active' AND expires_at IS NOT NULL AND expires_at < ${t} THEN 'expired'
      WHEN status = 'archived' AND (expires_at IS NULL OR expires_at < ${t}) THEN 'expired'
      ELSE status
    END`;
  const targetCols = [];
  const selectExprs = [];
  for (const c of LISTINGS_COLUMNS) {
    if (c === "status") {
      targetCols.push(c);
      selectExprs.push(`${statusExpr} AS status`);
    } else if (existing.has(c)) {
      targetCols.push(c);
      selectExprs.push(c);
    } else if (c === "rented_at" && existing.has("leased_at")) {
      targetCols.push(c);
      selectExprs.push("leased_at AS rented_at");
    } else if (c === "rented_until" && existing.has("leased_until")) {
      targetCols.push(c);
      selectExprs.push("leased_until AS rented_until");
    }
  }

  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    db.exec("BEGIN IMMEDIATE;");
    db.exec("DROP TABLE IF EXISTS listings_new;");
    db.exec(LISTINGS_DDL.replace("CREATE TABLE listings", "CREATE TABLE listings_new"));
    db.exec(`INSERT INTO listings_new (${targetCols.join(",")}) SELECT ${selectExprs.join(",")} FROM listings;`);
    db.exec("DROP TABLE listings;");
    db.exec("ALTER TABLE listings_new RENAME TO listings;");
    db.exec("COMMIT;");
  } catch (e) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw e;
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_listings_suburb ON listings(suburb);");
  db.exec("CREATE INDEX IF NOT EXISTS idx_listings_expires ON listings(expires_at);");
}

// Tenant requests gained optional PRD fields and a fulfilled/closed lifecycle.
// Rebuild once when the status CHECK predates 'fulfilled'.
const TENANT_POSTS_DDL = `
  CREATE TABLE tenant_posts (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES users(id),
    property_type TEXT NOT NULL,
    beds TEXT NOT NULL,
    parking TEXT NOT NULL,
    pet_friendly TEXT NOT NULL,
    suburb TEXT NOT NULL,
    postcode TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    max_rent_per_week INTEGER NOT NULL,
    bio TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','fulfilled','closed')),
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    baths INTEGER,
    min_rent_per_week INTEGER,
    move_in_date TEXT,
    occupants INTEGER,
    contact_preference TEXT,
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','hidden')),
    fulfilled_at INTEGER
  );`;

const TENANT_POST_COLUMNS = [
  "id","tenant_id","property_type","beds","parking","pet_friendly","suburb","postcode","lat","lng",
  "max_rent_per_week","bio","status","created_at","expires_at","baths","min_rent_per_week",
  "move_in_date","occupants","contact_preference","visibility","fulfilled_at",
];

function migrateTenantPosts(db) {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='tenant_posts'").get();
  if (!row || row.sql.includes("'fulfilled'")) return;
  const existing = new Set(db.prepare("PRAGMA table_info(tenant_posts)").all().map((c) => c.name));
  const cols = TENANT_POST_COLUMNS.filter((c) => existing.has(c));
  db.exec("PRAGMA foreign_keys = OFF;");
  try {
    db.exec("BEGIN IMMEDIATE;");
    db.exec("DROP TABLE IF EXISTS tenant_posts_new;");
    db.exec(TENANT_POSTS_DDL.replace("CREATE TABLE tenant_posts", "CREATE TABLE tenant_posts_new"));
    db.exec(`INSERT INTO tenant_posts_new (${cols.join(",")}) SELECT ${cols.join(",")} FROM tenant_posts;`);
    db.exec("DROP TABLE tenant_posts;");
    db.exec("ALTER TABLE tenant_posts_new RENAME TO tenant_posts;");
    db.exec("COMMIT;");
  } catch (e) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw e;
  } finally {
    db.exec("PRAGMA foreign_keys = ON;");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_posts_status ON tenant_posts(status);");
}

function initSchema(db) {
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('landlord','tenant','agent','admin')),
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    phone TEXT,
    company TEXT,
    kyc_status TEXT NOT NULL DEFAULT 'none' CHECK (kyc_status IN ('none','pending','approved','rejected')),
    agent_subscribed INTEGER NOT NULL DEFAULT 0,
    agent_plan TEXT,
    agent_badge_until INTEGER,
    suspended INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY,
    landlord_id TEXT NOT NULL REFERENCES users(id),
    title TEXT NOT NULL,
    property_type TEXT NOT NULL CHECK (property_type IN ('studio','unit','house','granny-flat','room','sharehouse')),
    beds INTEGER NOT NULL,
    baths INTEGER NOT NULL,
    parking TEXT NOT NULL CHECK (parking IN ('garage','carspot','on-street','none')),
    pet_friendly INTEGER NOT NULL DEFAULT 0,
    condition TEXT NOT NULL CHECK (condition IN ('new','like-new','renovated','original')),
    rent_per_week INTEGER NOT NULL,
    bond INTEGER NOT NULL,
    suburb TEXT NOT NULL,
    postcode TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    address TEXT NOT NULL,
    description TEXT NOT NULL,
    photos TEXT NOT NULL DEFAULT '[]',
    available_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','active','deposit_taken','rented','expired','rejected','archived')),
    featured INTEGER NOT NULL DEFAULT 0,
    premium INTEGER NOT NULL DEFAULT 0,
    pinned INTEGER NOT NULL DEFAULT 0,
    views INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    rented_at INTEGER,
    rented_until INTEGER,
    featured_until INTEGER,
    source TEXT NOT NULL DEFAULT 'native',
    source_author TEXT,
    source_url TEXT,
    fb_post_id TEXT,
    music_track_id TEXT,
    lister_type TEXT NOT NULL DEFAULT 'landlord',
    listing_plan TEXT,
    listing_fee_cents INTEGER NOT NULL DEFAULT 0,
    listing_paid_at INTEGER,
    agent_review_status TEXT NOT NULL DEFAULT 'none',
    agent_review_reason TEXT,
    deposit_taken_at INTEGER,
    deposit_until INTEGER,
    amenities TEXT,
    contact_name TEXT,
    contact_phone TEXT,
    contact_email TEXT,
    reviewed_by TEXT,
    reviewed_at INTEGER,
    rejection_reason TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_listings_status ON listings(status);
  CREATE INDEX IF NOT EXISTS idx_listings_suburb ON listings(suburb);
  CREATE INDEX IF NOT EXISTS idx_listings_expires ON listings(expires_at);

  CREATE TABLE IF NOT EXISTS tenant_posts (
    id TEXT PRIMARY KEY,
    tenant_id TEXT NOT NULL REFERENCES users(id),
    property_type TEXT NOT NULL,
    beds TEXT NOT NULL,
    parking TEXT NOT NULL,
    pet_friendly TEXT NOT NULL,
    suburb TEXT NOT NULL,
    postcode TEXT NOT NULL,
    lat REAL NOT NULL,
    lng REAL NOT NULL,
    max_rent_per_week INTEGER NOT NULL,
    bio TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','fulfilled','closed')),
    created_at INTEGER NOT NULL,
    expires_at INTEGER,
    baths INTEGER,
    min_rent_per_week INTEGER,
    move_in_date TEXT,
    occupants INTEGER,
    contact_preference TEXT,
    visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public','hidden')),
    fulfilled_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_posts_status ON tenant_posts(status);

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    listing_id TEXT,
    tenant_post_id TEXT,
    landlord_id TEXT NOT NULL,
    tenant_id TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL REFERENCES conversations(id),
    sender_id TEXT NOT NULL REFERENCES users(id),
    body TEXT NOT NULL,
    read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_messages_conv ON messages(conversation_id);

  CREATE TABLE IF NOT EXISTS inspections (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES listings(id),
    tenant_id TEXT NOT NULL REFERENCES users(id),
    landlord_id TEXT NOT NULL REFERENCES users(id),
    slot_start INTEGER NOT NULL,
    slot_end INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked','cancelled','completed')),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saved_searches (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    filters TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS favourites (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    listing_id TEXT NOT NULL REFERENCES listings(id),
    created_at INTEGER NOT NULL,
    UNIQUE(user_id, listing_id)
  );
  CREATE INDEX IF NOT EXISTS idx_fav_user ON favourites(user_id);

  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    data TEXT NOT NULL DEFAULT '{}',
    read INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);

  CREATE TABLE IF NOT EXISTS kyc_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    document_ref TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    submitted_at INTEGER NOT NULL,
    reviewed_at INTEGER,
    reviewed_by TEXT
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES users(id),
    listing_id TEXT,
    tenant_post_id TEXT,
    reason TEXT NOT NULL,
    detail TEXT,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','dismissed')),
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    listing_id TEXT,
    kind TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'aud',
    provider TEXT NOT NULL,
    intent_id TEXT,
    status TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
  CREATE INDEX IF NOT EXISTS idx_payments_intent ON payments(intent_id);

  -- Paid agent listing credits. A credit is created at checkout, becomes
  -- "paid" on a confirmed payment/webhook, and is consumed exactly once when
  -- an agent listing is published. Landlord listings do not use a credit.
  CREATE TABLE IF NOT EXISTS rate_limits (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    reset_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rate_limits_reset ON rate_limits(reset_at);

  CREATE TABLE IF NOT EXISTS password_resets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    used_at INTEGER,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id);
  CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash);

  CREATE TABLE IF NOT EXISTS listing_credits (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id),
    plan TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'aud',
    duration_days INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','consumed','expired','refunded')),
    provider TEXT,
    checkout_session_id TEXT,
    payment_id TEXT,
    listing_id TEXT REFERENCES listings(id),
    created_at INTEGER NOT NULL,
    paid_at INTEGER,
    consumed_at INTEGER,
    expires_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_credits_user ON listing_credits(user_id);
  CREATE INDEX IF NOT EXISTS idx_credits_status ON listing_credits(status);

  CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    actor_id TEXT,
    action TEXT NOT NULL,
    entity TEXT NOT NULL,
    entity_id TEXT,
    meta TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );

  -- ── v3: Facebook group sync, share logging, listing soundtracks ──────────
  CREATE TABLE IF NOT EXISTS music_tracks (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    mood TEXT NOT NULL,
    duration_sec INTEGER NOT NULL,
    url TEXT NOT NULL,
    credit TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS fb_posts (
    id TEXT PRIMARY KEY,
    fb_post_id TEXT NOT NULL UNIQUE,
    author TEXT,
    text TEXT NOT NULL,
    media TEXT NOT NULL DEFAULT '[]',
    posted_at INTEGER,
    permalink TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','published','rejected')),
    listing_id TEXT,
    parsed TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_fb_posts_status ON fb_posts(status);

  CREATE TABLE IF NOT EXISTS sync_runs (
    id TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    finished_at INTEGER,
    adapter TEXT NOT NULL,
    imported INTEGER NOT NULL DEFAULT 0,
    updated INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running','success','error')),
    error TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sync_runs_started ON sync_runs(started_at);

  CREATE TABLE IF NOT EXISTS advertisements (
    id TEXT PRIMARY KEY,
    user_id TEXT REFERENCES users(id),
    business_name TEXT NOT NULL,
    contact_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT,
    website TEXT,
    category TEXT NOT NULL CHECK (category IN ('trades','cleaning','lawn','builders','vendors','other')),
    headline TEXT NOT NULL,
    body TEXT NOT NULL,
    suburb TEXT,
    image_url TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','paused','rejected','expired')),
    amount_cents INTEGER NOT NULL DEFAULT 0,
    starts_at INTEGER,
    expires_at INTEGER,
    review_note TEXT,
    created_at INTEGER NOT NULL,
    reviewed_at INTEGER
  );
  CREATE INDEX IF NOT EXISTS idx_ads_status ON advertisements(status);
  CREATE INDEX IF NOT EXISTS idx_ads_expires ON advertisements(expires_at);

  CREATE TABLE IF NOT EXISTS shares (
    id TEXT PRIMARY KEY,
    listing_id TEXT NOT NULL REFERENCES listings(id),
    channel TEXT NOT NULL,
    user_id TEXT,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_shares_listing ON shares(listing_id);
  `);

  // Additive migrations for databases created before v3. Existing rows keep
  // their data; every helper is idempotent so this runs on every boot.
  ensureColumn(db, "listings", "source", "TEXT NOT NULL DEFAULT 'native'");
  ensureColumn(db, "listings", "source_author", "TEXT");
  ensureColumn(db, "listings", "source_url", "TEXT");
  ensureColumn(db, "listings", "fb_post_id", "TEXT");
  ensureColumn(db, "users", "session_version", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "users", "google_sub", "TEXT");
  ensureColumn(db, "users", "last_login_at", "INTEGER");
  ensureColumn(db, "users", "email_verified_at", "INTEGER");
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL");
  ensureColumn(db, "listings", "music_track_id", "TEXT");

  // Production listing attribution / paid agent plan. Existing rows remain
  // valid: agent-owned listings are backfilled to lister_type = agent once.
  ensureColumn(db, "listings", "lister_type", "TEXT NOT NULL DEFAULT 'landlord'");
  ensureColumn(db, "listings", "listing_plan", "TEXT");
  ensureColumn(db, "listings", "listing_fee_cents", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(db, "listings", "listing_paid_at", "INTEGER");
  ensureColumn(db, "listings", "agent_review_status", "TEXT NOT NULL DEFAULT 'none'");
  ensureColumn(db, "listings", "agent_review_reason", "TEXT");
  ensureColumn(db, "listings", "deposit_taken_at", "INTEGER");
  ensureColumn(db, "listings", "deposit_until", "INTEGER");
  ensureColumn(db, "listings", "amenities", "TEXT");
  ensureColumn(db, "listings", "contact_name", "TEXT");
  ensureColumn(db, "listings", "contact_phone", "TEXT");
  ensureColumn(db, "listings", "contact_email", "TEXT");
  ensureColumn(db, "listings", "reviewed_by", "TEXT");
  ensureColumn(db, "listings", "reviewed_at", "INTEGER");
  ensureColumn(db, "listings", "rejection_reason", "TEXT");
  ensureColumn(db, "listings", "updated_geo_at", "INTEGER");
  ensureColumn(db, "users", "agency_licence", "TEXT");
  ensureColumn(db, "users", "abn", "TEXT");
  db.prepare(`UPDATE listings SET lister_type = 'agent'
              WHERE landlord_id IN (SELECT id FROM users WHERE role = 'agent')
              AND lister_type = 'landlord'`).run();

  migrateListings(db);
  ensureColumn(db, "listings", "featured_until", "INTEGER");
  ensureColumn(db, "users", "agent_badge_until", "INTEGER");
  ensureColumn(db, "tenant_posts", "expires_at", "INTEGER");
  ensureColumn(db, "tenant_posts", "baths", "INTEGER");
  ensureColumn(db, "tenant_posts", "min_rent_per_week", "INTEGER");
  ensureColumn(db, "tenant_posts", "move_in_date", "TEXT");
  ensureColumn(db, "tenant_posts", "occupants", "INTEGER");
  ensureColumn(db, "tenant_posts", "contact_preference", "TEXT");
  ensureColumn(db, "tenant_posts", "visibility", "TEXT NOT NULL DEFAULT 'public'");
  ensureColumn(db, "tenant_posts", "fulfilled_at", "INTEGER");
  migrateTenantPosts(db);
  db.prepare("UPDATE tenant_posts SET expires_at = created_at + ? WHERE expires_at IS NULL").run(14 * 24 * 60 * 60 * 1000);

  db.exec(`
  CREATE INDEX IF NOT EXISTS idx_listings_source ON listings(source);
  CREATE UNIQUE INDEX IF NOT EXISTS idx_listings_fb_post
    ON listings(fb_post_id) WHERE fb_post_id IS NOT NULL;
  `);
}

export function audit(actorId, action, entity, entityId, meta = {}) {
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO audit_log (id, actor_id, action, entity, entity_id, meta, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(uid(), actorId || null, action, entity, entityId || null, JSON.stringify(meta), now());
  } catch (e) {
    console.error("audit failed", e);
  }
}

export function ensurePhotosDir() {
  fs.mkdirSync(PHOTOS_DIR, { recursive: true });
  return PHOTOS_DIR;
}
