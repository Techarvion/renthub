import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail } from "@/lib/http.js";
import { publicFbPost } from "@/lib/facebook.js";

export const dynamic = "force-dynamic";

const STATUSES = ["pending", "published", "rejected"];

// Admin moderation queue. `?status=pending|published|rejected&limit=50`.
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;

  const p = req.nextUrl.searchParams;
  const status = p.get("status");
  if (status && !STATUSES.includes(status)) {
    return fail(`status must be one of ${STATUSES.join("|")}`, 422);
  }
  const limit = Math.min(Math.max(parseInt(p.get("limit") || "50", 10) || 50, 1), 100);

  const db = getDb();
  const where = status ? "WHERE status = ?" : "";
  const args = status ? [status] : [];
  const total = db.prepare(`SELECT COUNT(*) c FROM fb_posts ${where}`).get(...args).c;
  const rows = db
    .prepare(`SELECT * FROM fb_posts ${where} ORDER BY posted_at DESC, created_at DESC LIMIT ?`)
    .all(...args, limit);
  return ok({ posts: rows.map(publicFbPost), total });
}
