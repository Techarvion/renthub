import { getDb } from "@/lib/db.js";
import { requireRole, ok, publicTenantPost } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// All of the tenant's own requests, including fulfilled/closed ones so they can
// be edited, reopened or deleted from the dashboard.
export async function GET(req) {
  const { user, response } = await requireRole(req, ["tenant", "admin"]);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM tenant_posts WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 50").all(user.id);
  return ok({ posts: rows.map(publicTenantPost) });
}
