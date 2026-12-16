import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const p = req.nextUrl.searchParams;
  const db = getDb();
  const q = (p.get("q") || "").trim();
  let rows;
  if (q) {
    rows = db.prepare("SELECT * FROM users WHERE email LIKE ? OR first_name LIKE ? OR last_name LIKE ? ORDER BY created_at DESC").all(`%${q}%`, `%${q}%`, `%${q}%`);
  } else {
    rows = db.prepare("SELECT * FROM users ORDER BY created_at DESC").all();
  }
  return ok({
    users: rows.map((u) => ({
      id: u.id,
      email: u.email,
      role: u.role,
      firstName: u.first_name,
      lastName: u.last_name,
      company: u.company,
      kycStatus: u.kyc_status,
      agentSubscribed: !!u.agent_subscribed,
      agentPlan: u.agent_plan,
      suspended: !!u.suspended,
      createdAt: u.created_at,
    })),
  });
}
