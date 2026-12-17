import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail, publicTenantPost } from "@/lib/http.js";

export const dynamic = "force-dynamic";

const STATUSES = ["active", "fulfilled", "closed"];

// Admin: moderation view for tenant requests. `?status=active|fulfilled|closed`
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const p = req.nextUrl.searchParams;
  const status = p.get("status");
  if (status && !STATUSES.includes(status)) {
    return fail(`status must be one of ${STATUSES.join("|")}`, 422);
  }
  const db = getDb();
  const rows = status
    ? db.prepare("SELECT * FROM tenant_posts WHERE status = ? ORDER BY created_at DESC LIMIT 100").all(status)
    : db.prepare("SELECT * FROM tenant_posts ORDER BY created_at DESC LIMIT 100").all();
  const counts = {};
  for (const s of STATUSES) counts[s] = db.prepare("SELECT COUNT(*) c FROM tenant_posts WHERE status = ?").get(s).c;
  const posts = rows.map((r) => {
    const owner = db.prepare("SELECT id, first_name, last_name, email, kyc_status FROM users WHERE id = ?").get(r.tenant_id);
    return {
      ...publicTenantPost(r),
      owner: owner ? {
        id: owner.id,
        name: `${owner.first_name || ""} ${owner.last_name || ""}`.trim(),
        email: owner.email,
        verified: owner.kyc_status === "approved",
      } : null,
    };
  });
  return ok({ posts, counts, status: status || "all" });
}
