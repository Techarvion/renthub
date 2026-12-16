import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail, publicListing } from "@/lib/http.js";
import { approveFbPostRow } from "@/lib/facebook.js";

export const dynamic = "force-dynamic";

// Admin: approve a captured post → published listing (source:"facebook").
export async function POST(req, ctx) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;

  const { id } = await ctx.params;
  const db = getDb();
  const post = db.prepare("SELECT * FROM fb_posts WHERE id = ?").get(id);
  if (!post) return fail("Facebook post not found", 404);

  let listing;
  try {
    listing = approveFbPostRow(db, post);
  } catch (e) {
    if (e?.code === "NOT_A_LISTING") {
      return fail("Post does not look like a rental listing", 422, { code: "NOT_A_LISTING" });
    }
    throw e;
  }
  const landlord = db.prepare("SELECT * FROM users WHERE id = ?").get(listing.landlord_id);
  return ok({ listing: publicListing(listing, landlord) });
}
