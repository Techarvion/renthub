import { SYDNEY_SUBURBS, searchSuburbs } from "@/lib/sydney.js";
import { ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

// GET /api/suburbs?q=chat          → up to 10 matching suburbs (type-ahead)
// GET /api/suburbs?all=1&limit=500 → the full list, for a browseable dropdown
export async function GET(req) {
  const p = req.nextUrl.searchParams;
  const q = (p.get("q") || "").trim();
  const all = p.get("all") === "1";
  const requested = parseInt(p.get("limit") || "", 10);
  const limit = Math.min(Math.max(Number.isFinite(requested) ? requested : all ? 500 : 10, 1), 500);
  if (all && !q) {
    const suburbs = SYDNEY_SUBURBS.slice(0, limit).map((s) => ({ ...s, label: `${s.name}, NSW ${s.postcode}` }));
    return ok({ suburbs });
  }
  if (all && q) {
    const lower = q.toLowerCase();
    const suburbs = SYDNEY_SUBURBS
      .filter((s) => s.name.toLowerCase().includes(lower) || s.postcode.startsWith(lower))
      .slice(0, limit)
      .map((s) => ({ ...s, label: `${s.name}, NSW ${s.postcode}` }));
    return ok({ suburbs });
  }
  return ok({ suburbs: searchSuburbs(q, limit) });
}
