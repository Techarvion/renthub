// Security audit PDF from the live evidence captured on 14 Dec 2026.
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
const ROOT = process.cwd();
const logo = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, "public/brand/rent-hub-cover-web.jpg")).toString("base64")}`;
const OUT = path.join(ROOT, "docs/delivery/RentHub-Security-Audit.pdf");
const css = `
@page{size:A4;margin:18mm 16mm}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:Inter,"Segoe UI",Arial,sans-serif;font-size:10pt;line-height:1.5;color:#0B0B0C}
h1,h2,h3,p{margin:0}h1{font-family:Archivo,Inter,Arial,sans-serif;font-size:30pt;line-height:1.02;letter-spacing:-1.2pt;font-weight:900}
h2{font-family:Archivo,Inter,Arial,sans-serif;font-size:15pt;letter-spacing:-.4pt;font-weight:900;margin:0 0 4mm}
h3{font-size:11pt;font-weight:800;margin:0 0 1.5mm}p{color:#43434A}
.cover{min-height:250mm;display:flex;flex-direction:column;justify-content:space-between;page-break-after:always}
.brand{width:58mm;border-radius:3mm}.rule{height:1.2mm;background:#D6157F;width:22mm;border-radius:2mm;margin:7mm 0}
.eyebrow{font-size:7.5pt;font-weight:800;letter-spacing:1.6pt;text-transform:uppercase;color:#686870;margin-bottom:1.5mm}
.lead{font-size:13pt;color:#43434A;max-width:150mm;margin-top:5mm;line-height:1.55}
.url{font-family:"SFMono-Regular",Consolas,monospace;font-size:14pt;color:#A80E5C;font-weight:700;margin-top:7mm}
.meta{display:grid;grid-template-columns:1fr 1fr;gap:3mm 8mm;margin-top:10mm;border-top:.5pt solid #E9E7E2;padding-top:5mm;font-size:9pt;color:#43434A}.meta b{color:#0B0B0C}
.foot{font-size:8pt;color:#686870;border-top:.5pt solid #E9E7E2;padding-top:4mm}
.section{margin-bottom:8mm;page-break-inside:auto}.break{page-break-before:always}
table{width:100%;border-collapse:collapse;margin:2mm 0;font-size:8.6pt}th{text-align:left;font-size:7pt;letter-spacing:.8pt;text-transform:uppercase;color:#686870;border-bottom:.6pt solid #0B0B0C;padding:2.2mm 2mm}td{border-bottom:.4pt solid #E9E7E2;padding:2mm 2mm;vertical-align:top;color:#43434A}tr{page-break-inside:avoid}td strong{color:#0B0B0C}
.code{font-family:"SFMono-Regular",Consolas,monospace;font-size:8pt;color:#0B0B0C}
.badge{display:inline-block;border-radius:10mm;padding:.7mm 2.2mm;font-size:7pt;font-weight:800;background:#E7F6F0;color:#06704E;white-space:nowrap}
.badge.warn{background:#FBF2E2;color:#6b4300}.badge.no{background:#FDECEC;color:#C62E35}
.panel{background:#F6F5F2;border:.5pt solid #E9E7E2;border-radius:3mm;padding:5mm;margin:3mm 0}
.panel.green{background:#E7F6F0;border-color:#B9E7D6}.panel.warn{background:#FDECEC;border-color:#F2B8BB}.panel.pink{background:#FFE4F3;border-color:#F4B7D7}
ul{margin:2mm 0 0 4mm;padding:0}li{margin:0 0 1.3mm;color:#43434A}li::marker{color:#D6157F}
.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:3mm;margin:4mm 0}
.card{border:.5pt solid #E9E7E2;border-radius:3mm;padding:4mm;background:#fff}
.card .n{font-family:Archivo,Inter,Arial,sans-serif;font-size:20pt;font-weight:900;letter-spacing:-.7pt;line-height:1}
.card .l{font-size:8pt;color:#686870;margin-top:2mm}
`;
const rows = (arr) => arr.map(([area, status, notes]) => `<tr><td><strong>${area}</strong></td><td><span class="badge${status === "PASS" ? "" : " warn"}">${status}</span></td><td>${notes}</td></tr>`).join("");
const res = [
  ["Authentication & sessions", "PASS", "scrypt hashes; HttpOnly+Secure+SameSite=Lax cookies; CSRF double-submit; logout revocation; suspended-account block; login/forgot-password rate limits (429); timing-safe unknown emails; audit log"],
  ["Authorization / IDOR", "PASS", "admin APIs 401 anonymous / 403 tenant & agent; conversation messages and inspections participant-only; notifications per user; non-admin cannot patch users or approve KYC"],
  ["JWT / token tampering", "PASS", "modified <span class='code'>role</span> claim → 401; <span class='code'>alg=none</span> → 401; garbage token → 401"],
  ["CSRF & CORS", "PASS", "cookie write without <span class='code'>X-CSRF-Token</span> → 403; unknown origins rejected on preflight & GET"],
  ["Injection / XSS", "PASS", "HTML/SVG in messages sanitised (no <span class='code'>&lt;script&gt;</span>/<span class='code'>onerror</span>); search never reflects raw HTML; SQLi probe normal JSON; operator-object login rejected"],
  ["Uploads", "PASS", "HTML, PHP, SVG and bad-magic images rejected; anonymous upload 401; traversal blocked; served with nosniff + DENY"],
  ["Payments / webhooks", "PASS", "Stripe Checkout (test mode) verified; signed webhook valid→200 / forged→400; paid only on <span class='code'>payment_status=paid</span>; only pending credits touched; legacy add-ons hidden outside sandbox"],
  ["Secrets / PII leakage", "PASS", "no secrets in <span class='code'>/api/ready</span>, health, public payloads, HTML, error bodies, repo, git history, PDFs or APK; <span class='code'>.env</span>/<span class='code'>.git</span>/DB/package.json/source maps 404; security.txt served"],
  ["Transport & headers", "PASS", "HTTP→HTTPS; TLS 1.2/1.3 only; HSTS preload; CSP without unsafe-eval with frame-ancestors none; nosniff; X-Frame-Options DENY; Referrer-Policy; Permissions-Policy; Server/X-Powered-By hidden"],
  ["Email authentication", "PASS", "Resend DKIM TXT + SPF CNAMEs verified; DMARC p=none on _dmarc.renthub.arviontech.org; reset email delivered to Gmail"],
  ["Host hardening", "PASS", "UFW 22/80/443 only; key-only SSH (prohibit-password, no password/kbd-interactive, MaxAuthTries 3, no X11/agent forwarding); unattended-upgrades active; OS updates applied (0 pending); web container no-new-privileges + cap_drop ALL as uid 1001; Caddy no-new-privileges; env 0600; backups 0700/0600; backup timer active"],
  ["Android app (1.1.5)", "PASS", "release-signed (CN=Rent Hub, O=Arvion Technology); usesCleartextTraffic=false; allowBackup=false; not debuggable; only https://renthub.arviontech.org embedded; no keys/tokens/demo passwords in APK; Keychain/Keystore secure storage; legacy paid add-ons gated by capabilities"],
  ["Marketing site", "PASS", "CSP + referrer meta; clickjacking frame-busting; all target=_blank have rel=noopener; no secrets/forms. Residual: GitHub Pages cannot send X-Frame-Options/HSTS headers"],
  ["Repository hygiene", "PASS", ".env.production untracked 0600; pattern scan of tracked files, git history and PDFs shows only placeholder examples; screenshots/demo data only"],
];
const residual = [
  ["P0", "Stripe test keys in use", "Swap to live keys + live webhook secret; run one real $8 charge and refund it. Legacy featured/boost/agent-badge paid actions are hidden in Stripe mode — move them to Stripe Checkout before selling."],
  ["P0", "Demo accounts & passwords published", "Rotate/remove *@ltd.demo accounts and change the admin password; do not publish the review access PDF."],
  ["P0", "Twilio auth token shared during setup", "Rotate the Auth Token (and delete the unused API key secret); add a sending number to enable SMS."],
  ["P1", "Google OAuth app", "Published (In production) with privacy/terms URLs on arviontech.org; Android OAuth client registered. Re-check branding if domain/name changes."],
  ["P1", "iOS build is 1.1.1", "Rebuild + sign on macOS with API_BASE=https://renthub.arviontech.org; add an iOS OAuth client + URL scheme for Google Sign-In and Stripe merchant setup."],
  ["P1", "Operator secrets on laptop", "~/.config/renthub-prod.env, renthub-google-oauth-client.json, renthub-do.token are 0600 — delete the DO token and OAuth JSON when no longer needed."],
  ["P2", "Marketing site headers", "GitHub Pages cannot set HSTS/XFO; static content only. Front with Cloudflare later if required."],
  ["P2", "CSP uses 'unsafe-inline'", "Needed for Next hydration + inline styles; no unsafe-eval. Move to nonce/hash CSP later if desired."],
  ["P2", "Restore drill", "Backups are integrity-checked + sha256 daily; run one full restore into a scratch volume and record it."],
  ["P3", "Monitoring / fail2ban", "UFW + key-only SSH is the current control; add fail2ban or Cloudflare WAF as traffic grows."],
  ["P3", "Per-IP rate limit", "In-process limiter suitable for a single droplet; move to Redis if horizontally scaled."],
];
const html = `<!doctype html><html><head><meta charset="utf-8"><title>Rent Hub — Security Audit</title><style>${css}</style></head><body>
<div class="cover"><div>
  <img class="brand" src="${logo}" alt="Rent Hub"><div class="rule"></div>
  <div class="eyebrow">Security audit · live deployment</div>
  <h1>Hardened and verified, end to end.</h1>
  <p class="lead">Independent checks of the live web app, API, Android app, hosting and marketing site: authentication, authorization, uploads, payments, secrets, transport, email authentication, container and host hardening.</p>
  <div class="url">https://renthub.arviontech.org/</div>
  <div class="meta"><div><b>Audit date</b>15 December 2026</div><div><b>Host</b>DigitalOcean renthub-prod · 134.209.96.162 · SGP1</div><div><b>Checks run</b>120 automated probes (105 core + 15 mobile Google/payments) + host/TLS/site/mobile review</div><div><b>Result</b>120 passed, 0 failed; 11 residual recommendations</div></div>
</div><div class="foot">Rent Hub is a trading name of Landlords &amp; Tenants Direct · Sydney, NSW<br>This document contains no secrets or live credentials. Do not publish the separate review-access PDF.</div></div>

<div class="section">
<div class="cards">
  <div class="card"><div class="n">49</div><div class="l">live security checks passed</div></div>
  <div class="card"><div class="n">56</div><div class="l">deep IDOR / upload / token / injection checks passed</div></div>
  <div class="card"><div class="n">0</div><div class="l">failed checks</div></div>
  <div class="card"><div class="n">0</div><div class="l">secret values found in app, repo, PDFs or APK</div></div>
</div>
<div class="panel green"><b>Bottom line:</b> the live deployment passed every automated security probe and the host, transport, email-authentication, container and mobile checks. Nothing sensitive is exposed by the app, the repository, the delivery PDFs or the Android build. The remaining items are account/funding decisions (Stripe live keys, Twilio number, Google publish, iOS rebuild, demo-password rotation) plus optional hardening.</div>
</div>

<div class="section"><h2>1. Findings overview</h2>
<table><tr><th>Area</th><th>Result</th><th>Evidence</th></tr>${rows(res)}</table>
</div>

<div class="section break"><h2>2. Defects found and fixed during this pass</h2>
<ul>
  <li><b>Stripe webhook signature parser</b> crashed on an unknown signature-header field. Rewritten to handle arbitrary keys, multiple <span class="code">v1</span> values and timing-safe comparison; forged signatures now return 400.</li>
  <li><b>Webhook paid condition</b> tightened — a completed-but-unpaid async checkout can no longer mark a credit paid; only <span class="code">payment_status=paid</span> does.</li>
  <li><b>Google sign-up</b> now stores <span class="code">google_sub</span>, <span class="code">email_verified_at</span>, <span class="code">last_login_at</span> and writes audit entries.</li>
  <li><b>Caddy hardening</b>: nosniff, DENY framing, Referrer-Policy, Permissions-Policy, hidden Server/X-Powered-By, JSON logs.</li>
  <li><b>Docker hardening</b>: web container <span class="code">no-new-privileges</span> + <span class="code">cap_drop: ALL</span>; Caddy <span class="code">no-new-privileges</span>; log rotation.</li>
  <li><b>SSH / OS</b>: key-only root (<span class="code">prohibit-password</span>), MaxAuthTries 3, no X11/agent forwarding; applied all OS updates and rebooted; 0 pending.</li>
  <li><b>DMARC</b> added for the sending subdomain; backup directory/files tightened to 0700/0600.</li>
  <li><b>Marketing site</b>: CSP + referrer meta tags and clickjacking frame-busting.</li>
  <li><b>Mobile</b>: removed <span class="code">renthub.example</span> placeholders; terms opens the real page; share fallback uses the live domain; cleartext traffic disabled; backup disabled; legacy paid add-ons hidden in Stripe mode; agent renewal explains credit requirement and opens pricing.</li>
  <li><b>Review database</b>: removed 39 QA listings, 29 sandbox payments, 2 QA users and temporary probe rows.</li>
</ul>
<div class="panel"><b>Evidence files:</b> <span class="code">qa/evidence/security/live-security-check.txt</span> (49/49), <span class="code">qa/evidence/security/live-security-deep.txt</span> (56/56), <span class="code">qa/evidence/security/live-hardening-server.txt</span>, <span class="code">qa/evidence/mobile/</span>.</div>
</div>

<div class="section"><h2>3. Residual risks &amp; recommendations</h2>
<table><tr><th>Priority</th><th>Item</th><th>Recommendation</th></tr>${residual.map(([p,i,r]) => `<tr><td><span class="badge ${p === "P0" ? "no" : p === "P1" ? "warn" : ""}">${p}</span></td><td><strong>${i}</strong></td><td>${r}</td></tr>`).join("")}</table>
</div>

<div class="section break"><h2>4. Reproduce the checks</h2>
<div class="panel"><div class="code">cd /home/logic/tenant<br>BASE_URL=https://renthub.arviontech.org node qa/scripts/live-security-check.mjs<br>BASE_URL=https://renthub.arviontech.org node qa/scripts/live-security-deep.mjs<br>BASE_URL=https://renthub.arviontech.org npm run -s verify:integrations</div></div>
<p style="margin-top:3mm">Full written audit with host, TLS, DNS/email, website and mobile details: <span class="code">docs/SECURITY_AUDIT.md</span>. Mobile Google/payments probes: <span class="code">qa/evidence/security/mobile-google-payments-security.txt</span>. Host + TLS evidence: <span class="code">qa/evidence/security/live-hardening-server.txt</span>. Android manifest/secrets scan: <span class="code">qa/evidence/mobile/android-1.1.5-build.txt</span>.</p>
<div class="panel pink" style="margin-top:4mm"><b>Handling rule:</b> review credentials are demo-only and published separately in the review-access pack. Rotate every demo password before a public launch. Never place live provider secrets in chat, email, documents or the repository — they belong only in the 0600 production env on the host.</div>
</div>
</body></html>`;
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.waitForTimeout(300);
await page.pdf({ path: OUT, format: "A4", printBackground: true, displayHeaderFooter: true,
  headerTemplate: `<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 16mm">Rent Hub · Security audit</div>`,
  footerTemplate: `<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>15 December 2026</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  margin: { top: "20mm", right: "16mm", bottom: "20mm", left: "16mm" } });
await browser.close();
console.log("wrote", OUT, fs.statSync(OUT).size);
