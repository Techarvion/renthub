import { getDb, now } from "@/lib/db.js";
import { requireRole, ok } from "@/lib/http.js";
import { ensureFresh } from "@/lib/scheduler.js";
import { isPubliclyVisible } from "@/lib/listing-status.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  ensureFresh();
  const db = getDb();
  const count = (sql) => db.prepare(sql).get().c;
  const t = now();
  // "Live" = publicly visible right now (Active, or Deposit Taken / Rented
  // inside their grace window) — PRD 4.3.
  const liveRows = db.prepare("SELECT * FROM listings WHERE status IN ('active','deposit_taken','rented')").all();
  const live = liveRows.filter((r) => isPubliclyVisible(r, t));
  const liveIds = new Set(live.map((r) => r.id));
  const agentListingsActive = live.filter((r) => r.lister_type === "agent").length;
  return ok({
    users: count("SELECT COUNT(*) c FROM users"),
    landlords: count("SELECT COUNT(*) c FROM users WHERE role='landlord'"),
    tenants: count("SELECT COUNT(*) c FROM users WHERE role='tenant'"),
    agents: count("SELECT COUNT(*) c FROM users WHERE role='agent'"),
    listingsActive: liveIds.size,
    listingsDepositTaken: count("SELECT COUNT(*) c FROM listings WHERE status='deposit_taken' AND deposit_until IS NOT NULL AND deposit_until > " + t),
    listingsRented: count("SELECT COUNT(*) c FROM listings WHERE status='rented' AND rented_until IS NOT NULL AND rented_until > " + t),
    listingsExpired: count("SELECT COUNT(*) c FROM listings WHERE status='expired'"),
    // Kept for older admin clients: "leased" is now "rented".
    listingsLeased: count("SELECT COUNT(*) c FROM listings WHERE status='rented' AND rented_until IS NOT NULL AND rented_until > " + t),
    listingsArchived: count("SELECT COUNT(*) c FROM listings WHERE status='archived'"),
    listingsPending: count("SELECT COUNT(*) c FROM listings WHERE status='pending_review'"),
    listingsRejected: count("SELECT COUNT(*) c FROM listings WHERE status='rejected'"),
    agentListingsActive,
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
