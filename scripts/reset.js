// Wipe all demo data and restore the clean seed (including v3 sync tables).
// Run: npm run reset
import { getDb } from "../lib/db.js";
import { seed } from "./seed.js";

export async function reset() {
  const db = getDb();
  db.exec(`
    DELETE FROM shares;
    DELETE FROM fb_posts;
    DELETE FROM sync_runs;
    DELETE FROM music_tracks;
    DELETE FROM payments;
    DELETE FROM favourites;
    DELETE FROM messages;
    DELETE FROM conversations;
    DELETE FROM inspections;
    DELETE FROM reports;
    DELETE FROM kyc_requests;
    DELETE FROM notifications;
    DELETE FROM saved_searches;
    DELETE FROM audit_log;
    DELETE FROM tenant_posts;
    DELETE FROM listings;
    DELETE FROM users;
  `);
  await seed();
  console.log("Database reset and re-seeded with clean demo data.");
}

if (process.argv[1] && process.argv[1].endsWith("reset.js")) {
  await reset();
}
