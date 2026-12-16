import { requireRole, ok, fail, readJson } from "@/lib/http.js";
import { ADAPTERS, runFacebookSync, syncSummary } from "@/lib/facebook.js";

export const dynamic = "force-dynamic";

// Admin dashboard: sync status + recent run history.
export async function GET(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;
  return ok(syncSummary());
}

// Admin "Sync now". Idempotent, posts are deduped by fb_post_id. An optional
// {adapter} lets tests/admin pin a specific source without changing env.
export async function POST(req) {
  const { response } = await requireRole(req, ["admin"]);
  if (response) return response;

  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const requested = body?.adapter;
  if (requested !== undefined && requested !== null && !ADAPTERS.includes(String(requested))) {
    return fail(`adapter must be one of ${ADAPTERS.join("|")}`, 422);
  }
  const { run } = await runFacebookSync({ adapter: requested ? String(requested) : null });
  return ok({ run });
}
