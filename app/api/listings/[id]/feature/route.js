import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { adapters } from "@/lib/adapters.js";

export const dynamic = "force-dynamic";

// One-week featured badge, $8 AUD. Same two-step payment rule as every other
// paid placement: the badge is granted only after a confirmed charge.
const FEATURE_CENTS = 800;
const FEATURE_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  const description = `Featured badge, 7 days: ${row.title}`;
  const payment = db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  );
  const create = await adapters.payments.createCharge({
    userId: user.id,
    amountCents: FEATURE_CENTS,
    description,
    metadata: { listingId: id, kind: "featured_badge" },
  });
  const ledgerId = uid();
  payment.run(ledgerId, user.id, id, "featured_badge", FEATURE_CENTS, "aud", create.provider, create.intentId, create.status, now(), now());

  let charge;
  try {
    charge = await adapters.payments.confirmCharge({
      intentId: create.intentId,
      paymentMethod: process.env.PAYMENT_TEST_METHOD || "pm_card_visa",
    });
  } catch (e) {
    const failedStatus = e.status === 402 ? "failed" : "error";
    db.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?").run(failedStatus, now(), ledgerId);
    audit(user.id, "listing.feature", "listing", id, { provider: create.provider, amountCents: FEATURE_CENTS, intent: create.intentId, status: failedStatus });
    return fail(e.code === "card_declined" ? "Your card was declined. The listing was not featured and no charge was made." : "Payment could not be completed. The listing was not featured.", 402, { code: "PAYMENT_FAILED" });
  }

  const t = now();
  db.prepare("UPDATE payments SET status = ?, updated_at = ?, intent_id = ? WHERE id = ?").run(charge.status, t, charge.intent, ledgerId);
  db.prepare("UPDATE listings SET featured = 1, featured_until = ? WHERE id = ?").run(t + FEATURE_MS, id);
  audit(user.id, "listing.feature", "listing", id, { provider: charge.provider, amountCents: FEATURE_CENTS, intent: charge.intent, until: t + FEATURE_MS });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), charge, paymentId: ledgerId, featuredUntil: t + FEATURE_MS });
}
