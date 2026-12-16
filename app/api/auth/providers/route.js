import { googleConfigured } from "@/lib/google.js";
import { ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const google = googleConfigured();
  return ok({
    google,
    // Public OAuth client ID used as the serverClientId by native Google
    // Sign-In. Not a secret: it is already visible in every OAuth redirect URL.
    googleClientId: google ? String(process.env.GOOGLE_OAUTH_CLIENT_ID || "") || null : null,
  });
}
