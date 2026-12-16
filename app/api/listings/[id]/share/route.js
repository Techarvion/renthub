import { getDb, uid, now, audit } from "@/lib/db.js";
import { fail, ok, readJson } from "@/lib/http.js";
import { getUserFromRequest } from "@/lib/auth.js";
import { appBaseUrl, buildSharePayload, SHARE_CHANNEL_IDS } from "@/lib/share.js";

export const dynamic = "force-dynamic";

async function loadListing(id) {
  const row = getDb().prepare("SELECT * FROM listings WHERE id = ?").get(id);
  return row || null;
}

// Public: share URLs, caption and channel descriptors for the share sheet.
export async function GET(req, ctx) {
  const { id } = await ctx.params;
  const row = await loadListing(id);
  if (!row) return fail("Listing not found", 404);
  return ok(buildSharePayload(row, appBaseUrl(req)));
}

// Anonymous-friendly share logging (optional auth). Used for analytics on the
// share sheet, never for authorization.
export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const row = await loadListing(id);
  if (!row) return fail("Listing not found", 404);

  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const channel = String(body?.channel || "").trim();
  if (!SHARE_CHANNEL_IDS.includes(channel)) {
    return fail("Unknown share channel", 422, { code: "BAD_CHANNEL" });
  }

  const user = await getUserFromRequest(req);
  const db = getDb();
  db.prepare("INSERT INTO shares (id, listing_id, channel, user_id, created_at) VALUES (?,?,?,?,?)")
    .run(uid(), id, channel, user?.id || null, now());
  audit(user?.id || null, "listing.share", "listing", id, { channel });

  return ok({ logged: true, channel });
}
