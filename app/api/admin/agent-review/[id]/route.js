import { getDb, now, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const action = String(body?.action || "");
  if (!["allow", "remove"].includes(action)) return fail("action must be allow or remove", 422);

  const db = getDb();
  const row = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
  if (!row) return fail("Listing not found", 404);
  if (row.agent_review_status !== "pending") return fail("This listing is not in the agent review queue", 409);

  const t = now();
  if (action === "allow") {
    db.prepare("UPDATE listings SET agent_review_status = 'allowed', agent_review_reason = NULL WHERE id = ?").run(id);
    audit(user.id, "admin.agent_review_allow", "listing", id);
    return ok({ listingId: id, status: "allowed" });
  }

  db.prepare("UPDATE listings SET status = 'archived', agent_review_status = 'removed' WHERE id = ?").run(id);
  audit(user.id, "admin.agent_review_remove", "listing", id);
  return ok({ listingId: id, status: "removed" });
}
