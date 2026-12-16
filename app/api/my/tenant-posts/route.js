import { getDb, now } from "@/lib/db.js";
import { requireRole, ok, publicTenantPost } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { user, response } = await requireRole(req, ["tenant", "admin"]);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM tenant_posts WHERE tenant_id = ? AND status = 'active' AND expires_at > ? ORDER BY created_at DESC").all(user.id, now());
  return ok({ posts: rows.map(publicTenantPost) });
}
