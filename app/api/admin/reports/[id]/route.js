import { getDb, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// Moderation decision on a single report. The Admin & Compliance gateway
// (secure-hq) calls PATCH /api/admin/reports/{id} to uphold (archive the
// offending listing) or dismiss a report.
export async function PATCH(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body } = await readJson(req);
  const status = body.status;
  if (!["reviewed", "dismissed"].includes(status)) return fail("Invalid status", 422);
  const db = getDb();
  const report = db.prepare("SELECT * FROM reports WHERE id = ?").get(id);
  if (!report) return fail("Report not found", 404);
  if (report.status === "reviewed" || report.status === "dismissed") {
    return fail("Report has already been reviewed", 409);
  }
  db.prepare("UPDATE reports SET status = ? WHERE id = ?").run(status, id);
  // Uphold + remove: archive the offending listing.
  if (status === "reviewed" && report.listing_id && body.removeListing) {
    db.prepare("UPDATE listings SET status='archived' WHERE id = ?").run(report.listing_id);
    audit(user.id, "listing.remove_moderation", "listing", report.listing_id, { reason: report.reason });
  }
  audit(user.id, "report.review", "report", id, { status, removeListing: !!body.removeListing });
  return ok({ updated: true, status });
}
