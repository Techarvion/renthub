import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, created, ok } from "@/lib/http.js";
import { sanitizeText } from "@/lib/validate.js";

export const dynamic = "force-dynamic";

export async function GET(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(id);
  if (!conv) return fail("Conversation not found", 404);
  if (conv.landlord_id !== user.id && conv.tenant_id !== user.id && user.role !== "admin") {
    return fail("Not permitted", 403);
  }
  const rows = db.prepare("SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC").all(id);
  // Mark messages from the other party as read.
  db.prepare("UPDATE messages SET read = 1 WHERE conversation_id = ? AND sender_id != ?").run(id, user.id);
  return ok({
    messages: rows.map((m) => ({ id: m.id, senderId: m.sender_id, body: m.body, createdAt: m.created_at })),
  });
}

export async function POST(req, ctx) {
  const { id } = await ctx.params;
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const text = sanitizeText(body.body);
  if (!text) return fail("Message body is required");
  if (text.length > 2000) return fail("Message too long (max 2000 characters)", 422);

  const db = getDb();
  const conv = db.prepare("SELECT * FROM conversations WHERE id = ?").get(id);
  if (!conv) return fail("Conversation not found", 404);
  if (conv.landlord_id !== user.id && conv.tenant_id !== user.id) return fail("Not permitted", 403);

  const t = now();
  const msgId = uid();
  db.prepare("INSERT INTO messages (id, conversation_id, sender_id, body, read, created_at) VALUES (?,?,?,?,0,?)")
    .run(msgId, id, user.id, text, t);
  db.prepare("UPDATE conversations SET updated_at = ? WHERE id = ?").run(t, id);
  return created({ message: { id: msgId, senderId: user.id, body: text, createdAt: t } });
}
