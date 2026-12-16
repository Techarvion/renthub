// Share-sheet payloads and the Facebook Page composer/graph configuration.
// Shared by the public share endpoint and the owner-only social-post endpoint.

export const SHARE_CHANNEL_IDS = [
  "facebook_feed",
  "facebook_page",
  "marketplace",
  "instagram",
  "whatsapp",
  "copy",
];

export function appBaseUrl(req) {
  const configured = String(process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (configured) return configured;
  return req.nextUrl.origin;
}

export function listingShareUrl(row, baseUrl) {
  return `${baseUrl}/listing/${row.id}`;
}

function firstLine(text, max = 140) {
  const clean = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

export function listingCaption(row) {
  const rent = Math.round(Number(row.rent_per_week || 0) / 100);
  const beds = Number(row.beds || 0);
  const head = beds > 0
    ? `${beds} bed ${row.property_type} in ${row.suburb} at $${rent}/wk`
    : `Studio in ${row.suburb} at $${rent}/wk`;
  const summary = firstLine(row.description, 140);
  return `${head}\n${summary}\n\nRent direct on Rent Hub.`;
}

export function fbPageId() {
  return String(process.env.FB_PAGE_ID || "").trim();
}

export function fbPageConfigured() {
  return Boolean(fbPageId() && String(process.env.FB_PAGE_TOKEN || "").trim());
}

export function instagramUserId() {
  return String(process.env.IG_USER_ID || process.env.INSTAGRAM_USER_ID || "").trim();
}

export function instagramToken() {
  return String(process.env.IG_ACCESS_TOKEN || process.env.INSTAGRAM_ACCESS_TOKEN || "").trim();
}

export function instagramConfigured() {
  return Boolean(instagramUserId() && instagramToken());
}

export function pageComposerUrl() {
  const id = fbPageId();
  return id ? `https://www.facebook.com/${encodeURIComponent(id)}` : "https://www.facebook.com/";
}

export function buildSharePayload(row, baseUrl) {
  const url = listingShareUrl(row, baseUrl);
  const caption = listingCaption(row);
  const encodedUrl = encodeURIComponent(url);
  const channels = [
    {
      id: "facebook_feed",
      label: "Facebook feed",
      kind: "link",
      url: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    },
    {
      id: "facebook_page",
      label: "Landlords & Tenants Direct page",
      kind: "server_or_composer",
      composerUrl: pageComposerUrl(),
      configured: fbPageConfigured(),
    },
    {
      id: "marketplace",
      label: "Facebook Marketplace",
      kind: "composer",
      composerUrl: "https://www.facebook.com/marketplace/create/rental",
    },
    {
      id: "instagram",
      label: "Instagram",
      kind: instagramConfigured() ? "server_or_composer" : "copy",
      configured: instagramConfigured(),
      composerUrl: "https://www.instagram.com/",
      hint: "Caption copied, paste into your Instagram post or story",
    },
    {
      id: "whatsapp",
      label: "WhatsApp",
      kind: "link",
      url: `https://wa.me/?text=${encodeURIComponent(`${caption}\n${url}`)}`,
    },
    { id: "copy", label: "Copy link", kind: "copy" },
  ];
  return { url, caption, channels };
}
