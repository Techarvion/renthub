import { getDb, now, uid, audit } from "@/lib/db.js";
import { rateLimit } from "@/lib/rate-limit.js";
import { cleanAdInput, AD_CATEGORIES } from "@/lib/ads.js";
import { readJson, fail, created } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const clean = cleanAdInput(body);
  if (!clean.businessName) return fail("Business name is required", 422);
  if (!clean.contactName) return fail("Contact name is required", 422);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) return fail("A valid email is required", 422);
  if (!clean.headline) return fail("A short headline is required", 422);
  if (!clean.body) return fail("Tell us what you offer", 422);
  if (!AD_CATEGORIES[clean.category]) return fail("Choose a service category", 422);
  const rl = rateLimit(`advertise:${clean.email}`, { limit: 5, windowMs: 60 * 60_000 });
  if (rl.limited) return fail("Too many applications from this email. Try again later.", 429);

  const db = getDb();
  const id = uid();
  db.prepare(
    `INSERT INTO advertisements (id, business_name, contact_name, email, phone, website, category, headline, body, suburb, image_url, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
  ).run(id, clean.businessName, clean.contactName, clean.email, clean.phone || null, clean.website, clean.category, clean.headline, clean.body, clean.suburb, clean.imageUrl, now());
  audit(null, "advertise.apply", "advertisement", id, { email: clean.email });
  return created({ id, status: "pending" });
}
