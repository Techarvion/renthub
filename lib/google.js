import { createRemoteJWKSet, jwtVerify } from "jose";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export function googleConfigured() {
  return Boolean(process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET);
}

export function appOrigin(req) {
  return String(process.env.APP_URL || new URL(req.url).origin).replace(/\/+$/, "");
}

export function googleRedirectUri(req) {
  return process.env.GOOGLE_REDIRECT_URI || `${appOrigin(req)}/api/auth/google/callback`;
}

export function googleAuthUrl(req, { state }) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_OAUTH_CLIENT_ID,
    redirect_uri: googleRedirectUri(req),
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "online",
    prompt: "select_account",
    include_granted_scopes: "true",
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeGoogleCode(code, redirectUri) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_OAUTH_CLIENT_ID,
      client_secret: process.env.GOOGLE_OAUTH_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.id_token) throw new Error("Google token exchange failed");
  return json;
}

export async function verifyGoogleIdToken(idToken) {
  // The primary audience is the web OAuth client (also the serverClientId used
  // by native Google Sign-In). Additional client IDs (e.g. iOS/Android or a
  // staging client) can be allowed with GOOGLE_OAUTH_ALLOWED_AUDIENCES.
  const extra = String(process.env.GOOGLE_OAUTH_ALLOWED_AUDIENCES || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);
  const audiences = [...new Set([process.env.GOOGLE_OAUTH_CLIENT_ID, ...extra].filter(Boolean))];
  const { payload } = await jwtVerify(idToken, JWKS, {
    issuer: ["https://accounts.google.com", "accounts.google.com"],
    audience: audiences.length === 1 ? audiences[0] : audiences,
  });
  if (!payload.sub || !payload.email) throw new Error("Google account did not return an email");
  const verified = payload.email_verified === true || payload.email_verified === "true";
  if (!verified) throw new Error("Google email is not verified");
  return payload;
}

export function googleProfile(payload) {
  const email = String(payload.email || "").trim().toLowerCase();
  const given = String(payload.given_name || "").trim();
  const family = String(payload.family_name || "").trim();
  const name = String(payload.name || "").trim();
  const [nameFirst = "", ...nameRest] = name.split(/\s+/);
  return {
    email,
    firstName: given || nameFirst || email.split("@")[0] || "Rent Hub",
    lastName: family || nameRest.join(" ") || "Member",
    picture: typeof payload.picture === "string" ? payload.picture : null,
  };
}
