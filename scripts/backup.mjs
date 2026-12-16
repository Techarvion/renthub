// Consistent, verified SQLite backup for Rent Hub.
//
//   node scripts/backup.mjs
//   DB_PATH=/app/data/app.db BACKUP_DIR=/app/data/backups BACKUP_KEEP=14 node scripts/backup.mjs
//
// Uses SQLite's online backup API (safe while the app is running with WAL),
// verifies the copy with PRAGMA integrity_check, writes a sha256 file and keeps
// the newest BACKUP_KEEP backups.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dbPath = process.env.DB_PATH || path.join(process.cwd(), "data", "app.db");
const backupDir = process.env.BACKUP_DIR || path.join(process.cwd(), "data", "backups");
const keep = Math.max(1, Number(process.env.BACKUP_KEEP || 7));

if (!fs.existsSync(dbPath)) {
  console.error(`[backup] database not found: ${dbPath}`);
  process.exit(1);
}
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const target = path.join(backupDir, `app-${stamp}.db`);

const db = new DatabaseSync(dbPath);
// VACUUM INTO writes a consistent snapshot even while the app is running (WAL).
db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
db.close();

const check = new DatabaseSync(target, { readOnly: true });
const integrity = check.prepare("PRAGMA integrity_check").get();
const counts = {
  users: check.prepare("SELECT COUNT(*) AS c FROM users").get().c,
  listings: check.prepare("SELECT COUNT(*) AS c FROM listings").get().c,
};
check.close();

if (integrity?.integrity_check !== "ok") {
  console.error(`[backup] integrity check failed:`, integrity);
  process.exit(1);
}

const hash = createHash("sha256").update(fs.readFileSync(target)).digest("hex");
fs.writeFileSync(`${target}.sha256`, `${hash}  ${path.basename(target)}\n`);

const files = fs
  .readdirSync(backupDir)
  .filter((f) => /^app-.*\.db$/.test(f))
  .map((f) => ({ f, t: fs.statSync(path.join(backupDir, f)).mtimeMs }))
  .sort((a, b) => b.t - a.t);
for (const old of files.slice(keep)) {
  fs.rmSync(path.join(backupDir, old.f), { force: true });
  fs.rmSync(path.join(backupDir, `${old.f}.sha256`), { force: true });
}

console.log(JSON.stringify({ ok: true, backup: target, sha256: hash, bytes: fs.statSync(target).size, counts, kept: Math.min(files.length, keep) }, null, 2));
