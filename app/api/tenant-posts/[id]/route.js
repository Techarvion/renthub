import { getDb, audit } from "@/lib/db.js";
import { requireUser, fail, ok, publicTenantPost } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  if (!row) return fail("Post not found", 404);
  if (row.tenant_id !== user.id && user.role !== "admin") return fail("Not permitted", 403);
  db.prepare("UPDATE tenant_posts SET status='closed' WHERE id=?").run(id);
  audit(user.id, "tenant_post.close", "tenant_post", id);
  const updated = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  return ok({ post: publicTenantPost(updated) });
}
