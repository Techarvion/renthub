import { getDb } from "@/lib/db.js";
import { requireUser, ok } from "@/lib/http.js";
import { isReceiptableStatus, receiptUrlForPayment } from "@/lib/receipt.js";

export const dynamic = "force-dynamic";

/**
 * The signed-in user's payment and listing-credit history, including a
 * short-lived signed receipt URL for every paid transaction.
 */
export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const payments = db.prepare(
    `SELECT id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at
     FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 100`
  ).all(user.id);
  const credits = db.prepare(
    `SELECT id, plan, amount_cents, currency, duration_days, status, provider, payment_id, created_at, paid_at, listing_id, expires_at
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
  // A credit's linked payment may fall outside the payments page window, so
  // load the linked rows directly (still scoped to this user).
  const creditPaymentIds = [...new Set(credits.map((c) => c.payment_id).filter(Boolean))];
  const linkedPayments = new Map();
  if (creditPaymentIds.length) {
    const rows = db.prepare(
      `SELECT id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at
       FROM payments WHERE user_id = ? AND id IN (${creditPaymentIds.map(() => "?").join(",")})`
    ).all(user.id, ...creditPaymentIds);
    rows.forEach((p) => linkedPayments.set(p.id, p));
  }
  // Reuse one signed URL per payment within this response.
  const receiptUrls = new Map();
  const receiptUrlFor = (payment) => {
    if (!payment || !isReceiptableStatus(payment.status)) return null;
    if (!receiptUrls.has(payment.id)) receiptUrls.set(payment.id, receiptUrlForPayment(payment));
    return receiptUrls.get(payment.id);
  };
  return ok({
    payments: payments.map((p) => ({
      id: p.id,
      kind: p.kind,
      amountCents: p.amount_cents,
      currency: p.currency,
      provider: p.provider,
      status: p.status,
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      paidAt: isReceiptableStatus(p.status) ? p.updated_at || p.created_at : null,
      listingId: p.listing_id,
      listingTitle: p.listing_id ? titles.get(p.listing_id) || null : null,
      receiptUrl: receiptUrlFor(p),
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
      paymentId: c.payment_id || null,
      receiptUrl: receiptUrlFor(c.payment_id ? linkedPayments.get(c.payment_id) : null),
    })),
  });
}
