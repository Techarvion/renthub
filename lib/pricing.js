// Central commercial configuration for listing plans.
//
// The client's current direction (26 Nov 2026): landlords list free; agents
// pay $8 for a four-week listing. Keep these values server-side so the UI,
// checkout, expiry and receipts cannot drift apart.
export const AGENT_LISTING_PLAN = Object.freeze({
  id: "agent-4-week",
  listerType: "agent",
  name: "Agent listing — 4 weeks",
  amountCents: 800,
  currency: "aud",
  durationDays: 28,
  description:
    "Publish one rental as an agent for 28 days. Includes the Agent badge, direct enquiries and a receipt.",
});

export const LANDLORD_LISTING_PLAN = Object.freeze({
  id: "landlord-free",
  listerType: "landlord",
  name: "Landlord listing — 7 days",
  amountCents: 0,
  currency: "aud",
  durationDays: 7,
  description: "Free for private landlords. The listing runs for 7 days.",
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
