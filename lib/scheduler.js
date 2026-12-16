import { getDb, now } from "./db.js";

// Product rule from the client: a listing runs for one week; once marked
// leased or rented it stays visible for one more day, then drops away.
export const LISTING_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const LEASED_BUFFER_MS = 24 * 60 * 60 * 1000;

export function sweepListings() {
  const db = getDb();
  const t = now();
  const archivedExpired = db
    .prepare("UPDATE listings SET status='archived' WHERE status='active' AND expires_at < ?")
    .run(t).changes;
  const purgedLeased = db
    .prepare("UPDATE listings SET status='archived' WHERE status='leased' AND leased_until < ?")
    .run(t).changes;
  const purgedDeposits = db
    .prepare("UPDATE listings SET status='archived' WHERE status='active' AND deposit_until IS NOT NULL AND deposit_until < ?")
    .run(t).changes;
  const expiredTenantPosts = db
    .prepare("UPDATE tenant_posts SET status='closed' WHERE status='active' AND expires_at < ?")
    .run(t).changes;
  db.prepare("UPDATE listings SET featured = 0 WHERE featured = 1 AND featured_until IS NOT NULL AND featured_until < ?").run(t);
  return { archivedExpired, purgedLeased, purgedDeposits, expiredTenantPosts };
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
