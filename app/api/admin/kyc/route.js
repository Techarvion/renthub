import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM kyc_requests WHERE status='pending' ORDER BY submitted_at ASC").all();
  const items = rows.map((r) => {
    const u = db.prepare("SELECT * FROM users WHERE id = ?").get(r.user_id);
    return { id: r.id, userId: r.user_id, documentRef: r.document_ref, submittedAt: r.submitted_at, user: u ? { email: u.email, firstName: u.first_name, lastName: u.last_name, role: u.role } : null };
  });
  return ok({ requests: items });
}
