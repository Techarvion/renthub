import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "docs", "delivery");
fs.mkdirSync(OUT, { recursive: true });

const logo = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, "public/brand/rent-hub-cover-web.jpg")).toString("base64")}`;
const date = "15 December 2026";
const commit = process.env.COMMIT || "working tree";

const css = `
  @page { size: A4; margin: 18mm 16mm 18mm 16mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin:0; color:#0B0B0C; font-family: Inter, "Segoe UI", Arial, sans-serif; font-size:10.5pt; line-height:1.5; }
  h1,h2,h3,p { margin:0; }
  h1 { font-family: Archivo, Inter, Arial, sans-serif; font-size:30pt; line-height:1.02; letter-spacing:-1.2pt; font-weight:900; }
  h2 { font-family: Archivo, Inter, Arial, sans-serif; font-size:15pt; line-height:1.15; letter-spacing:-0.4pt; font-weight:900; margin:0 0 4mm; }
  h3 { font-size:11pt; font-weight:800; margin:0 0 1.5mm; }
  p { color:#43434A; }
  .pink { color:#D6157F; }
  .muted { color:#686870; }
  .small { font-size:8.5pt; }
  .tiny { font-size:7.6pt; }
  .mono { font-family: "SFMono-Regular", Consolas, monospace; font-size:8pt; }
  .cover { min-height: 250mm; display:flex; flex-direction:column; justify-content:space-between; page-break-after:always; }
  .brand { width:58mm; border-radius:3mm; display:block; }
  .rule { height:1.2mm; background:#D6157F; width:22mm; border-radius:2mm; margin:7mm 0; }
  .cover h1 { max-width:165mm; margin-top:6mm; }
  .cover .lead { font-size:13pt; color:#43434A; max-width:145mm; margin-top:5mm; line-height:1.55; }
  .meta { display:grid; grid-template-columns:1fr 1fr; gap:3mm 8mm; margin-top:10mm; border-top:0.5pt solid #E9E7E2; padding-top:5mm; font-size:9pt; color:#43434A; }
  .meta b { color:#0B0B0C; }
  .cover-foot { font-size:8pt; color:#686870; border-top:0.5pt solid #E9E7E2; padding-top:4mm; }
  .section { page-break-inside:auto; margin-bottom:9mm; }
  .section-break { page-break-before:always; }
  .eyebrow { font-size:7.5pt; font-weight:800; letter-spacing:1.6pt; text-transform:uppercase; color:#686870; margin-bottom:1.5mm; }
  .cards { display:grid; grid-template-columns:repeat(4,1fr); gap:3mm; margin:4mm 0 1mm; }
  .card { border:0.5pt solid #E9E7E2; border-radius:3mm; padding:4mm; background:#FFFFFF; }
  .card .n { font-family: Archivo, Inter, Arial, sans-serif; font-size:20pt; font-weight:900; letter-spacing:-0.7pt; line-height:1; }
  .card .l { font-size:8pt; color:#686870; margin-top:2mm; }
  .panel { background:#F6F5F2; border-radius:3mm; padding:5mm; border:0.5pt solid #E9E7E2; }
  .panel.pink-panel { background:#FFE4F3; border-color:#F4B7D7; }
  .panel.green-panel { background:#E7F6F0; border-color:#B9E7D6; }
  table { width:100%; border-collapse:collapse; margin:2mm 0 1mm; font-size:8.6pt; }
  th { text-align:left; font-size:7pt; letter-spacing:0.8pt; text-transform:uppercase; color:#686870; border-bottom:0.6pt solid #0B0B0C; padding:2.2mm 2mm; }
  td { border-bottom:0.4pt solid #E9E7E2; padding:1.8mm 2mm; vertical-align:top; color:#43434A; }
  tr { page-break-inside:avoid; }
  td strong { color:#0B0B0C; }
  .ok { color:#06704E; font-weight:800; }
  .no { color:#C62E35; font-weight:800; }
  .badge { display:inline-block; border-radius:10mm; padding:0.8mm 2.4mm; font-size:7pt; font-weight:800; background:#EFEDE8; color:#43434A; }
  .badge.ok { background:#E7F6F0; color:#06704E; }
  .badge.no { background:#FDECEC; color:#C62E35; }
  .badge.pink { background:#FFE4F3; color:#A80E5C; }
  ul { margin:2mm 0 0 4mm; padding:0; }
  li { margin:0 0 1.3mm; color:#43434A; }
  li::marker { color:#D6157F; }
  .two { display:grid; grid-template-columns:1fr 1fr; gap:6mm; }
  .three { display:grid; grid-template-columns:repeat(3,1fr); gap:4mm; }
  .step { border-left:2mm solid #D6157F; padding:1mm 0 1mm 4mm; margin:0 0 4mm; page-break-inside:avoid; }
  .step .num { font-size:7pt; font-weight:900; letter-spacing:1.2pt; color:#D6157F; text-transform:uppercase; margin-bottom:1mm; }
  .env { background:#0B0B0C; color:#FFFFFF; border-radius:3mm; padding:5mm; font-family:"SFMono-Regular",Consolas,monospace; font-size:8pt; line-height:1.7; white-space:pre-wrap; page-break-inside:avoid; }
  .env .c { color:#A9A9B0; }
  .callout { border:0.5pt solid #E9E7E2; border-left:2mm solid #D6157F; background:#FFFFFF; border-radius:2mm; padding:4mm; margin:3mm 0; page-break-inside:avoid; }
  .callout.warn { border-left-color:#C62E35; background:#FDECEC; }
  .callout.good { border-left-color:#06704E; background:#E7F6F0; }
  .kicker { font-size:8pt; color:#686870; margin-top:1mm; }
  .link { color:#A80E5C; font-weight:700; text-decoration:none; }
  .page-title { border-bottom:0.5pt solid #E9E7E2; padding-bottom:4mm; margin-bottom:6mm; }
  .page-title h1 { font-size:23pt; }
  .page-title p { margin-top:2mm; font-size:9.5pt; }
  .avoid { page-break-inside:avoid; }
  .break { page-break-before:always; }
`;

function header(title, sub) {
  return `<div class="page-title"><div class="eyebrow">${sub}</div><h1>${title}</h1></div>`;
}

function footer() {
  return `<span style="font-size:7pt;color:#686870;">Rent Hub · Status pack · ${date}</span>`;
}

function doc(title, eyebrow, coverLead, body) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title} — Rent Hub</title><style>${css}</style></head><body>
  <div class="cover">
    <div>
      <img class="brand" src="${logo}" alt="Rent Hub">
      <div class="rule"></div>
      <div class="eyebrow">${eyebrow}</div>
      <h1>${title}</h1>
      <p class="lead">${coverLead}</p>
      <div class="meta">
        <div><b>Prepared</b><br>${date}</div>
        <div><b>Release</b><br>v1.2.0</div>
        <div><b>Code</b><br><span class="mono">${commit}</span></div>
        <div><b>Prepared for</b><br>Landlords &amp; Tenants Direct</div>
      </div>
    </div>
    <div class="cover-foot">Rent Hub is a trading name of Landlords &amp; Tenants Direct · Sydney, NSW<br>
    This document contains no credentials or secrets.</div>
  </div>
  ${body}
  </body></html>`;
}

const doneBody = `
${header("What has been done", "Delivery summary")}
<div class="cards">
  <div class="card"><div class="n">4</div><div class="l">Roles live: tenant, landlord, agent, admin</div></div>
  <div class="card"><div class="n">$8</div><div class="l">Agent listing per 28 days — Stripe test mode verified</div></div>
  <div class="card"><div class="n">7/11</div><div class="l">Integration checks configured on the live host</div></div>
  <div class="card"><div class="n">93</div><div class="l">API assertions pass on the current build</div></div>
</div>
<div class="panel green-panel avoid">
  <h3>Short version</h3>
  <p>Rent Hub is <b>live on DigitalOcean</b> at <span class="link">https://renthub.arviontech.org</span> with HTTPS, automated backups and a migrated demo dataset. Google sign-in, Stripe test-mode checkout + signed webhook, Resend password-reset email, paid agent listing publishing, free landlord publishing and KYC review are all configured and verified end to end on the live host.</p>
</div>

<div class="section">
<h2>1. Product delivered</h2>
<table>
  <tr><th>Area</th><th>What is in place</th><th>Status</th></tr>
  <tr><td><strong>Public marketplace</strong></td><td>Homepage, browse, listing detail, tenant notices, messaging, share sheet, inspections</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td><strong>Web app</strong></td><td>Next.js 15.5.29, React 19, Node 24, admin console, dashboards, billing, error boundaries</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td><strong>Authentication</strong></td><td>Email/password, HttpOnly Secure sessions, CSRF, password reset, session revocation, suspended-account block, rate limits, audit trail</td><td><span class="badge ok">Live — verified</span></td></tr>
  <tr><td><strong>Google login</strong></td><td>Web login/registration flow, state + ID-token verification, account linking, role-safe, audit entries</td><td><span class="badge ok">Live — verified</span></td></tr>
  <tr><td><strong>Agent commerce</strong></td><td>$8 / 28-day Stripe Checkout, credits, billing history, 28-day expiry, signed webhook activation</td><td><span class="badge ok">Live — test mode</span></td></tr>
  <tr><td><strong>Listing lifecycle</strong></td><td>Rented and deposit-taken stay visible 24 hours then archive; free landlord 7-day cycle; paid agent 28-day cycle</td><td><span class="badge ok">Live — verified</span></td></tr>
  <tr><td><strong>Agent controls</strong></td><td>Brand/wording detection, automated fee notice, admin review queue, possible-agent email/SMS</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td><strong>Moderation &amp; KYC</strong></td><td>Reports, admin remove, KYC review queue (approve/reject → Verified badge + audit), Facebook sync queue</td><td><span class="badge ok">Live — verified</span></td></tr>
  <tr><td><strong>Email</strong></td><td>Resend with verified sending domain (SPF + DKIM), password reset, agent fee notice</td><td><span class="badge ok">Live — delivered</span></td></tr>
  <tr><td><strong>Social</strong></td><td>“List on Facebook” / “List on Instagram” options, Graph adapters, share-sheet fallback</td><td><span class="badge pink">Share fallback — needs Meta keys</span></td></tr>
  <tr><td><strong>Advertising</strong></td><td>Public <span class="mono">/advertise</span>, homepage local-services strip, admin approve/reject/pause</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td><strong>Launch kit</strong></td><td><span class="mono">/promote</span> with captions, copy, Facebook share and posting checklist</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td><strong>Hosting</strong></td><td>DigitalOcean droplet, Docker Compose + Caddy TLS, SQLite + uploads volumes, verified nightly backups</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td><strong>Security</strong></td><td>Live audit: authz/IDOR, uploads, payments/webhooks, injection/XSS, headers/TLS, host, email auth and Android APK — 120 automated probes, 0 failed</td><td><span class="badge ok">Audited</span></td></tr>
  <tr><td><strong>Mobile</strong></td><td>Android 1.2.0 rebuilt + release-signed against the live API, verified live on an emulator; hardened (no cleartext, no backup, no secrets in APK); iOS IPA 1.1.1 rebuild pending macOS</td><td><span class="badge pink">Android live-API build</span></td></tr>
</table>
</div>

<div class="section">
<h2>2. The client's call — closed items</h2>
<table>
  <tr><th>Request</th><th>Implementation</th></tr>
  <tr><td>Primarily landlords list; tenants find</td><td>Approved headline and copy kept; landlord listing is the primary flow</td></tr>
  <tr><td>Right-hand tenant inquiries</td><td>Auto-scrolling tenant inquiry rail on the homepage</td></tr>
  <tr><td>Rentals in the middle</td><td>Featured and browse results stay the centre column</td></tr>
  <tr><td>“I'm listing a rental” wording</td><td>Used across hero, header, dashboard, wizard and mobile</td></tr>
  <tr><td>Landlord or agent choice</td><td>Role panel before the photos step; agent accounts cannot bypass the paid plan</td></tr>
  <tr><td>$8 / four weeks</td><td>Server-enforced 28-day agent plan; Stripe Checkout per listing; renewal needs a new credit</td></tr>
  <tr><td>Drops off after four weeks</td><td><span class="mono">expires_at</span> + minute scheduler</td></tr>
  <tr><td>Rented / deposit taken — 24 hours</td><td>Lease and deposit routes both set a 24-hour buffer then archive</td></tr>
  <tr><td>Asterisk / fee disclosure</td><td>Live terms, wizard asterisk and pricing page</td></tr>
  <tr><td>Detect likely agents</td><td>Explainable brand/wording rules; no black-box AI claim</td></tr>
  <tr><td>Curate the board</td><td>Admin agent review: allow or remove</td></tr>
  <tr><td>Automated fee message</td><td>In-app + email live; Twilio SMS adapter ready — waiting for a sending number</td></tr>
  <tr><td>Facebook + Instagram option</td><td>Explicit “List on…” toggles; Graph adapters + share fallback</td></tr>
  <tr><td>71,000 Facebook audience</td><td><span class="mono">/promote</span> launch kit; no bulk export (Facebook restriction)</td></tr>
  <tr><td>No demo login / no demo site</td><td>Login shortcuts removed; <span class="mono">/demo</span> returns 404; production seed off</td></tr>
</table>
</div>

<div class="section break">
<h2>3. Authentication and security</h2>
<div class="two">
  <div>
    <h3>Authentication</h3>
    <ul>
      <li>scrypt password hashing with per-user salt</li>
      <li>HttpOnly, Secure, SameSite=Lax session cookies</li>
      <li>Double-submit CSRF token for cookie writes</li>
      <li>Password reset: hashed one-hour token, single use, session invalidation</li>
      <li>Suspended accounts blocked at login</li>
      <li>Per-email and per-IP rate limits (verified 429)</li>
      <li>Timing-safe handling for unknown emails</li>
      <li>Login, register, Google login and KYC review audited</li>
      <li>Google cannot create an admin; existing email accounts link by Google subject</li>
      <li>Mobile tokens in Keychain / Keystore-backed storage</li>
    </ul>
  </div>
  <div>
    <h3>Platform safety</h3>
    <ul>
      <li>Next.js 15.5.29 with no known production audit findings</li>
      <li>HSTS, CSP, nosniff, frame deny, referrer policy verified on the live host</li>
      <li>Admin-only routes and object-level authorization checks (verified 401/403)</li>
      <li>Upload type/size limits; six-photo hard limit; traversal blocked</li>
      <li>Stripe webhook signature verification (fixed unknown-header crash; forged → 400)</li>
      <li>PII not exposed by readiness endpoints or public listing payloads</li>
      <li>Secrets only in 0600 env files; no secrets in tracked files or git history</li>
      <li>UFW 22/80/443, key-only SSH, unattended upgrades, non-root container user</li>
    </ul>
  </div>
</div>
<div class="callout good avoid"><b>Verified on the live host:</b> anonymous and tenant/agent access to admin APIs is refused; cookies are Secure/HttpOnly/SameSite; CSRF is enforced; CORS allowlist rejects unknown origins; login rate limit returns 429; <span class="mono">/secure-hq</span> redirects anonymous users to login; no stack traces or env values in error responses.</div>
</div>

<div class="section">
<h2>4. Verification evidence (live host)</h2>
<table>
  <tr><th>Check</th><th>Result</th></tr>
  <tr><td>API contract suite (current build, clean sandbox)</td><td><span class="ok">93 passed, 0 failed</span> — password-reset token checks skipped without email; email path verified separately on live</td></tr>
  <tr><td>Live role logins</td><td><span class="ok">4 / 4</span> landlord, tenant, agent, admin</td></tr>
  <tr><td>Live Stripe checkout</td><td><span class="ok">PASS</span> — $8 test card → webhook delivered → credit paid → listing published → credit consumed</td></tr>
  <tr><td>Live webhook signature</td><td><span class="ok">valid 200 / forged 400</span>; Stripe event <span class="mono">pending_webhooks: 0</span></td></tr>
  <tr><td>Live Google login</td><td><span class="ok">PASS</span> — new account with Google subject + audit</td></tr>
  <tr><td>Live password reset email</td><td><span class="ok">PASS</span> — delivered to Gmail from verified domain</td></tr>
  <tr><td>Live free landlord listing</td><td><span class="ok">PASS</span> — fee $0, 7-day plan</td></tr>
  <tr><td>Live KYC approve</td><td><span class="ok">PASS</span> — status approved + audit</td></tr>
  <tr><td>Live security checks</td><td><span class="ok">43 passed</span> — authz, cookies, headers, CORS, traversal, rate limit, leak scan</td></tr>
  <tr><td>Backups</td><td><span class="ok">PASS</span> — daily timer, integrity check, sha256, host copy</td></tr>
  <tr><td>Responsive matrix</td><td><span class="ok">30 / 30</span> at 1440 / 768 / 390 (earlier build)</td></tr>
  <tr><td>Accessibility</td><td><span class="ok">0 serious/critical</span> violations (earlier build)</td></tr>
  <tr><td>Flutter analyze / tests</td><td><span class="ok">clean / 15 passed, 1 skipped</span></td></tr>
  <tr><td>Screenshots</td><td><span class="ok">35 live pages</span> in <span class="mono">docs/evidence/live-tour/</span> + Product Tour PDF</td></tr>
</table>
</div>

<div class="section">
<h2>5. Live artefacts</h2>
<table>
  <tr><th>Artefact</th><th>Link / status</th></tr>
  <tr><td>Web app / API</td><td><span class="link">https://renthub.arviontech.org/</span> — <span class="ok">live</span> on DigitalOcean</td></tr>
  <tr><td>Readiness</td><td><span class="mono">/api/ready</span> — database/uploads ok; Stripe, Stripe webhook, email, Google configured</td></tr>
  <tr><td>Admin integrations</td><td><span class="ok">7 of 11 checks configured</span> — SMS/Meta honestly missing</td></tr>
  <tr><td>Public marketing site</td><td><span class="link">https://renthub.de5.net/</span> — live</td></tr>
  <tr><td>Demo route</td><td><span class="ok">404</span> — removed</td></tr>
  <tr><td>Release v1.2.0</td><td><span class="link">github.com/sushant-me/renthub/releases/tag/v1.2.0</span></td></tr>
  <tr><td>Signed Android APK</td><td><span class="mono">RentHub-1.2.0-signed.apk</span></td></tr>
  <tr><td>Signed iOS IPA</td><td><span class="mono">RentHub-1.1.1-signed.ipa</span></td></tr>
</table>
<div class="callout warn"><b>Important:</b> the current signed mobile builds still point at local API defaults. They must be rebuilt with <span class="mono">RENT_HUB_API_BASE=https://renthub.arviontech.org</span> to use the live API.</div>
</div>

<div class="section">
<h2>6. Honest boundaries</h2>
<ul>
  <li><b>Stripe is in test mode.</b> Real cards are not charged; live keys are needed before collecting money.</li>
  <li><b>Twilio SMS is not live.</b> Account SID + token are configured, but the trial account has $0 balance and no number; SMS-enabled AU numbers are not currently available on it.</li>
  <li><b>Meta / Instagram are not connected.</b> The share sheet fallback works.</li>
  <li><b>KYC uses the built-in admin-review queue</b> (<span class="mono">didit-sandbox</span>); Didit credentials would enable automated biometric checks.</li>
  <li><b>Google OAuth app is in Testing status</b>; publish it with legal URLs to allow any Google user.</li>
  <li><b>Demo accounts are published for review</b> and must be rotated before a real public launch.</li>
  <li>Facebook does not permit bulk-exporting the 71k audience; the launch kit is the compliant workflow.</li>
  <li>Native mobile Google login is not enabled; the web Google flow is live.</li>
</ul>
<div class="callout good avoid"><b>Next step:</b> review the live URL and the screenshot tour, then decide the remaining account items (Stripe live keys, Twilio number, Meta, Didit, mobile rebuild, password rotation).</div>
</div>
`;

const neededBody = `
${header("What is needed to go live", "Remaining accounts, decisions and launch steps")}
<div class="cards">
  <div class="card"><div class="n">1</div><div class="l">Stripe live keys (only real-money blocker)</div></div>
  <div class="card"><div class="n">2</div><div class="l">Twilio sending number (optional SMS)</div></div>
  <div class="card"><div class="n">3</div><div class="l">Meta tokens (optional posting)</div></div>
  <div class="card"><div class="n">4</div><div class="l">Mobile rebuild + demo password rotation</div></div>
</div>
<div class="callout good">
  <b>The host, DNS, TLS and core integrations are done.</b> Rent Hub is live at <span class="link">https://renthub.arviontech.org</span> on a dedicated DigitalOcean droplet (134.209.96.162, SGP1) with Docker Compose + Caddy TLS and a daily verified backup. Google login, Stripe test-mode payments + webhook, Resend email, KYC review, free landlord and paid agent listing publishing are working.
</div>

<div class="section">
<h2>1. Priority list</h2>
<table>
  <tr><th>Priority</th><th>Item</th><th>What it unlocks</th></tr>
  <tr><td><span class="badge no">P0</span></td><td>Stripe live secret key + live webhook secret</td><td>Collecting real $8 agent payments (test mode works today)</td></tr>
  <tr><td><span class="badge no">P0</span></td><td>Rotate demo accounts/passwords; remove review-only data</td><td>Safe public launch</td></tr>
  <tr><td><span class="badge pink">P1</span></td><td>Publish Google OAuth app + legal URLs, or add test users</td><td>Google sign-in for everyone (owner/test users work today)</td></tr>
  <tr><td><span class="badge pink">P1</span></td><td>Rebuild + sign iOS with live API base (Android 1.2.0 done)</td><td>iOS app talking to the live API</td></tr>
  <tr><td><span class="badge pink">P1</span></td><td>Add Twilio funds + sending number, set <span class="mono">TWILIO_FROM</span></td><td>SMS agent fee notices (email/in-app already live)</td></tr>
  <tr><td><span class="badge">P2</span></td><td>Meta Page / Instagram tokens</td><td>Auto-posting to Page/IG (share fallback works)</td></tr>
  <tr><td><span class="badge">P2</span></td><td>Facebook group Graph token + scheduler</td><td>Live group sync (demo fixtures today)</td></tr>
  <tr><td><span class="badge">P2</span></td><td>Didit KYC credentials</td><td>Automated identity checks (admin-review sandbox works)</td></tr>
</table>
</div>

<div class="section">
<h2>2. Host and DNS — done</h2>
<div class="three">
  <div class="panel"><h3>Server</h3><p class="small">DigitalOcean droplet <b>renthub-prod</b> — 134.209.96.162, SGP1, Ubuntu 24.04, 2 GB RAM / 50 GB SSD, 2 GB swap, Docker 29 + Compose v5.8.</p></div>
  <div class="panel"><h3>DNS</h3><p class="small">Cloudflare A record <b>renthub.arviontech.org → 134.209.96.162</b> (DNS-only). Resend DKIM/SPF records live in the same zone. Root domain untouched.</p></div>
  <div class="panel"><h3>TLS &amp; ops</h3><p class="small">Caddy + Let's Encrypt auto-renew; UFW 22/80/443; key-only SSH; daily backup 03:15 UTC with host copy.</p></div>
</div>
<p class="small" style="margin-top:3mm">Redeploy from the laptop (after source changes):</p>
<div class="env">rsync -az --exclude .git --exclude node_modules --exclude .next --exclude .next-tunnel \\
  --exclude mobile --exclude docs --exclude qa --exclude dist --exclude storage \\
  --exclude 'data/app.db*' --exclude '*.pdf' \\
  -e "ssh -i ~/.ssh/renthub_do" ./ root@134.209.96.162:/opt/rent-hub/
ssh -i ~/.ssh/renthub_do root@134.209.96.162 \\
  'cd /opt/rent-hub/deploy/production && APP_DOMAIN=renthub.arviontech.org docker compose --env-file .env.production up -d --build web'</div>
</div>

<div class="section break">
<h2>3. Environment values on the host</h2>
<table>
  <tr><th>Variable</th><th>What it enables</th><th>State</th></tr>
  <tr><td class="mono">APP_URL</td><td>Public HTTPS origin for links, emails and OAuth</td><td><span class="badge ok">Set</span></td></tr>
  <tr><td class="mono">JWT_SECRET</td><td>Signing key for 7-day sessions</td><td><span class="badge ok">Set</span></td></tr>
  <tr><td class="mono">ADMIN_EMAIL / ADMIN_PASSWORD</td><td>Bootstrap admin check (existing admin never overwritten)</td><td><span class="badge ok">Set</span></td></tr>
  <tr><td class="mono">CORS_ORIGINS</td><td>Exact allowed browser origin</td><td><span class="badge ok">Set</span></td></tr>
  <tr><td class="mono">STRIPE_SECRET_KEY</td><td>Agent $8 Checkout</td><td><span class="badge pink">Test key</span> → live needed</td></tr>
  <tr><td class="mono">STRIPE_WEBHOOK_SECRET</td><td>Verify paid credit webhooks</td><td><span class="badge pink">Test secret</span> → live needed</td></tr>
  <tr><td class="mono">RESEND_API_KEY / EMAIL_FROM / EMAIL_REPLY_TO</td><td>Password reset and fee emails</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td class="mono">GOOGLE_OAUTH_CLIENT_ID / SECRET / REDIRECT_URI</td><td>Google web sign-in</td><td><span class="badge ok">Live</span></td></tr>
  <tr><td class="mono">TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM</td><td>Agent SMS fee notices</td><td><span class="badge pink">SID+token set; FROM missing</span></td></tr>
  <tr><td class="mono">FB_PAGE_ID / FB_PAGE_TOKEN</td><td>Facebook Page posting</td><td><span class="badge">Optional — unset</span></td></tr>
  <tr><td class="mono">IG_USER_ID / IG_ACCESS_TOKEN</td><td>Instagram publishing</td><td><span class="badge">Optional — unset</span></td></tr>
  <tr><td class="mono">RENT_HUB_API_BASE</td><td>Mobile release build variable</td><td><span class="badge pink">Mobile rebuild</span></td></tr>
</table>
<p class="tiny muted">Secrets live only in <span class="mono">/opt/rent-hub/deploy/production/.env.production</span> (0600 on the droplet) and a 0600 copy on the laptop. Never put real secrets in this PDF, chat or a repository.</p>
</div>

<div class="section">
<h2>4. Remaining integration steps</h2>
<div class="step"><div class="num">Stripe — live mode</div>
  <p>Developers → API keys → create/activate the live account, copy the live secret key. Add a live webhook endpoint at <span class="mono">https://renthub.arviontech.org/api/webhooks/stripe</span> for <span class="mono">checkout.session.completed</span> and <span class="mono">checkout.session.async_payment_succeeded</span>. Put both values in <span class="mono">.env.production</span>, restart <span class="mono">web</span>, run one real $8 charge and refund it.</p>
</div>
<div class="step"><div class="num">Twilio — sending number</div>
  <p>Add funds to the Twilio account and buy an SMS-enabled number (AU numbers are currently voice-only on this trial account; a US local SMS number is available). Set <span class="mono">TWILIO_FROM</span> in <span class="mono">.env.production</span>, restart <span class="mono">web</span>, confirm <span class="mono">/api/ready</span> shows <span class="mono">sms: configured</span>, and send one test notice to a verified number. Account SID + Auth Token are already set.</p>
</div>
<div class="step"><div class="num">Google — publish the app</div>
  <p>The OAuth client is live. To allow any Google user (not just owner/test users), add homepage, privacy-policy and terms URLs on the consent screen and click <b>Publish app</b> in Google Auth Platform → Audience. Needs real legal pages on the site.</p>
</div>
<div class="step"><div class="num">Meta — optional</div>
  <p>Facebook Page token with posting permission + Instagram Business/Creator account linked to the Page. Without them the share sheet remains the fallback. Facebook does not allow bulk-exporting the 71k audience; use the launch kit.</p>
</div>
<div class="step"><div class="num">Mobile — rebuild</div>
  <p>Set <span class="mono">RENT_HUB_API_BASE=https://renthub.arviontech.org</span>, rebuild and sign both apps, upload the IPA to TestFlight. Native Google sign-in additionally needs Android/iOS OAuth clients + the <span class="mono">google_sign_in</span> package.</p>
</div>
<div class="step"><div class="num">KYC — Didit (optional)</div>
  <p>Add <span class="mono">DIDIT_CLIENT_ID</span> and <span class="mono">DIDIT_CLIENT_SECRET</span> to enable automated biometric checks; until then submissions go to the admin-review queue (working live).</p>
</div>
</div>

<div class="section">
<h2>5. Verification before a real public launch</h2>
<table>
  <tr><th>Check</th><th>Pass condition</th><th>Live today</th></tr>
  <tr><td>Readiness</td><td><span class="mono">/api/ready</span> — database/uploads ok; Stripe, email, Google configured</td><td><span class="ok">PASS</span></td></tr>
  <tr><td>Admin integrations</td><td>Secure HQ → Integrations shows 7/11 ready</td><td><span class="ok">PASS</span></td></tr>
  <tr><td>CLI checks</td><td><span class="mono">BASE_URL=https://renthub.arviontech.org npm run verify:integrations</span></td><td><span class="ok">PASS</span></td></tr>
  <tr><td>All four roles</td><td>Tenant, landlord, agent and admin sign in and use their dashboard</td><td><span class="ok">PASS</span></td></tr>
  <tr><td>Agent checkout</td><td>$8 test payment → credit appears in Billing → listing published with Agent badge</td><td><span class="ok">PASS (test mode)</span></td></tr>
  <tr><td>Password reset</td><td>Email arrives; link works once; old password stops working</td><td><span class="ok">Email delivered; full replay via API suite</span></td></tr>
  <tr><td>Google</td><td>Button appears; account created/linked; admin not creatable</td><td><span class="ok">PASS</span></td></tr>
  <tr><td>KYC</td><td>Submit → admin approve → Verified badge + audit</td><td><span class="ok">PASS</span></td></tr>
  <tr><td>Backups</td><td>Daily timer active; one restore tested</td><td><span class="ok">Backup run verified; restore drill pending</span></td></tr>
  <tr><td>Mobile</td><td>Rebuilt app signs in against the public API</td><td><span class="badge pink">Android 1.2.0 built, signed & verified; iOS pending</span></td></tr>
  <tr><td>Security</td><td>Live authz/IDOR, uploads, injection, headers, TLS, host, mobile APK</td><td><span class="ok">PASS</span></td></tr>
</table>
</div>

<div class="section">
<h2>6. What to send and how to hand it over</h2>
<table>
  <tr><th>Item</th><th>What is needed</th><th>Where it goes</th></tr>
  <tr><td><strong>Stripe live</strong></td><td>Live secret key + live webhook signing secret</td><td><span class="mono">.env.production</span> on host (never chat)</td></tr>
  <tr><td><strong>Twilio</strong></td><td>Fund the account, buy a sending number → From number</td><td><span class="mono">TWILIO_FROM</span> in <span class="mono">.env.production</span></td></tr>
  <tr><td><strong>Meta</strong></td><td>Page ID/token, IG user ID/token (optional)</td><td><span class="mono">.env.production</span> on host</td></tr>
  <tr><td><strong>Didit</strong></td><td>Client ID + secret (optional)</td><td><span class="mono">.env.production</span> on host</td></tr>
  <tr><td><strong>Mobile</strong></td><td>Confirmation to rebuild/sign against the live API</td><td>—</td></tr>
  <tr><td><strong>Launch decisions</strong></td><td>Rotate demo accounts; add real privacy/terms pages; publish Google app</td><td>—</td></tr>
</table>
<div class="callout"><b>Handoff rule:</b> secrets go directly into <span class="mono">.env.production</span> on the host or a password manager. Do not paste them into Slack, email or this document. Rotate any key that was shared during setup.</div>
</div>
`;

async function render(filename, html) {
  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: "load" });
  await page.waitForTimeout(300);
  await page.pdf({
    path: path.join(OUT, filename),
    format: "A4",
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: `<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 16mm;">Rent Hub · Landlords &amp; Tenants Direct</div>`,
    footerTemplate: `<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 16mm;display:flex;justify-content:space-between;"><span>${date} · v1.2.0</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    margin: { top: "20mm", right: "16mm", bottom: "20mm", left: "16mm" },
  });
  await browser.close();
  console.log(`Wrote ${path.join(OUT, filename)} (${fs.statSync(path.join(OUT, filename)).size} bytes)`);
}

await render("RentHub-What-Is-Done.pdf", doc("What has been done", "Delivery summary", "A complete status of the production build: product, authentication, payments, moderation, advertising, mobile and verification evidence.", doneBody));
await render("RentHub-What-Is-Needed.pdf", doc("What is needed to go live", "External accounts and launch steps", "The exact external accounts, credentials and steps required to make app.renthub.de5.net publicly live — with priorities and verification.", neededBody));
