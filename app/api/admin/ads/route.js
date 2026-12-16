import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const status = new URL(req.url).searchParams.get("status");
  const db = getDb();
  const rows = status
    ? db.prepare("SELECT * FROM advertisements WHERE status = ? ORDER BY created_at DESC").all(status)
    : db.prepare("SELECT * FROM advertisements ORDER BY created_at DESC LIMIT 200").all();
  return ok({ advertisements: rows });
}
