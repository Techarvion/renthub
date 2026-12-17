import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { googleConfigured, googleAuthUrl, googleRedirectUri, appOrigin } from "@/lib/google.js";

export const dynamic = "force-dynamic";

const ROLES = new Set(["tenant", "landlord", "agent"]);

function safeNext(raw) {
  const s = String(raw || "").trim();
  if (!s || !s.startsWith("/") || s.startsWith("//") || s.includes("://") || s.includes("\\")) return null;
  return s.slice(0, 300);
}

export async function GET(req) {
  const origin = appOrigin(req);
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/login?google_error=google_not_configured", origin));
  }
  const url = new URL(req.url);
  const role = ROLES.has(url.searchParams.get("role")) ? url.searchParams.get("role") : "tenant";
  const state = randomUUID();
  const next = safeNext(url.searchParams.get("next"));
  const res = NextResponse.redirect(googleAuthUrl(req, { state, role }));
  res.cookies.set("rh_google_oauth", JSON.stringify({ state, role, next, redirectUri: googleRedirectUri(req) }), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 10 * 60,
  });
  return res;
}
