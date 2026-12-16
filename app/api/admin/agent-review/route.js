import { getDb } from "@/lib/db.js";
import { requireRole, ok, publicListing } from "@/lib/http.js";

export const dynamic = "force-dynamic";

/** Listings whose owner is a landlord but whose wording looks agency-like. */
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare(
    `SELECT * FROM listings WHERE agent_review_status = 'pending' ORDER BY created_at ASC`
  ).all();
  const listings = rows.map((row) => {
    const landlord = db.prepare("SELECT * FROM users WHERE id = ?").get(row.landlord_id);
    return {
      ...publicListing(row, landlord),
      agentReviewStatus: row.agent_review_status,
      agentReviewReason: row.agent_review_reason,
      landlordCompany: landlord?.company || null,
    };
  });
  return ok({ listings });
}
