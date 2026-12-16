// Listing soundtracks. Tracks live in public/music/*.mp3 and are served
// statically; this module owns the DB access + public shape so every listing
// payload exposes the same `music` object.
import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db.js";

const MUSIC_DIR = path.join(process.cwd(), "public", "music");

// Fallback metadata when data/fixtures/music.json is absent (see seed.js).
export const MUSIC_TRACK_TEMPLATES = [
  { id: "m-golden-hour", title: "Golden Hour", mood: "Warm", durationSec: 28, url: "/music/golden-hour.mp3", credit: "Rent Hub Studio" },
  { id: "m-city-lights", title: "City Lights", mood: "Bright", durationSec: 24, url: "/music/city-lights.mp3", credit: "Rent Hub Studio" },
  { id: "m-sunday-morning", title: "Sunday Morning", mood: "Calm", durationSec: 26, url: "/music/sunday-morning.mp3", credit: "Rent Hub Studio" },
  { id: "m-coastal-drive", title: "Coastal Drive", mood: "Mellow", durationSec: 30, url: "/music/coastal-drive.mp3", credit: "Rent Hub Studio" },
];

export function publicTrack(row) {
  return {
    id: row.id,
    title: row.title,
    mood: row.mood,
    durationSec: row.duration_sec,
    url: row.url,
    credit: row.credit,
  };
}

export function musicTrackById(id) {
  if (!id) return null;
  const row = getDb().prepare("SELECT * FROM music_tracks WHERE id = ?").get(String(id));
  return row ? publicTrack(row) : null;
}

export function musicTrackExists(id) {
  if (!id) return false;
  return !!getDb().prepare("SELECT 1 AS ok FROM music_tracks WHERE id = ?").get(String(id));
}

export function listMusicTracks() {
  return getDb()
    .prepare("SELECT * FROM music_tracks ORDER BY sort_order ASC, title ASC")
    .all()
    .map(publicTrack);
}

export function musicDirExists() {
  try {
    return fs.statSync(MUSIC_DIR).isDirectory();
  } catch {
    return false;
  }
}

export function listMusicFiles() {
  try {
    return fs
      .readdirSync(MUSIC_DIR)
      .filter((f) => /\.mp3$/i.test(f))
      .sort();
  } catch {
    return [];
  }
}
