import { getDb } from "@/lib/db.js";
import { fail } from "@/lib/http.js";
import { getUserFromRequest } from "@/lib/auth.js";
import {
  generateReceiptPdf,
  isReceiptableStatus,
  receiptFilename,
  verifyReceiptToken,
} from "@/lib/receipt.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/payments/:id/receipt — download a payment receipt as a PDF.
 *
 * Access is granted to:
 *   - the payment's owner (web cookie or mobile Bearer token),
 *   - an admin, or
 *   - anyone holding the short-lived signed `?t=` token embedded in
 *     `receiptUrl` by /api/me/payments (used for external-browser downloads
 *     from the Flutter app, where no Authorization header can be attached).
 *
 * The signed token is bound to this one payment id and expires after 7 days.
 */
export async function GET(req, ctx) {
  const { id } = await ctx.params;
  const paymentId = String(id || "");
  const token = new URL(req.url).searchParams.get("t") || "";

  // Resolve the session (if any) without forcing authentication: the signed
  // token is an alternative credential for exactly this payment.
  const user = await getUserFromRequest(req);
  if (user?.suspended) return fail("Account suspended", 403);
  if (!user && !token) return fail("Authentication required", 401);

  let tokenValid = false;
  if (token) {
    tokenValid = verifyReceiptToken(paymentId, token);
    // A supplied but invalid/expired link must not fall through to the
    // anonymous "unauthenticated" path; report it as a rejected credential.
    if (!tokenValid && !user) {
      return fail("Receipt link is invalid or has expired.", 403, { code: "INVALID_RECEIPT_TOKEN" });
    }
  }

  const db = getDb();
  const payment = db.prepare("SELECT * FROM payments WHERE id = ?").get(paymentId);
  if (!payment) return fail("Payment not found", 404);

  // Object-level authorization: owner, admin, or the signed per-payment link.
  const isOwner = !!user && user.id === payment.user_id;
  const isAdmin = !!user && user.role === "admin";
  if (!(isOwner || isAdmin || tokenValid)) return fail("Not permitted", 403);

  if (!isReceiptableStatus(payment.status)) {
    return fail("A receipt is only available for a paid transaction.", 409, {
      code: "RECEIPT_NOT_AVAILABLE",
    });
  }

  const customer =
    db.prepare("SELECT first_name, last_name, email, company FROM users WHERE id = ?").get(payment.user_id) || null;
  const listing = payment.listing_id
    ? db.prepare("SELECT title FROM listings WHERE id = ?").get(payment.listing_id)
    : null;
  const pdf = generateReceiptPdf({
    payment,
    customer,
    listingTitle: listing?.title || null,
  });
  const filename = receiptFilename(payment.id);
  return new Response(pdf, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
