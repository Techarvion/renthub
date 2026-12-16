import { activeAds } from "@/lib/ads.js";
import { ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const limit = new URL(req.url).searchParams.get("limit") || 6;
  return ok({ ads: activeAds(limit) });
}
