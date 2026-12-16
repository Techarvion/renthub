import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, fail, readJson, created } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const listing = db.prepare("SELECT id FROM listings WHERE id = ?").get(id);
  if (!listing) return fail("Listing not found", 404);
  const { body } = await readJson(req);
  const reason = String(body.reason || "other");
  const reasons = ["scam", "suspicious_pricing", "discrimination", "duplicate", "other"];
  if (!reasons.includes(reason)) return fail("Invalid reason", 422);
  db.prepare(`INSERT INTO reports (id, reporter_id, listing_id, reason, detail, status, created_at) VALUES (?,?,?,?,?,?,?)`)
    .run(uid(), user.id, id, reason, String(body.detail || ""), "open", now());
  return created({ reported: true });
}
