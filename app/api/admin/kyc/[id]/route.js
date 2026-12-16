import { getDb, now, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body } = await readJson(req);
  const status = body.status;
  if (!["approved", "rejected"].includes(status)) return fail("Invalid status", 422);
  const db = getDb();
  const row = db.prepare("SELECT * FROM kyc_requests WHERE id = ?").get(id);
  if (!row) return fail("Request not found", 404);
  db.prepare("UPDATE kyc_requests SET status = ?, reviewed_at = ?, reviewed_by = ? WHERE id = ?").run(status, now(), user.id, id);
  db.prepare("UPDATE users SET kyc_status = ? WHERE id = ?").run(status, row.user_id);
  audit(user.id, "kyc.review", "user", row.user_id, { status });
  return ok({ updated: true, status });
}
