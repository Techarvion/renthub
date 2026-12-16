import { getDb } from "@/lib/db.js";
import { requireUser, readJson, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body } = await readJson(req);
  const status = body.status;
  if (!["cancelled", "completed"].includes(status)) return fail("Invalid status", 422);
  const db = getDb();
  const row = db.prepare("SELECT * FROM inspections WHERE id = ?").get(id);
  if (!row) return fail("Inspection not found", 404);
  if (row.tenant_id !== user.id && row.landlord_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  db.prepare("UPDATE inspections SET status = ? WHERE id = ?").run(status, id);
  return ok({ updated: true, status });
}
