// Lightweight, explainable agent-detection heuristic. It never blocks a
// listing by itself: a suspected undeclared agent goes to the admin review
// queue so a human can make the call.
const BRANDS = [
  "lj hooker", "ray white", "mcgrath", "belle property", "century 21",
  "barry plant", "harcourts", "re/max", "remax", "prd nationwide",
  "elders real estate", "first national", "coronis", "the agency",
  "professionals real estate", "starr partners", "di jones", "belle",
];

const PHRASES = [
  /\blicensed\s+(?:real\s+estate\s+)?agent\b/i,
  /\breal\s+estate\s+agent\b/i,
  /\bproperty\s+manager\b/i,
  /\brent\s+roll\b/i,
  /\bour\s+agency\b/i,
  /\bagency\s+managed\b/i,
  /\binspections?\s+by\s+appointment\b/i,
  /\btenant\s+selection\s+criteria\b/i,
  /\bapply\s+(?:online|via)\b/i,
  /\bABN\s*:?\s*\d{2}/i,
];

function normalize(s) {
  return String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
}

export function detectAgentSignals({ title = "", description = "", company = "" } = {}) {
  const text = normalize(`${title} ${description}`);
  const haystack = `${text} ${normalize(company)}`;
  const brand = BRANDS.find((b) => haystack.includes(b));
  const phrase = PHRASES.map((re) => text.match(re)?.[0]).find(Boolean);
  const matches = [brand, phrase].filter(Boolean);
  if (!matches.length) return { flagged: false, reason: null, matches: [] };
  return {
    flagged: true,
    reason: brand ? `Brand/company signal: ${brand}` : `Wording signal: ${phrase}`,
    matches,
  };
}
