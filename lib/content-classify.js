// Explainable pre-moderation classifier (PRD 6.3 / 8.4 / FR-11).
//
// Lists the categories the PRD calls out — private landlord rental, real
// estate agent (handled by lib/agent-detect.js + admin review), service
// provider advertisement and irrelevant/non-rental content — and stops obvious
// non-rental posts before they reach the marketplace. Deliberately
// conservative: a post is only blocked when it carries a clear service or
// second-hand signal AND no rental signal at all, so genuine listings are
// never rejected by a stray keyword. Agency-classified listings are NOT
// blocked here: they still go to the admin review queue.
const RENTAL_SIGNAL =
  /\b(bedrooms?|beds?|units?|apartments?|studios?|granny|share ?house|townhouse|duplex|tenants?|leases?|rents?|rentals?|bonds?|landlords?|inspections?|deposits?|applications?|available now|available from)\b|per week|\/wk/i;

const SERVICE_SIGNAL =
  /\b(cleaning|lawn mowing|mowing|gardening|landscaping|painting|plumbing|plumber|electrical|electrician|handyman|carpentry|removalist|removals|skip bin|pest control|property maintenance|housekeeping|pressure washing|gutter cleaning|concreting|tiling|roofing|air conditioning service)\b/i;

const SERVICE_INTENT =
  /\b(services?|quotes?|call us|call now|contact us|book now|fully insured|licensed|professional|we offer|we clean|we paint|we mow|free quote|rates|packages?|specialis[ez]e)\b/i;

const IRRELEVANT_SIGNAL =
  /\b(for sale|second[- ]hand|pre[- ]owned|give ?away|free pickup|selling|clearance sale|garage sale|pickup only)\b/i;

const ITEM_SIGNAL =
  /\b(sofa|couch|dining table|coffee table|table|chairs?|fridge|refrigerator|washing machine|dryer|mattress|bed frame|television|tv|laptop|iphone|mobile phone|bicycle|car for sale|furniture|mower|tools?|clothing|appliances?)\b/i;

/**
 * @returns {{category: "rental"|"service_provider"|"irrelevant", blocked: boolean, reason: string|null, message: string|null}}
 */
export function classifyListingContent({ title = "", description = "" } = {}) {
  const text = `${title} ${description}`.replace(/\s+/g, " ").trim();
  const hasRentalSignal = RENTAL_SIGNAL.test(text);

  if (!hasRentalSignal && SERVICE_SIGNAL.test(text) && SERVICE_INTENT.test(text)) {
    return {
      category: "service_provider",
      blocked: true,
      reason: "Service-provider advertisement",
      message:
        "This looks like a service-provider advertisement. Rent Hub lists rental properties only — service providers can't advertise here yet.",
    };
  }
  if (!hasRentalSignal && (IRRELEVANT_SIGNAL.test(text) || ITEM_SIGNAL.test(text))) {
    return {
      category: "irrelevant",
      blocked: true,
      reason: "Non-rental item",
      message:
        "This doesn't look like a rental property. Rent Hub only lists homes and rooms for rent — not general items for sale.",
    };
  }
  return { category: "rental", blocked: false, reason: null, message: null };
}
