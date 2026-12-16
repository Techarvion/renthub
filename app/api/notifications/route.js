import { getDb } from "@/lib/db.js";
import { requireUser, ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const rows = db.prepare("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50").all(user.id);
  const unread = db.prepare("SELECT COUNT(*) c FROM notifications WHERE user_id = ? AND read = 0").get(user.id).c;
  return ok({
    notifications: rows.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, data: JSON.parse(n.data || "{}"), read: !!n.read, createdAt: n.created_at })),
    unread,
  });
}

export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  db.prepare("UPDATE notifications SET read = 1 WHERE user_id = ?").run(user.id);
  return ok({ updated: true });
}
