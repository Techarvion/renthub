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

const MARKETPLACE_PHOTO_LIMIT = 6;
const RELATIVE_PHOTO_RE = /^\/(photos|photos-real|photos-fb|uploads)\/[A-Za-z0-9._-]+$/;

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

function listingPhotos(row) {
  if (Array.isArray(row.photos)) return row.photos;
  try {
    const parsed = JSON.parse(row.photos || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// Absolute URL for a listing photo; returns null for empty or invalid entries.
export function absolutePhotoUrl(baseUrl, path) {
  const raw = typeof path === "string" ? path.trim() : "";
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (!RELATIVE_PHOTO_RE.test(raw)) return null;
  const base = String(baseUrl || "").trim().replace(/\/+$/, "");
  return base ? `${base}${raw}` : null;
}

export function listingPhotoUrls(row, baseUrl) {
  const seen = new Set();
  const photos = [];
  for (const path of listingPhotos(row)) {
    const url = absolutePhotoUrl(baseUrl, path);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    photos.push(url);
    if (photos.length >= MARKETPLACE_PHOTO_LIMIT) break;
  }
  return photos;
}

export function listingHeadline(row) {
  const beds = Number(row.beds || 0);
  return beds > 0
    ? `${beds} bed ${row.property_type} in ${row.suburb}`
    : `Studio in ${row.suburb}`;
}

export function listingPriceText(row) {
  return `$${Math.round(Number(row.rent_per_week || 0) / 100)}/wk`;
}

export function listingCaption(row) {
  const summary = firstLine(row.description, 140);
  return `${listingHeadline(row)} at ${listingPriceText(row)}\n${summary}\n\nRent direct on Rent Hub.`;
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

// Only a real page URL when FB_PAGE_ID is set; never the facebook.com home feed.
export function fbPageUrl() {
  const id = fbPageId();
  return id ? `https://www.facebook.com/${encodeURIComponent(id)}` : null;
}

export function pageComposerUrl() {
  return fbPageUrl();
}

export function buildSharePayload(row, baseUrl) {
  const url = listingShareUrl(row, baseUrl);
  const caption = listingCaption(row);
  const encodedUrl = encodeURIComponent(url);
  const title = listingHeadline(row);
  const priceText = listingPriceText(row);
  const pageUrl = fbPageUrl();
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
      composerUrl: pageUrl,
      pageUrl,
      configured: fbPageConfigured(),
    },
    {
      id: "marketplace",
      label: "Facebook Marketplace",
      kind: "composer",
      composerUrl: "https://www.facebook.com/marketplace/create/rental",
      title,
      priceText,
      description: `${caption}\n\n${url}`,
      url,
      photos: listingPhotoUrls(row, baseUrl),
      hint: "Copies a ready-to-paste pack, then opens the Marketplace form",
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
  return { url, caption, pageUrl, channels };
}
