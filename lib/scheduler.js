import { getDb, now } from "./db.js";

// Listing lifecycle timing (PRD 4.4). Landlord listings run for 7 days; agent
// listings for 28 days (see lib/pricing.js). A listing marked Deposit Taken or
// Rented stays visible for a configurable grace period, then becomes Expired
// and drops out of the marketplace.
function envHours(name, fallback) {
  const raw = Number(process.env[name]);
  return Number.isFinite(raw) && raw > 0 ? raw : fallback;
}
const HOUR_MS = 60 * 60 * 1000;

export const LANDLORD_LISTING_DAYS = (() => {
  const n = Number(process.env.LANDLORD_LISTING_DAYS);
  return Number.isFinite(n) && n > 0 ? n : 7;
})();
export const LISTING_TTL_MS = LANDLORD_LISTING_DAYS * 24 * HOUR_MS;
export const RENTED_GRACE_MS = envHours("RENTED_GRACE_HOURS", 24) * HOUR_MS;
export const DEPOSIT_GRACE_MS = envHours("DEPOSIT_TAKEN_GRACE_HOURS", 24) * HOUR_MS;

export function sweepListings() {
  const db = getDb();
  const t = now();
  const expiredActive = db
    .prepare("UPDATE listings SET status='expired' WHERE status='active' AND expires_at IS NOT NULL AND expires_at < ?")
    .run(t).changes;
  const expiredDeposit = db
    .prepare("UPDATE listings SET status='expired' WHERE status='deposit_taken' AND (deposit_until IS NULL OR deposit_until < ?)")
    .run(t).changes;
  const expiredRented = db
    .prepare("UPDATE listings SET status='expired' WHERE status='rented' AND (rented_until IS NULL OR rented_until < ?)")
    .run(t).changes;
  const expiredTenantPosts = db
    .prepare("UPDATE tenant_posts SET status='closed' WHERE status='active' AND expires_at IS NOT NULL AND expires_at < ?")
    .run(t).changes;
  db.prepare("UPDATE listings SET featured = 0 WHERE featured = 1 AND featured_until IS NOT NULL AND featured_until < ?").run(t);
  return { expiredActive, expiredDeposit, expiredRented, expiredTenantPosts };
}

let started = false;
export function startScheduler() {
  if (started || globalThis.__ltdSchedulerStarted) return;
  globalThis.__ltdSchedulerStarted = true;
  started = true;
  try {
    sweepListings();
  } catch (e) {
    console.error("scheduler sweep failed", e);
  }
  const timer = setInterval(() => {
    try {
      sweepListings();
    } catch (e) {
      console.error("scheduler sweep failed", e);
    }
  }, 60_000);
  if (typeof timer.unref === "function") timer.unref();
}

// Called defensively on read paths so lifecycle transitions are never stale.
export function ensureFresh() {
  try {
    sweepListings();
  } catch {
    /* ignore */
  }
}
