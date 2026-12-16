import { searchSuburbs } from "@/lib/sydney.js";
import { ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const q = req.nextUrl.searchParams.get("q") || "";
  return ok({ suburbs: searchSuburbs(q, 10) });
}
