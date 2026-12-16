import { getDb } from "@/lib/db.js";
import { requireUser, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function DELETE(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM saved_searches WHERE id = ?").get(id);
  if (!row) return fail("Search not found", 404);
  if (row.user_id !== user.id) return fail("Not permitted", 403);
  db.prepare("DELETE FROM saved_searches WHERE id = ?").run(id);
  return ok({ deleted: true });
}
