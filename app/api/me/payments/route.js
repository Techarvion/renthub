import { getDb } from "@/lib/db.js";
import { requireUser, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

/** The signed-in seller's payment and listing-credit history. */
export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const payments = db.prepare(
    `SELECT id, listing_id, kind, amount_cents, currency, provider, status, created_at
     FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`
  ).all(user.id);
  const credits = db.prepare(
    `SELECT id, plan, amount_cents, currency, duration_days, status, created_at, paid_at, listing_id, expires_at
     FROM listing_credits WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`
  ).all(user.id);
  const listingIds = [...new Set(payments.map((p) => p.listing_id).filter(Boolean))];
  const titles = new Map();
  if (listingIds.length) {
    const rows = db.prepare(
      `SELECT id, title FROM listings WHERE id IN (${listingIds.map(() => "?").join(",")})`
    ).all(...listingIds);
    rows.forEach((r) => titles.set(r.id, r.title));
  }
  return ok({
    payments: payments.map((p) => ({
      id: p.id,
      kind: p.kind,
      amountCents: p.amount_cents,
      currency: p.currency,
      provider: p.provider,
      status: p.status,
      createdAt: p.created_at,
      listingId: p.listing_id,
      listingTitle: p.listing_id ? titles.get(p.listing_id) || null : null,
    })),
    credits: credits.map((c) => ({
      id: c.id,
      plan: c.plan,
      amountCents: c.amount_cents,
      currency: c.currency,
      durationDays: c.duration_days,
      status: c.status,
      createdAt: c.created_at,
      paidAt: c.paid_at,
      listingId: c.listing_id,
      expiresAt: c.expires_at,
    })),
  });
}
