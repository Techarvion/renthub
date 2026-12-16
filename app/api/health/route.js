// Liveness + readiness probe for container platforms and uptime monitors.
// Public by design: no secrets, no user data, cheap.
import { NextResponse } from "next/server";
import { getDb } from "../../../lib/db";
import pkg from "../../../package.json" with { type: "json" };

export const dynamic = "force-dynamic";

const startedAt = Date.now();

export async function GET() {
  const checks = { app: "ok", db: "unknown" };
  let status = 200;
  try {
    const row = getDb().prepare("SELECT 1 AS ok").get();
    checks.db = row?.ok === 1 ? "ok" : "degraded";
  } catch (error) {
    checks.db = "unavailable";
    status = 503;
    if (process.env.NODE_ENV !== "production") checks.error = String(error?.message || error);
  }
  return NextResponse.json(
    {
      status: status === 200 ? "ok" : "unavailable",
      service: "rent-hub",
      version: pkg.version,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      checks,
      timestamp: new Date().toISOString(),
    },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}
