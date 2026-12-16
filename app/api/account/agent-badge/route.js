import { getDb, now, audit, uid } from "@/lib/db.js";
import { requireUser, fail, ok } from "@/lib/http.js";
import { adapters } from "@/lib/adapters.js";

export const dynamic = "force-dynamic";

// Agent badge, $8 AUD for one week. It marks the agent on every listing they
// publish while active; it is not a listing placement and does not touch any
// listing's featured status.
const BADGE_CENTS = 800;
const BADGE_MS = 7 * 24 * 60 * 60 * 1000;

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  if (user.role !== "agent" && user.role !== "admin") {
    return fail("The agent badge is available to agent accounts.", 403);
  }
  const db = getDb();
  const description = "Agent badge, 7 days";
  const payment = db.prepare(
    "INSERT INTO payments (id, user_id, listing_id, kind, amount_cents, currency, provider, intent_id, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)"
  );
  const create = await adapters.payments.createCharge({
    userId: user.id,
    amountCents: BADGE_CENTS,
    description,
    metadata: { kind: "agent_badge" },
  });
  const ledgerId = uid();
  payment.run(ledgerId, user.id, null, "agent_badge", BADGE_CENTS, "aud", create.provider, create.intentId, create.status, now(), now());

  let charge;
  try {
    charge = await adapters.payments.confirmCharge({
      intentId: create.intentId,
      paymentMethod: process.env.PAYMENT_TEST_METHOD || "pm_card_visa",
    });
  } catch (e) {
    const failedStatus = e.status === 402 ? "failed" : "error";
    db.prepare("UPDATE payments SET status = ?, updated_at = ? WHERE id = ?").run(failedStatus, now(), ledgerId);
    audit(user.id, "agent.badge", "user", user.id, { provider: create.provider, amountCents: BADGE_CENTS, intent: create.intentId, status: failedStatus });
    return fail(e.code === "card_declined" ? "Your card was declined. The agent badge was not added." : "Payment could not be completed. The agent badge was not added.", 402, { code: "PAYMENT_FAILED" });
  }

  const t = now();
  db.prepare("UPDATE payments SET status = ?, updated_at = ?, intent_id = ? WHERE id = ?").run(charge.status, t, charge.intent, ledgerId);
  db.prepare("UPDATE users SET agent_badge_until = ? WHERE id = ?").run(t + BADGE_MS, user.id);
  audit(user.id, "agent.badge", "user", user.id, { provider: charge.provider, amountCents: BADGE_CENTS, intent: charge.intent, until: t + BADGE_MS });
  return ok({ agentBadgeUntil: t + BADGE_MS, charge, paymentId: ledgerId });
}
