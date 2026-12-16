import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail } from "@/lib/http.js";
import { reparseFbPostRow, publicFbPost } from "@/lib/facebook.js";

export const dynamic = "force-dynamic";

// Admin: re-run the text parser (e.g. after parser improvements) without
// re-fetching the post from Facebook.
export async function POST(req, ctx) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;

  const { id } = await ctx.params;
  const db = getDb();
  const post = db.prepare("SELECT * FROM fb_posts WHERE id = ?").get(id);
  if (!post) return fail("Facebook post not found", 404);

  return ok({ post: publicFbPost(reparseFbPostRow(db, post)) });
}
