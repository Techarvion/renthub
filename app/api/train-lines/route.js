import { TRAIN_LINE_NAMES } from "@/lib/sydney.js";
import { ok } from "@/lib/http.js";

export const dynamic = "force-dynamic";

export async function GET() {
  return ok({ lines: TRAIN_LINE_NAMES });
}
