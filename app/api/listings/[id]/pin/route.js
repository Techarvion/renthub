import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok, publicListing } from "@/lib/http.js";
import { adapters } from "@/lib/adapters.js";

export const dynamic = "force-dynamic";

const PIN_CENTS = 499; // $4.99 Top-of-feed pin (7 days)

// Two-step purchase: create a payment intent, confirm it, and only then grant
// the pin. A declined or unconfirmed payment never pins the listing.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);

  const description = `Feed pin (7 days): ${row.title}`;
  const payment = db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  );

  const create = await adapters.payments.createCharge({
    userId: user.id,
    amountCents: PIN_CENTS,
    description,
    metadata: { listingId: id, kind: "pin" },
  });
  const ledgerId = uid();
  payment.run(ledgerId, user.id, id, "pin", PIN_CENTS, "aud", create.provider, create.intentId, create.status, now(), now());

  let charge;
  try {
    charge = await adapters.payments.confirmCharge({
      intentId: create.intentId,
      paymentMethod: process.env.PAYMENT_TEST_METHOD || "pm_card_visa",
    });
  } catch (e) {
    const failedStatus = e.status === 402 ? "failed" : "error";
    db.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?").run(failedStatus, now(), ledgerId);
    audit(user.id, "listing.pin", "listing", id, { provider: create.provider, amountCents: PIN_CENTS, intent: create.intentId, status: failedStatus });
    return fail(e.code === "card_declined" ? "Your card was declined. The listing was not pinned and no charge was made." : "Payment could not be completed. The listing was not pinned.", 402, { code: "PAYMENT_FAILED" });
  }

  db.prepare("UPDATE payments SET status = ?, updated_at = ?, intent_id = ? WHERE id = ?").run(charge.status, now(), charge.intent, ledgerId);
  db.prepare("UPDATE listings SET pinned=1 WHERE id=?").run(id);
  audit(user.id, "listing.pin", "listing", id, { provider: charge.provider, amountCents: PIN_CENTS, intent: charge.intent });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), charge, paymentId: ledgerId });
}
