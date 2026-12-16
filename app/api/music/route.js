import { ok } from "@/lib/http.js";
import { listMusicTracks } from "@/lib/music.js";

export const dynamic = "force-dynamic";

// Public: the soundtrack picker on create/edit and the inline player on
// listing detail both read this list.
export async function GET() {
  return ok({ tracks: listMusicTracks() });
}
