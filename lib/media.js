import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const UPLOAD_DIR = path.join(process.cwd(), "storage", "uploads");
export const MAX_BYTES = 12 * 1024 * 1024; // contract: 12 MB per image

// Signature-sniffed image types. Client-supplied extensions/MIME types are
// never trusted, the file content decides what is stored and how it is served.
const SNIFFERS = [
  { ext: "jpg", mime: "image/jpeg", test: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: "png", mime: "image/png", test: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a },
  {
    ext: "webp",
    mime: "image/webp",
    test: (b) => b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP",
  },
];

/**
 * Identify the true image type from the leading bytes of an upload.
 * Returns { ext, mime } or null when the content is not an allowed raster
 * image (JPEG/PNG/WebP). Active content (SVG, HTML, etc.) is rejected here.
 */
export function sniffImage(bytes) {
  if (!bytes || !bytes.length) return null;
  const buf = Buffer.from(bytes);
  for (const s of SNIFFERS) {
    if (s.test(buf)) return { ext: s.ext, mime: s.mime };
  }
  return null;
}

export function ensureUploadDir() {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  return UPLOAD_DIR;
}

// Save an uploaded image (Uint8Array) and return its public URL path.
// The stored extension is derived from content sniffing, never from the
// client filename. Returns null for oversized or non-image content.
export function saveImage(bytes) {
  if (!bytes || bytes.length === 0 || bytes.length > MAX_BYTES) return null;
  const type = sniffImage(bytes);
  if (!type) return null;
  const name = `${randomUUID()}.${type.ext}`;
  ensureUploadDir();
  fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(bytes));
  return `/uploads/${name}`;
}

// Save a data-URL image (e.g. "data:image/jpeg;base64,...").
export function saveDataUrl(dataUrl) {
  const m = /^data:image\/(png|jpe?g|webp);base64,(.+)$/i.exec(String(dataUrl || ""));
  if (!m) return null;
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return null;
  // Re-verify the declared type against the actual bytes (defence in depth).
  const type = sniffImage(bytes);
  if (!type) return null;
  const declared = m[1] === "jpeg" ? "jpg" : m[1];
  if (type.ext !== declared) return null;
  return saveImage(bytes);
}
