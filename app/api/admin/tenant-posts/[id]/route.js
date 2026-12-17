import { getDb, now, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok, publicTenantPost } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// Admin moderation for a tenant request: hide/show, mark fulfilled, close,
// reopen, or delete it outright.
export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const action = String(body?.action || "");
  if (!["hide", "show", "fulfill", "close", "reopen", "delete"].includes(action)) {
    return fail("action must be hide|show|fulfill|close|reopen|delete", 422);
  }
  const db = getDb();
  const row = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  if (!row) return fail("Post not found", 404);
  const t = now();

  if (action === "delete") {
    db.prepare("DELETE FROM tenant_posts WHERE id = ?").run(id);
    audit(user.id, "admin.tenant_post_delete", "tenant_post", id);
    return ok({ deleted: true, id });
  }
  if (action === "hide") db.prepare("UPDATE tenant_posts SET visibility = 'hidden' WHERE id = ?").run(id);
  else if (action === "show") db.prepare("UPDATE tenant_posts SET visibility = 'public' WHERE id = ?").run(id);
  else if (action === "fulfill") db.prepare("UPDATE tenant_posts SET status = 'fulfilled', fulfilled_at = ? WHERE id = ?").run(t, id);
  else if (action === "close") db.prepare("UPDATE tenant_posts SET status = 'closed' WHERE id = ?").run(id);
  else if (action === "reopen") {
    db.prepare("UPDATE tenant_posts SET status = 'active', fulfilled_at = NULL, expires_at = ? WHERE id = ?")
      .run(Math.max(row.expires_at || 0, t + 14 * 24 * 60 * 60 * 1000), id);
  }
  audit(user.id, `admin.tenant_post_${action}`, "tenant_post", id);
  const updated = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(id);
  return ok({ post: publicTenantPost(updated) });
}
