import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";
import { receiptUrlForPayment } from "@/lib/receipt.js";

export const dynamic = "force-dynamic";

// Admin: payments/transactions ledger (recent 100) with per-kind revenue totals.
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare(
    `SELECT p.*, u.email AS user_email, u.first_name AS user_first, u.last_name AS user_last,
            l.title AS listing_title
     FROM payments p
     LEFT JOIN users u ON u.id = p.user_id
     LEFT JOIN listings l ON l.id = p.listing_id
     ORDER BY p.created_at DESC LIMIT 100`
  ).all();
  const totals = db.prepare(
    `SELECT kind, COUNT(*) AS count, COALESCE(SUM(amount_cents),0) AS amount
     FROM payments WHERE status = 'succeeded' GROUP BY kind ORDER BY amount DESC`
  ).all();
  const revenueCents = totals.reduce((sum, t) => sum + t.amount, 0);
  const succeededCount = totals.reduce((sum, t) => sum + t.count, 0);
  return ok({
    payments: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      amountCents: r.amount_cents,
      currency: r.currency,
      status: r.status,
      provider: r.provider,
      intentId: r.intent_id,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      userId: r.user_id,
      userEmail: r.user_email || null,
      userName: `${r.user_first || ""} ${r.user_last || ""}`.trim() || null,
      listingId: r.listing_id || null,
      listingTitle: r.listing_title || null,
      // Signed link (7-day TTL) so the admin ledger can open the PDF directly
      // without attaching an Authorization header; null for unpaid rows.
      receiptUrl: receiptUrlForPayment({ id: r.id, status: r.status }),
    })),
    totals: totals.map((t) => ({ kind: t.kind, count: t.count, amountCents: t.amount })),
    revenueCents,
    succeededCount,
  });
}
