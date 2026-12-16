import { getDb, audit } from "@/lib/db.js";
import { requireUser, ok, clearSessionCookie } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  db.prepare("UPDATE users SET session_version = session_version + 1 WHERE id = ?").run(user.id);
  audit(user.id, "auth.logout", "user", user.id);
  return clearSessionCookie(ok({ loggedOut: true }));
}
