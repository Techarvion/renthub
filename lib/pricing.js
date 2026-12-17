// Central commercial configuration for listing plans.
//
// The client's current direction (26 Nov 2026): landlords list free; agents
// pay $8 for a four-week listing. Keep these values server-side so the UI,
// checkout, expiry and receipts cannot drift apart.
// Every commercial value is read from the environment with the client-approved
// defaults ($8 / 4 weeks for agents, free 7 days for landlords) so the open PRD
// questions (price, durations, grace windows) can be tuned without code changes.
function envInt(name, fallback) {
  const n = parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

const AGENT_PRICE_CENTS = envInt("AGENT_LISTING_PRICE_CENTS", 800);
const AGENT_DURATION_DAYS = envInt("AGENT_LISTING_DAYS", 28);
const LANDLORD_DURATION_DAYS = envInt("LANDLORD_LISTING_DAYS", 7);
const agentPrice = `\$${(AGENT_PRICE_CENTS / 100).toFixed(AGENT_PRICE_CENTS % 100 === 0 ? 0 : 2)}`;

export const AGENT_LISTING_PLAN = Object.freeze({
  id: "agent-4-week",
  listerType: "agent",
  name: `Agent listing — ${AGENT_DURATION_DAYS} days`,
  amountCents: AGENT_PRICE_CENTS,
  currency: "aud",
  durationDays: AGENT_DURATION_DAYS,
  description:
    `Publish one rental as an agent for ${AGENT_DURATION_DAYS} days. Includes the Agent badge, direct enquiries and a receipt.`,
});

export const LANDLORD_LISTING_PLAN = Object.freeze({
  id: "landlord-free",
  listerType: "landlord",
  name: `Landlord listing — ${LANDLORD_DURATION_DAYS} days`,
  amountCents: 0,
  currency: "aud",
  durationDays: LANDLORD_DURATION_DAYS,
  description: `Free for private landlords. The listing runs for ${LANDLORD_DURATION_DAYS} days.`,
});

export const LISTING_PLANS = Object.freeze({
  [AGENT_LISTING_PLAN.id]: AGENT_LISTING_PLAN,
  [LANDLORD_LISTING_PLAN.id]: LANDLORD_LISTING_PLAN,
});

export function planForLister(listerType) {
  return listerType === "agent" ? AGENT_LISTING_PLAN : LANDLORD_LISTING_PLAN;
}

export function publicPlan(plan) {
  return {
    id: plan.id,
    listerType: plan.listerType,
    name: plan.name,
    amountCents: plan.amountCents,
    currency: plan.currency,
    durationDays: plan.durationDays,
    description: plan.description,
  };
}
