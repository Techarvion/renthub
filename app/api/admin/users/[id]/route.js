import { getDb, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const db = getDb();
  const target = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  if (!target) return fail("User not found", 404);
  const { body } = await readJson(req);

  if (body.kycStatus && ["none", "approved", "rejected"].includes(body.kycStatus)) {
    db.prepare("UPDATE users SET kyc_status = ? WHERE id = ?").run(body.kycStatus, id);
    db.prepare("UPDATE kyc_requests SET status = ?, reviewed_at = ?, reviewed_by = ? WHERE user_id = ? AND status='pending'")
      .run(body.kycStatus === "approved" ? "approved" : "rejected", Date.now(), user.id, id);
    audit(user.id, "kyc.review", "user", id, { status: body.kycStatus });
  }
  if (body.agentSubscribed !== undefined) {
    db.prepare("UPDATE users SET agent_subscribed = ?, agent_plan = ? WHERE id = ?")
      .run(body.agentSubscribed ? 1 : 0, body.agentPlan || (body.agentSubscribed ? "monthly" : null), id);
    audit(user.id, "agent.subscription", "user", id, { subscribed: !!body.agentSubscribed, plan: body.agentPlan });
  }
  if (body.suspended !== undefined) {
    db.prepare("UPDATE users SET suspended = ? WHERE id = ?").run(body.suspended ? 1 : 0, id);
    audit(user.id, "user.suspend", "user", id, { suspended: !!body.suspended });
  }
  const updated = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
  return ok({
    user: { id: updated.id, email: updated.email, role: updated.role, kycStatus: updated.kyc_status, agentSubscribed: !!updated.agent_subscribed, agentPlan: updated.agent_plan, suspended: !!updated.suspended },
  });
}
