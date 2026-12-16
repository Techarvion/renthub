import { getDb, now, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

const ACTIONS = {
  approve: { status: "active", starts: true, days: 90 },
  reject: { status: "rejected" },
  pause: { status: "paused" },
  resume: { status: "active" },
};

export async function PATCH(req, { params }) {
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const action = ACTIONS[body.action];
  if (!action) return fail("Unknown ad action", 422);
  const db = getDb();
  const ad = db.prepare("SELECT * FROM advertisements WHERE id = ?").get(params.id);
  if (!ad) return fail("Advertisement not found", 404);
  const starts = action.starts ? now() : ad.starts_at;
  const expires = action.starts ? now() + action.days * 24 * 60 * 60 * 1000 : ad.expires_at;
  db.prepare(
    "UPDATE advertisements SET status = ?, starts_at = ?, expires_at = ?, review_note = ?, reviewed_at = ? WHERE id = ?"
  ).run(action.status, starts, expires, String(body.note || "").slice(0, 500) || null, now(), params.id);
  audit(user.id, `advertise.${body.action}`, "advertisement", params.id);
  return ok({ advertisement: db.prepare("SELECT * FROM advertisements WHERE id = ?").get(params.id) });
}
