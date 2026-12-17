import { getDb } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const db = getDb();
  const count = (sql) => db.prepare(sql).get().c;
  return ok({
    users: count("SELECT COUNT(*) c FROM users"),
    landlords: count("SELECT COUNT(*) c FROM users WHERE role='landlord'"),
    tenants: count("SELECT COUNT(*) c FROM users WHERE role='tenant'"),
    agents: count("SELECT COUNT(*) c FROM users WHERE role='agent'"),
    listingsActive: count("SELECT COUNT(*) c FROM listings WHERE status='active'"),
    listingsLeased: count("SELECT COUNT(*) c FROM listings WHERE status='leased'"),
    listingsArchived: count("SELECT COUNT(*) c FROM listings WHERE status='archived'"),
    listingsPending: count("SELECT COUNT(*) c FROM listings WHERE status='pending_review'"),
    listingsRejected: count("SELECT COUNT(*) c FROM listings WHERE status='rejected'"),
    agentListingsActive: count("SELECT COUNT(*) c FROM listings WHERE status='active' AND lister_type='agent'"),
    agentRevenueCents: db.prepare("SELECT COALESCE(SUM(amount_cents),0) c FROM payments WHERE kind='agent_listing' AND status='succeeded'").get().c,
    agentReviewPending: count("SELECT COUNT(*) c FROM listings WHERE agent_review_status='pending'"),
    tenantPostsActive: count("SELECT COUNT(*) c FROM tenant_posts WHERE status='active'"),
    tenantPostsFulfilled: count("SELECT COUNT(*) c FROM tenant_posts WHERE status='fulfilled'"),
    openReports: count("SELECT COUNT(*) c FROM reports WHERE status='open'"),
    pendingKyc: count("SELECT COUNT(*) c FROM kyc_requests WHERE status='pending'"),
    conversations: count("SELECT COUNT(*) c FROM conversations"),
    inspections: count("SELECT COUNT(*) c FROM inspections"),
    verifiedLandlords: count("SELECT COUNT(*) c FROM users WHERE role='landlord' AND kyc_status='approved'"),
    premiumListings: count("SELECT COUNT(*) c FROM listings WHERE premium=1"),
    notifications: count("SELECT COUNT(*) c FROM notifications"),
  });
}
