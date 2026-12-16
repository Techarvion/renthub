import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MIME = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", svg: "image/svg+xml" };

export async function GET(req, ctx) {
  const { file } = await ctx.params;
  const name = path.basename(String(file));
  const full = path.join(process.cwd(), "storage", "uploads", name);
  if (!fs.existsSync(full)) return new Response("Not found", { status: 404 });
  const ext = name.split(".").pop().toLowerCase();
  // Only raster images are ever stored (content-sniffed at upload time).
  // Refuse to serve active content such as SVG even if a legacy file exists.
  if (!MIME[ext] || MIME[ext] === "image/svg+xml" || MIME[ext] === "application/octet-stream") {
    return new Response("Not found", { status: 404 });
  }
  const buf = fs.readFileSync(full);
  return new Response(new Uint8Array(buf), {
    status: 200,
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // If any hostile file is ever stored under an allowed name, sandbox the
      // document context so scripts cannot run on direct navigation.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
