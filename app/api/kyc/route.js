import { getDb, now, uid } from "@/lib/db.js";
import { requireUser, readJson, fail, created, ok } from "@/lib/http.js";
import { adapters } from "@/lib/adapters.js";

export const dynamic = "force-dynamic";

// Submit an identity document for KYC. Biometric material is never persisted ,
// only the outcome reference is stored (Privacy by Design).
export async function POST(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const documentRef = String(body.documentRef || "kyc://doc/placeholder");
  const db = getDb();
  const existing = db.prepare("SELECT * FROM kyc_requests WHERE user_id = ? AND status='pending'").get(user.id);
  if (existing) return fail("A verification is already in progress", 409);

  const verification = await adapters.kyc.verify({ userId: user.id, documentRef });
  const status = verification.verified ? "approved" : "pending";
  const id = uid();
  db.prepare("INSERT INTO kyc_requests (id, user_id, document_ref, status, submitted_at) VALUES (?,?,?,?,?)")
    .run(id, user.id, documentRef, status, now());
  if (verification.verified) {
    db.prepare("UPDATE users SET kyc_status='approved' WHERE id = ?").run(user.id);
  } else {
    db.prepare("UPDATE users SET kyc_status='pending' WHERE id = ? AND kyc_status != 'approved'").run(user.id);
  }
  return created({ kyc: { id, status, provider: verification.provider, pendingAdmin: !!verification.pendingAdmin } });
}

export async function GET(req) {
  const { user, response } = await requireUser(req);
  if (response) return response;
  const db = getDb();
  const row = db.prepare("SELECT * FROM kyc_requests WHERE user_id = ? ORDER BY submitted_at DESC LIMIT 1").get(user.id);
  return ok({ kycStatus: user.kyc_status, request: row ? { id: row.id, status: row.status, submittedAt: row.submitted_at } : null });
}
