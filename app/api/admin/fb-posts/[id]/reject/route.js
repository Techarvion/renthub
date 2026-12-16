import { getDb } from "@/lib/db.js";
import { requireRole, ok, fail } from "@/lib/http.js";
import { rejectFbPostRow, publicFbPost } from "@/lib/facebook.js";

export const dynamic = "force-dynamic";

// Admin: reject a captured post. Any listing created from it is archived.
export async function POST(req, ctx) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;

  const { id } = await ctx.params;
  const db = getDb();
  const post = db.prepare("SELECT * FROM fb_posts WHERE id = ?").get(id);
  if (!post) return fail("Facebook post not found", 404);

  return ok({ post: publicFbPost(rejectFbPostRow(db, post)) });
}
