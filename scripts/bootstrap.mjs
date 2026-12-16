// Production bootstrap: create the schema and a single admin account without
// importing any demo content. Runs automatically from the container entrypoint;
// safe to run on every boot (it never rewrites an existing admin).
//
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-password' node scripts/bootstrap.mjs
//   SEED_DEMO=1 node scripts/bootstrap.mjs   # demo data for a showcase instance
import { getDb } from "../lib/db.js";
import { hashPassword } from "../lib/auth.js";

const db = getDb();

const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || "";

if (!email) {
  console.log("[bootstrap] ADMIN_EMAIL not set; skipping admin creation.");
} else if (!password || password.length < 10) {
  console.error("[bootstrap] ADMIN_PASSWORD must be at least 10 characters when ADMIN_EMAIL is set.");
  process.exitCode = 1;
} else {
  const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(email);
  if (existing) {
    console.log(`[bootstrap] admin ${email} already exists (${existing.id}); leaving it untouched.`);
  } else {
    const id = `u-admin-${Date.now().toString(36)}`;
    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, first_name, last_name, phone, company, kyc_status, agent_subscribed, agent_plan, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      id,
      email,
      hashPassword(password),
      "admin",
      process.env.ADMIN_FIRST_NAME || "Platform",
      process.env.ADMIN_LAST_NAME || "Admin",
      null,
      "Rent Hub",
      "approved",
      0,
      null,
      Date.now()
    );
    console.log(`[bootstrap] created admin ${email}.`);
  }
}

if (process.env.SEED_DEMO === "1") {
  const { seed } = await import("./seed.js");
  await seed();
  console.log("[bootstrap] demo dataset seeded (SEED_DEMO=1).");
}

const counts = {
  users: db.prepare("SELECT COUNT(*) AS c FROM users").get().c,
  listings: db.prepare("SELECT COUNT(*) AS c FROM listings").get().c,
};
console.log(`[bootstrap] database ready: ${counts.users} users, ${counts.listings} listings.`);
