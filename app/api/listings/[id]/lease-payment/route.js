import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok, readJson, publicListing } from "@/lib/http.js";
import { adapters } from "@/lib/adapters.js";
import { RENTED_GRACE_MS } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

// Pay-then-rent: the tenant pays the lease holding fee (two-step charge) and only
// then is the property marked as Rented (24h grace, then Expired). A declined or unconfirmed payment never
// grants the lease.
const LEASE_FEE_CENTS = Number(process.env.LEASE_FEE_CENTS || 6000); // $60 holding fee

export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  if (user.role === "agent" && !user.agent_subscribed) {
    return fail("Real estate agents must subscribe before leasing", 403, { code: "AGENT_PAYWALL" });
  }

  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.status !== "active") return fail("Listing is not available for lease", 409);
  if (row.landlord_id === user.id) return fail("You cannot lease your own listing", 403);

  const description = `Lease holding fee: ${row.title}`;
  const create = await adapters.payments.createCharge({
    userId: user.id,
    amountCents: LEASE_FEE_CENTS,
    description,
    metadata: { listingId: id, kind: "lease" },
  });
  const ledgerId = uid();
  db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  ).run(ledgerId, user.id, id, "lease", LEASE_FEE_CENTS, "aud", create.provider, create.intentId, create.status, now(), now());

  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const paymentMethod = body?.paymentMethod || process.env.PAYMENT_TEST_METHOD || "pm_card_visa";

  let charge;
  try {
    charge = await adapters.payments.confirmCharge({
      intentId: create.intentId,
      paymentMethod,
    });
  } catch (e) {
    const failedStatus = e.status === 402 ? "failed" : "error";
    db.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?").run(failedStatus, now(), ledgerId);
    audit(user.id, "listing.lease-payment", "listing", id, { provider: create.provider, amountCents: LEASE_FEE_CENTS, intent: create.intentId, status: failedStatus, reason: e.code || "unknown" });
    return fail(
      e.code === "card_declined"
        ? "Your card was declined. The property was not marked as rented and no charge was made."
        : "Payment could not be completed. The property was not marked as rented.",
      402,
      { code: "PAYMENT_FAILED" }
    );
  }

  const t = now();
  db.prepare("UPDATE payments SET status = ?, updated_at = ?, intent_id = ? WHERE id = ?").run(charge.status, now(), charge.intent, ledgerId);
  db.prepare("UPDATE listings SET status='rented', rented_at=?, rented_until=? WHERE id=?").run(t, t + RENTED_GRACE_MS, id);
  audit(user.id, "listing.lease-payment", "listing", id, { provider: charge.provider, amountCents: LEASE_FEE_CENTS, intent: charge.intent, tenantId: user.id });
  const updated = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return ok({ listing: publicListing(updated, user), charge, paymentId: ledgerId, leaseFeeCents: LEASE_FEE_CENTS });
}
