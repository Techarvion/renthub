import { getDb, audit } from "@/lib/db.js";
import { requireRole, readJson, fail, ok } from "@/lib/http.js";
import { sendSms, smsConfigured, normalizePhone } from "@/lib/sms.js";
import { sendEmail, emailConfigured } from "@/lib/email.js";

export const dynamic = "force-dynamic";

/** Send the $8 agent-fee notice to one or more suspected-agent listings. */
export async function POST(req) {
  const { user, response } = await requireRole(req, ["admin"]);
  if (response) return response;
  const { body, error } = await readJson(req);
  if (error) return fail(error);
  const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 50) : [];
  if (!ids.length) return fail("Choose at least one listing", 422);
  const db = getDb();
  const pricingUrl = `${String(process.env.APP_URL || req.nextUrl.origin).replace(/\/+$/, "")}/pricing/agent`;
  const message = `It looks like you're a real-estate agent. To advertise on Rent Hub it's $8 for a 28-day listing. Pay securely: ${pricingUrl}`;
  const results = [];
  for (const id of ids) {
    const listing = db.prepare("SELECT * FROM listings WHERE id = ?").get(id);
    const owner = listing ? db.prepare("SELECT * FROM users WHERE id = ?").get(listing.landlord_id) : null;
    if (!listing || !owner) { results.push({ id, sent: false, reason: "not_found" }); continue; }
    const sms = await sendSms({ to: owner.phone, body: message });
    let email = { sent: false, reason: "not_configured" };
    if (emailConfigured()) {
      email = await sendEmail({
        to: owner.email,
        subject: "Agent listing on Rent Hub — $8 for 28 days",
        text: `${message}\n\nIf this is a private landlord listing, you can ignore this message.`,
        html: `<p>${message}</p><p>If this is a private landlord listing, you can ignore this message.</p>`,
      }).then(() => ({ sent: true })).catch((e) => ({ sent: false, reason: e?.message || "email_error" }));
    }
    audit(user.id, "agent_review.notify", "listing", id, { sms: sms.sent, email: email.sent });
    results.push({ id, sms, email, phone: normalizePhone(owner.phone) });
  }
  return ok({ smsConfigured: smsConfigured(), emailConfigured: emailConfigured(), results });
}
