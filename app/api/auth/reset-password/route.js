import { createHash } from "node:crypto";
import { getDb, now, audit } from "@/lib/db.js";
import { readJson, fail, ok } from "@/lib/http.js";
import { hashPassword } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

function hashToken(token) {
  return createHash("sha256").update(String(token)).digest("hex");
}

export async function POST(req) {
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const token = String(body?.token || "").trim();
  const password = String(body?.password || "");
  if (!token) return fail("Reset token is missing", 422);
  if (password.length < 8) return fail("Password must be at least 8 characters", 422);

  const db = getDb();
  const t = now();
  const row = db.prepare(
    "SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?"
  ).get(hashToken(token), t);
  if (!row) return fail("This reset link is invalid or has expired. Request a new one.", 410);

  db.exec("BEGIN IMMEDIATE;");
  try {
    db.prepare("UPDATE users SET password_hash = ?, session_version = session_version + 1 WHERE id = ?").run(hashPassword(password), row.user_id);
    db.prepare("UPDATE password_resets SET used_at = ? WHERE id = ?").run(t, row.id);
    db.exec("COMMIT;");
  } catch (e) {
    try { db.exec("ROLLBACK;"); } catch {}
    throw e;
  }
  audit(row.user_id, "auth.password_reset_complete", "user", row.user_id, { resetId: row.id });
  return ok({ reset: true });
}
