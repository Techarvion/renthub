import { requireUser, fail, ok } from "@/lib/http.js";
import { saveImage, saveDataUrl, MAX_BYTES } from "@/lib/media.js";
import { PHOTO_MAX, PHOTO_LIMIT_CODE, PHOTO_LIMIT_MESSAGE } from "@/lib/validate.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;

  const urls = [];
  const contentType = req.headers.get("content-type") || "";
  const tooMany = () => fail(PHOTO_LIMIT_MESSAGE, 422, { code: PHOTO_LIMIT_CODE });

  if (contentType.includes("multipart/form-data")) {
    try {
      const form = await req.formData();
      const files = form.getAll("files").length ? form.getAll("files") : form.getAll("file");
      if (!files.length) return fail("No files provided");
      // Hard limit: 6 photos per request, matching create/patch validation.
      if (files.length > PHOTO_MAX) return tooMany();
      for (const f of files) {
        if (typeof f === "object" && f.arrayBuffer) {
          const buf = new Uint8Array(await f.arrayBuffer());
          if (buf.length === 0) return fail("Empty file rejected", 422);
          if (buf.length > MAX_BYTES) {
            return fail(`Image exceeds the ${Math.round(MAX_BYTES / 1024 / 1024)} MB limit`, 422, { code: "FILE_TOO_LARGE" });
          }
          // saveImage content-sniffs the bytes and rejects non-raster content
          // (e.g. SVG/HTML polyglots) regardless of the client filename.
          const url = saveImage(buf);
          if (!url) return fail("Unsupported image type. Only JPEG, PNG or WebP are accepted", 422, { code: "UNSUPPORTED_TYPE" });
          urls.push(url);
        }
      }
      return ok({ urls });
    } catch (e) {
      return fail("Could not parse upload", 400);
    }
  }

  // JSON data-URL path (used by the web console).
  const body = await req.json().catch(() => null);
  if (!body) return fail("Invalid body");
  const list = Array.isArray(body.dataUrls) ? body.dataUrls : [body.dataUrl].filter(Boolean);
  if (!list.length) return fail("No images provided");
  if (list.length > PHOTO_MAX) return tooMany();
  for (const d of list) {
    const u = saveDataUrl(d);
    if (!u) return fail("Invalid image data", 422);
    urls.push(u);
  }
  return ok({ urls });
}
