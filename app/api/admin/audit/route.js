import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM audit_log ORDER BY created_at DESC LIMIT 200").all();
  return ok({
    entries: rows.map((r) => ({ id: r.id, actorId: r.actor_id, action: r.action, entity: r.entity, entityId: r.entity_id, meta: JSON.parse(r.meta || "{}"), createdAt: r.created_at })),
  });
}
