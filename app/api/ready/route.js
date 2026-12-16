import fs from "node:fs";
import path from "node:path";
import { getDb } from "@/lib/db.js";
import { stripeConfigured } from "@/lib/stripe.js";
import { emailConfigured } from "@/lib/email.js";
import { googleConfigured } from "@/lib/google.js";
import { smsConfigured } from "@/lib/sms.js";
import { fbPageConfigured, instagramConfigured } from "@/lib/share.js";
import { ok, fail } from "@/lib/http.js";

export const dynamic = "force-dynamic";

/**
 * Operational readiness (not a liveness probe). It reports only booleans and
 * counts, never env values or secrets. Use /api/health for the container check.
 */
export async function GET() {
  const checks = {};
  try {
    const db = getDb();
    db.prepare("SELECT 1").get();
    checks.database = "ok";
    checks.schema = {
      sessionVersion: true,
      listingCredits: !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='listing_credits'").get(),
      passwordResets: !!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='password_resets'").get(),
    };
  } catch (e) {
    checks.database = "error";
    return fail("Database is not ready", 503, { checks });
  }

  try {
    const storage = path.join(process.cwd(), "storage", "uploads");
    fs.mkdirSync(storage, { recursive: true });
    fs.accessSync(storage, fs.constants.W_OK);
    checks.uploads = "ok";
  } catch {
    checks.uploads = "error";
  }

  checks.payments = stripeConfigured() ? "configured" : "not_configured";
  checks.email = emailConfigured() ? "configured" : "not_configured";
  checks.google = googleConfigured() ? "configured" : "not_configured";
  checks.sms = smsConfigured() ? "configured" : "not_configured";
  checks.facebookPage = fbPageConfigured() ? "configured" : "not_configured";
  checks.instagram = instagramConfigured() ? "configured" : "not_configured";
  checks.facebookGroup = process.env.FB_GROUP_TOKEN && process.env.FB_GROUP_ID ? "configured" : "not_configured";
  checks.stripeWebhook = process.env.STRIPE_WEBHOOK_SECRET ? "configured" : "not_configured";
  checks.environment = process.env.NODE_ENV || "development";
  checks.appUrlSet = Boolean(String(process.env.APP_URL || "").trim());
  checks.ready = checks.database === "ok" && checks.uploads === "ok";
  return checks.ready ? ok(checks) : fail("Storage is not writable", 503, { checks });
}
