import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { adapters } from "@/lib/adapters.js";

export const dynamic = "force-dynamic";

const BOOST_CENTS = 1999; // $19.99 Premium Boost + SMS blast

// Two-step purchase: create a payment intent, confirm it, and only then grant
// the premium flag. A declined or unconfirmed payment never boosts the listing.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  const description = `Premium Boost: ${row.title}`;
  const payment = db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  );

  const create = await adapters.payments.createCharge({
    userId: user.id,
    amountCents: BOOST_CENTS,
    description,
    metadata: { listingId: id, kind: "boost" },
  });
  const ledgerId = uid();
  payment.run(ledgerId, user.id, id, "boost", BOOST_CENTS, "aud", create.provider, create.intentId, create.status, now(), now());

  let charge;
  try {
    charge = await adapters.payments.confirmCharge({
      intentId: create.intentId,
      paymentMethod: process.env.PAYMENT_TEST_METHOD || "pm_card_visa",
    });
  } catch (e) {
    const failedStatus = e.status === 402 ? "failed" : "error";
    db.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?").run(failedStatus, now(), ledgerId);
    audit(user.id, "listing.boost", "listing", id, { provider: create.provider, amountCents: BOOST_CENTS, intent: create.intentId, status: failedStatus });
    return fail(e.code === "card_declined" ? "Your card was declined. The listing was not boosted and no charge was made." : "Payment could not be completed. The listing was not boosted.", 402, { code: "PAYMENT_FAILED" });
  }

  db.prepare("UPDATE payments SET status = ?, updated_at = ?, intent_id = ? WHERE id = ?").run(charge.status, now(), charge.intent, ledgerId);
  db.prepare("UPDATE listings SET premium=1, featured=1, pinned=0 WHERE id=?").run(id);
  audit(user.id, "listing.boost", "listing", id, { provider: charge.provider, amountCents: BOOST_CENTS, intent: charge.intent });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), charge, paymentId: ledgerId });
}
