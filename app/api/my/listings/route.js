import { getDb } from "@/lib/db.js";
import { requireRole, ok, publicListing } from "@/lib/http.js";
import { ensureFresh } from "@/lib/scheduler.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { user, response } = await requireRole(req, ["landlord", "agent", "admin"]);
  if (response) return response;
  ensureFresh();
  const db = getDb();
  const rows = db.prepare("SELECT * FROM listings WHERE landlord_id = ? ORDER BY created_at DESC").all(user.id);
  return ok({ listings: rows.map((r) => publicListing(r, user)) });
}
