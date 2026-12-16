import { NextResponse } from "next/server";

// CORS for the REST API — enables the Flutter web build, third-party web clients
// and any cross-origin host to consume the same API the native mobile apps use.
// Native iOS/Android apps are unaffected (no CORS enforcement on native HTTP).
//
// Hardening: production deployments should set CORS_ORIGINS to a comma-
// separated allowlist (e.g. https://app.example.com,https://admin.example.com).
// When unset the API keeps the permissive default so local/sandbox development
// and the Flutter web build keep working unchanged.
function allowedOrigins() {
  const raw = process.env.CORS_ORIGINS || "";
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function corsHeaders() {
  const base = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-CSRF-Token",
    "Access-Control-Max-Age": "86400",
  };
  // The request origin is echoed by the caller when an allowlist is configured.
  // Never emit a comma-separated origin list: browsers reject it.
  return base;
}

export function middleware(req) {
  const origins = allowedOrigins();
  const origin = req.headers.get("origin");
  // When an allowlist is configured, reject cross-origin requests that do not
  // come from a listed origin (browsers enforce CORS; non-browser clients are
  // unaffected because they do not send an Origin header).
  const corsForbidden =
    origins.length > 0 && origin && !origins.includes(origin.replace(/\/+$/, ""));
  if (req.method === "OPTIONS") {
    if (corsForbidden) return new NextResponse(null, { status: 403 });
    const headers = corsHeaders();
    if (origins.length && origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Credentials"] = "true";
      headers["Vary"] = "Origin";
    }
    return new NextResponse(null, { status: 204, headers });
  }

  // CSRF defence for cookie-authenticated state-changing requests. Bearer-token
  // clients (the Flutter app and API integrations) are exempt.
  const unsafe = !["GET", "HEAD", "OPTIONS"].includes(req.method);
  const session = req.cookies.get("rh_session")?.value;
  const bearer = req.headers.get("authorization")?.startsWith("Bearer ");
  if (unsafe && session && !bearer) {
    const cookieToken = req.cookies.get("rh_csrf")?.value || "";
    const headerToken = req.headers.get("x-csrf-token") || "";
    if (!cookieToken || cookieToken !== headerToken) {
      return NextResponse.json({ ok: false, error: "Invalid CSRF token" }, { status: 403 });
    }
  }

  const res = NextResponse.next();
  const headers = corsHeaders();
  const normalizedOrigin = origin ? origin.replace(/\/+$/, "") : null;
  const originAllowed = normalizedOrigin ? origins.includes(normalizedOrigin) : true;
  if (origins.length && origin && originAllowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Vary"] = "Origin";
  }
  if (origins.length && origin && !originAllowed) {
    // Do not advertise an allowlist origin to a caller that is not on it.
    delete headers["Access-Control-Allow-Origin"];
  }
  Object.entries(headers).forEach(([k, v]) => res.headers.set(k, v));
  // Baseline response hardening for every API response.
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return res;
}

export const config = {
  matcher: ["/api/:path*"],
};
