import { requireUser, ok } from "@/lib/http.js";
import { publicUser } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  return ok({ user: publicUser(user) });
}
