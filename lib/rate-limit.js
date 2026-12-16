import { getDb, now } from "./db.js";

/**
 * Small persistent fixed-window limiter for a single-node SQLite deployment.
 * It survives process restarts (unlike a Map) and is enough for one app host.
 * For multi-instance production, replace this with Redis.
 */
export function rateLimit(key, { limit = 10, windowMs = 5 * 60_000 } = {}) {
  const db = getDb();
  const t = now();
  const row = db.prepare("SELECT count, reset_at FROM rate_limits WHERE key = ?").get(key);
  if (!row || row.reset_at <= t) {
    db.prepare(
      "INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at"
    ).run(key, t + windowMs);
    return { limited: false, remaining: limit - 1, retryAfterMs: 0 };
  }
  if (row.count >= limit) {
    return { limited: true, remaining: 0, retryAfterMs: Math.max(0, row.reset_at - t) };
  }
  db.prepare("UPDATE rate_limits SET count = count + 1 WHERE key = ?").run(key);
  return { limited: false, remaining: limit - row.count - 1, retryAfterMs: 0 };
}

export function clearRateLimit(key) {
  getDb().prepare("DELETE FROM rate_limits WHERE key = ?").run(key);
}

export function sweepRateLimits() {
  getDb().prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now());
}
