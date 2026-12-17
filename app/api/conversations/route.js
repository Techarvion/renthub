import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, created, ok } from "@/lib/http.js";
import { safeJson } from "@/lib/http.js";

export const dynamic = "force-dynamic";

function shapeConversation(db, conv, me) {
  const otherId = conv.landlord_id === me.id ? conv.tenant_id : conv.landlord_id;
  const other = db.prepare("SELECT * FROM users WHERE id = ?").get(otherId);
  const listing = conv.listing_id ? db.prepare("SELECT * FROM listings WHERE id = ?").get(conv.listing_id) : null;
  const post = conv.tenant_post_id ? db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(conv.tenant_post_id) : null;
  const last = db.prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 1").get(conv.id);
  const unread = db.prepare("SELECT COUNT(*) c FROM messages WHERE conversation_id = ? AND sender_id != ? AND read = 0").get(conv.id, me.id).c;
  return {
    id: conv.id,
    updatedAt: conv.updated_at,
    unread,
    otherUser: other ? { id: other.id, firstName: other.first_name, verified: other.kyc_status === "approved", role: other.role } : null,
    listing: listing ? { id: listing.id, title: listing.title, suburb: listing.suburb, rentPerWeek: listing.rent_per_week, photo: safeJson(listing.photos, [])[0] || null } : null,
    tenantPost: post ? { id: post.id, suburb: post.suburb, beds: post.beds, maxRentPerWeek: post.max_rent_per_week, bio: post.bio } : null,
    lastMessage: last ? { body: last.body, createdAt: last.created_at, senderId: last.sender_id } : null,
  };
}

export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare(
    "SELECT * FROM conversations WHERE landlord_id = ? OR tenant_id = ? ORDER BY updated_at DESC"
  ).all(user.id, user.id);
  return ok({ conversations: rows.map((c) => shapeConversation(db, c, user)) });
}

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const db = getDb();

  let landlordId, tenantId, listingId = null, tenantPostId = null;

  if (body.listingId) {
    const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(body.listingId);
    if (!listing) return fail("Listing not found", 404);
    // Tenants (and subscribed agents) can contact a landlord about a listing.
    if (user.role === "agent" && !user.agent_subscribed) {
      return fail("Real estate agents must subscribe to the commercial tier before contacting tenant leads", 403, { code: "AGENT_PAYWALL" });
    }
    landlordId = listing.landlord_id;
    tenantId = user.id;
    listingId = listing.id;
    if (landlordId === user.id) return fail("You cannot message your own listing", 400);
  } else if (body.tenantPostId) {
    const post = db.prepare("SELECT * FROM tenant_posts WHERE id = ?").get(body.tenantPostId);
    if (!post) return fail("Post not found", 404);
    if (user.role === "tenant") return fail("Tenants cannot message tenant requests", 403, { code: "TENANT_NOT_ALLOWED" });
    if (user.role === "agent" && !user.agent_subscribed) {
      return fail("Real estate agents must subscribe before contacting tenant leads", 403, { code: "AGENT_PAYWALL" });
    }
    // "Only verified owners can message you": landlords must have an approved
    // identity check before contacting a tenant request (agents are gated above).
    if (user.role === "landlord" && user.kyc_status !== "approved") {
      return fail("Verify your identity first — only verified landlords can message tenants.", 403, { code: "KYC_REQUIRED" });
    }
    landlordId = user.id;
    tenantId = post.tenant_id;
    tenantPostId = post.id;
  } else {
    return fail("Provide listingId or tenantPostId");
  }

  const existing = db.prepare(
    "SELECT * FROM conversations WHERE landlord_id = ? AND tenant_id = ? AND COALESCE(listing_id,'') = COALESCE(?,'') AND COALESCE(tenant_post_id,'') = COALESCE(?,'')"
  ).get(landlordId, tenantId, listingId, tenantPostId);
  if (existing) return ok({ conversation: shapeConversation(db, existing, user) });

  const id = uid();
  const t = now();
  db.prepare(
    "INSERT INTO conversations (id, listing_id, tenant_post_id, landlord_id, tenant_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?)"
  ).run(id, listingId, tenantPostId, landlordId, tenantId, t, t);
  const conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(id);
  return created({ conversation: shapeConversation(db, conv, user) });
}
