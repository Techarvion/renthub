// Local photo pool helpers shared by the seed script and the Facebook sync
// approval flow. Only images that actually exist under public/ are returned so
// no listing ever points at a broken or remote URL.
import fs from "node:fs";
import path from "node:path";

const PUBLIC_DIR = path.join(process.cwd(), "public");
const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

// The same path prefixes accepted by listing create/patch validation.
export const LOCAL_PHOTO_RE = /^\/(photos|photos-real|photos-fb|uploads)\/[A-Za-z0-9._-]+$/;

// Curated exclusions discovered by visual inspection:
//  - photos-real: vintage postcard (beach-bondi), stock "man at kitchen"
//    (interior-kitchen), watermarked living room (interior-living);
//  - photos-fb: brand-overlay promos (fb-00, fb-03), a tax meme (fb-01) and a
//    portrait (fb-02) that are not rental photography.
const EXCLUDED = new Set([
  "/photos-real/beach-bondi.jpg",
  "/photos-real/interior-kitchen.jpg",
  "/photos-real/interior-living.jpg",
  "/photos-fb/fb-00.jpg",
  "/photos-fb/fb-01.jpg",
  "/photos-fb/fb-02.jpg",
  "/photos-fb/fb-03.jpg",
]);

function listDir(name) {
  try {
    return fs
      .readdirSync(path.join(PUBLIC_DIR, name))
      .filter((f) => IMAGE_EXT.test(f))
      .sort()
      .map((f) => `/${name}/${f}`);
  } catch {
    return [];
  }
}

export function listPhotosReal() {
  return listDir("photos-real");
}

export function listPhotosFb() {
  return listDir("photos-fb");
}

export function listPhotosLegacy() {
  return listDir("photos");
}

export function curatedPhotosReal() {
  return listPhotosReal().filter((p) => !EXCLUDED.has(p));
}

export function curatedPhotosFb() {
  return listPhotosFb().filter((p) => !EXCLUDED.has(p));
}

/** True when a local photo path is in the curated (non-excluded) pool. */
export function isCuratedPhoto(url) {
  return photoExists(url) && !EXCLUDED.has(url);
}

// Photos to use when a synced post has no usable local media: Facebook photos
// first (they match the "synced" look), then curated real photos.
export function syncedPhotoPool() {
  return [...curatedPhotosFb(), ...curatedPhotosReal()];
}

export function photoExists(url) {
  if (typeof url !== "string" || !LOCAL_PHOTO_RE.test(url)) return false;
  return fs.existsSync(path.join(PUBLIC_DIR, url.slice(1)));
}

// Deterministic, duplicate-free slice of a photo pool, rotated per listing so
// the demo feed does not open with the same cover photo every time.
export function rotatePick(pool, offset, count) {
  if (!pool.length) return [];
  const wanted = Math.max(0, Math.min(count, pool.length));
  const start = ((offset % pool.length) + pool.length) % pool.length;
  const picked = [];
  for (let i = 0; i < wanted; i += 1) picked.push(pool[(start + i) % pool.length]);
  return [...new Set(picked)];
}

// Small stable hash used to rotate photos for a given post id.
export function stableHash(value) {
  const s = String(value || "");
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
