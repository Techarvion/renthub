import { getDb, now, uid } from "@/lib/db.js";

export const AD_CATEGORIES = {
  trades: "Trades & repairs",
  cleaning: "Cleaning",
  lawn: "Lawn & garden",
  builders: "Builders & renovators",
  vendors: "Vendors & suppliers",
  other: "Local services",
};

export function publicAd(row) {
  return {
    id: row.id,
    businessName: row.business_name,
    category: row.category,
    categoryLabel: AD_CATEGORIES[row.category] || "Local services",
    headline: row.headline,
    body: row.body,
    suburb: row.suburb || null,
    imageUrl: row.image_url || null,
    phone: row.phone || null,
    website: row.website || null,
    createdAt: row.created_at,
  };
}

export function activeAds(limit = 6) {
  const db = getDb();
  return db.prepare(
    `SELECT * FROM advertisements
     WHERE status = 'active'
       AND (starts_at IS NULL OR starts_at <= ?)
       AND (expires_at IS NULL OR expires_at > ?)
     ORDER BY created_at DESC LIMIT ?`
  ).all(now(), now(), Math.min(Math.max(Number(limit) || 6, 1), 12)).map(publicAd);
}

export function cleanAdInput(body = {}) {
  const text = (v, max) => String(v || "").trim().slice(0, max);
  const url = (v) => {
    const raw = text(v, 300);
    if (!raw) return null;
    try {
      const parsed = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
      if (!["http:", "https:"].includes(parsed.protocol)) return null;
      return parsed.toString().slice(0, 300);
    } catch { return null; }
  };
  const category = AD_CATEGORIES[body.category] ? body.category : "other";
  return {
    businessName: text(body.businessName, 120),
    contactName: text(body.contactName, 120),
    email: text(body.email, 200).toLowerCase(),
    phone: text(body.phone, 40),
    website: url(body.website),
    category,
    headline: text(body.headline, 140),
    body: text(body.body, 800),
    suburb: text(body.suburb, 80) || null,
    imageUrl: url(body.imageUrl),
  };
}
