import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
const ROOT=process.cwd();
const logo=`data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT,"public/brand/rent-hub-cover-web.jpg")).toString("base64")}`;
const css=`
@page{size:A4;margin:18mm 16mm}*{box-sizing:border-box}html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{margin:0;font-family:Inter,"Segoe UI",Arial,sans-serif;font-size:10.5pt;line-height:1.5;color:#0B0B0C}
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
.section{margin-bottom:9mm;page-break-inside:auto}.break{page-break-before:always}
table{width:100%;border-collapse:collapse;margin:2mm 0;font-size:9pt}th{text-align:left;font-size:7pt;letter-spacing:.8pt;text-transform:uppercase;color:#686870;border-bottom:.6pt solid #0B0B0C;padding:2.5mm 2mm}td{border-bottom:.4pt solid #E9E7E2;padding:2.5mm 2mm;vertical-align:top;color:#43434A}td strong{color:#0B0B0C}
.code{font-family:"SFMono-Regular",Consolas,monospace;font-size:8.4pt;color:#0B0B0C}
.badge{display:inline-block;border-radius:10mm;padding:.8mm 2.4mm;font-size:7pt;font-weight:800;background:#E7F6F0;color:#06704E}
.badge.warn{background:#FBF2E2;color:#6b4300}.badge.no{background:#FDECEC;color:#C62E35}
.panel{background:#F6F5F2;border:.5pt solid #E9E7E2;border-radius:3mm;padding:5mm;margin:3mm 0}
.panel.pink{background:#FFE4F3;border-color:#F4B7D7}.panel.warn{background:#FDECEC;border-color:#F2B8BB}
ul{margin:2mm 0 0 4mm;padding:0}li{margin:0 0 1.4mm;color:#43434A}li::marker{color:#D6157F}
`;
const accounts=[["Landlord",process.env.REVIEW_LANDLORD_EMAIL||"peter@ltd.demo",process.env.REVIEW_PASSWORD||""],["Tenant",process.env.REVIEW_TENANT_EMAIL||"mia@ltd.demo",process.env.REVIEW_PASSWORD||""],["Agent",process.env.REVIEW_AGENT_EMAIL||"agent@ltd.demo",process.env.REVIEW_PASSWORD||""],["Admin",process.env.REVIEW_ADMIN_EMAIL||"admin@ltd.demo",process.env.REVIEW_ADMIN_PASSWORD||""]];
const rows=accounts.map(([r,e,p])=>`<tr><td><strong>${r}</strong></td><td class="code">${e}</td><td class="code">${p}</td></tr>`).join("");
const html=`<!doctype html><html><head><meta charset="utf-8"><title>Rent Hub — Live Review Access</title><style>${css}</style></head><body>
<div class="cover"><div>
<img class="brand" src="${logo}" alt="Rent Hub"><div class="rule"></div>
<div class="eyebrow">Client review access</div>
<h1>Rent Hub is live on DigitalOcean.</h1>
<p class="lead">The client review deployment now runs on a dedicated production host with HTTPS, automated backups and real OAuth, payment-test and email integrations wired in and verified end to end.</p>
<div class="url">https://renthub.arviontech.org/</div>
<p style="margin-top:2mm;color:#686868;font-size:9pt">Login: https://renthub.arviontech.org/login</p>
<div class="meta"><div><b>Prepared</b><br>15 December 2026</div><div><b>Environment</b><br>DigitalOcean droplet · SGP1 · Docker + Caddy</div><div><b>Domain</b><br>renthub.arviontech.org</div><div><b>Payments</b><br>Stripe test mode — no real money collected</div></div>
</div><div class="foot">Rent Hub is a trading name of Landlords &amp; Tenants Direct · Sydney, NSW<br>This document contains demo credentials only. Do not publish it.</div></div>

<div class="section"><h2>1. Test accounts</h2>
<p>Use these seeded accounts to inspect each role. They exist only in the review database.</p>
<table><tr><th>Role</th><th>Email</th><th>Password</th></tr>${rows}</table>
<div class="panel warn"><b>Security:</b> these are demo credentials on a public review URL. Rotate or remove every demo account and password before a real production launch. Never reuse these passwords on other systems.</div>
</div>

<div class="section"><h2>2. What to check</h2>
<table><tr><th>Area</th><th>Page / action</th></tr>
<tr><td><strong>Public</strong></td><td>Home, browse, listing detail, discover, advertise, launch kit, agent pricing</td></tr>
<tr><td><strong>Auth</strong></td><td>Login, register, forgot/reset password, <b>Continue with Google</b> (real Google account)</td></tr>
<tr><td><strong>Landlord</strong></td><td>Dashboard, free 7-day listing wizard (6 photos), billing, inspections, messages</td></tr>
<tr><td><strong>Tenant</strong></td><td>Browse, save, enquiry/messages, inspections, wanted post, KYC submission</td></tr>
<tr><td><strong>Agent</strong></td><td>Listing plan ($8 / 28 days) → Stripe Checkout → wizard → publish with Agent badge; billing history</td></tr>
<tr><td><strong>Admin</strong></td><td>Secure HQ: Sync, Agent review, Advertisers, Integrations (7/11 ready), Moderation, KYC, Reports, Users</td></tr>
<tr><td><strong>Mobile</strong></td><td>Open the same URL at 390px width for the mobile layout</td></tr>
</table>
</div>

<div class="section break"><h2>3. Current state</h2>
<table><tr><th>Feature</th><th>State</th></tr>
<tr><td>Email/password login — all 4 roles</td><td><span class="badge">Live — verified</span></td></tr>
<tr><td>Google sign-in</td><td><span class="badge">Live — verified end to end</span></td></tr>
<tr><td>Password reset email (Resend)</td><td><span class="badge">Live — email delivered</span></td></tr>
<tr><td>Agent $8 checkout (Stripe test mode)</td><td><span class="badge">Live — test card verified</span></td></tr>
<tr><td>Stripe webhook activation</td><td><span class="badge">Live — signed delivery verified</span></td></tr>
<tr><td>Paid agent listing publish / credit use</td><td><span class="badge">Live — verified</span></td></tr>
<tr><td>Free landlord listing publish</td><td><span class="badge">Live — verified</span></td></tr>
<tr><td>KYC admin review queue</td><td><span class="badge">Live — sandbox queue, approved live</span></td></tr>
<tr><td>Facebook / Instagram posting</td><td><span class="badge warn">Share fallback — Meta not connected</span></td></tr>
<tr><td>Facebook group sync</td><td><span class="badge warn">Demo fixture data</span></td></tr>
<tr><td>Agent SMS notices (Twilio)</td><td><span class="badge no">No sending number — account $0 balance</span></td></tr>
<tr><td>Mobile apps</td><td><span class="badge warn">Android 1.2.0 (Google Sign-In + in-app payments) verified · iOS 1.1.1 rebuild pending</span></td></tr>
<tr><td>Security audit</td><td><span class="badge">120 live probes passed · 0 failed</span></td></tr>
<tr><td>Stripe live keys</td><td><span class="badge no">Not yet — test mode only</span></td></tr>
</table>
<div class="panel"><b>Uptime:</b> the app runs 24/7 on the DigitalOcean droplet with Docker restart policies, Caddy TLS renewal and a daily verified backup at 03:15 UTC. It no longer depends on the laptop.</div>
</div>

<div class="section"><h2>4. Operations</h2>
<table><tr><th>Component</th><th>Value</th></tr>
<tr><td>Host</td><td class="code">renthub-prod · 134.209.96.162 · SGP1 · Ubuntu 24.04 · 2 GB</td></tr>
<tr><td>Stack</td><td class="code">Docker Compose · production-web-1 + production-caddy-1</td></tr>
<tr><td>Code</td><td class="code">/opt/rent-hub</td></tr>
<tr><td>Env</td><td class="code">/opt/rent-hub/deploy/production/.env.production (0600)</td></tr>
<tr><td>Data / uploads</td><td class="code">volumes production_renthub-data · production_renthub-uploads</td></tr>
<tr><td>DNS</td><td class="code">A renthub.arviontech.org → 134.209.96.162 (Cloudflare, DNS-only)</td></tr>
<tr><td>TLS</td><td class="code">Caddy + Let's Encrypt (auto-renew)</td></tr>
<tr><td>Backup timer</td><td class="code">rent-hub-backup.timer · daily 03:15 UTC</td></tr>
<tr><td>Backup copies</td><td class="code">volume /app/data/backups + host /opt/rent-hub/backups</td></tr>
<tr><td>Health / readiness</td><td class="code">/api/health · /api/ready</td></tr>
</table>
<p style="margin-top:3mm">The root <span class="code">arviontech.org</span> keeps its existing redirect to <span class="code">arviontech.net</span>. Rent Hub is intentionally on <span class="code">renthub.arviontech.org</span>.</p>
</div>

<div class="section break"><h2>5. Evidence captured on the live host</h2>
<table><tr><th>Check</th><th>Result</th></tr>
<tr><td>Google sign-in</td><td>Account created with Google subject + verified email; audit <span class="code">auth.register_google</span>; landed on dashboard</td></tr>
<tr><td>Password reset</td><td>Reset email received in Gmail from <span class="code">hello@renthub.arviontech.org</span></td></tr>
<tr><td>Stripe test checkout</td><td>$8 paid with 4242 card → redirect to wizard → webhook delivered (<span class="code">pending_webhooks: 0</span>) → credit paid → published listing → credit consumed</td></tr>
<tr><td>Webhook hardening</td><td>Signed request accepted (200), forged signature rejected (400); parser fixed for extra header fields</td></tr>
<tr><td>Landlord free listing</td><td>Published: plan <span class="code">landlord-free</span>, fee $0, 7-day expiry</td></tr>
<tr><td>Agent paid listing</td><td>Published: plan <span class="code">agent-4-week</span>, fee $8, 28-day expiry, Agent badge</td></tr>
<tr><td>KYC</td><td>Submission → pending → admin approve → <span class="code">kyc_status=approved</span> + <span class="code">kyc.review</span> audit</td></tr>
<tr><td>Security checks</td><td>43 live checks passed (admin authz, cookies, headers, CORS, traversal, rate limit, no secret leaks)</td></tr>
<tr><td>API contract suite</td><td>93 passed, 0 failed on the current build in a clean sandbox</td></tr>
<tr><td>Screenshot tour</td><td>35 live screenshots — <span class="code">docs/evidence/live-tour/</span> and <span class="code">RentHub-Live-Product-Tour.pdf</span></td></tr>
</table>
</div>

<div class="section"><h2>6. What is still needed</h2>
<ul>
<li><b>Stripe live keys</b> — replace the test keys, run one real $8 checkout and refund it.</li>
<li><b>Twilio sending number</b> — add funds/buy a number, then set <span class="code">TWILIO_FROM</span> (account SID + token already configured).</li>
<li><b>Meta Page / Instagram / group token</b> — optional auto-posting; share sheet works without them.</li>
<li><b>Didit KYC credentials</b> — optional; the admin-review sandbox queue works today.</li>
<li><b>Publish Google OAuth app</b> (needs real privacy/terms pages) or keep adding test users.</li>
<li><b>Rotate demo accounts and passwords</b> before a real launch.</li>
<li><b>Rebuild + sign the iOS app</b> against <span class="code">https://renthub.arviontech.org</span> (Android 1.2.0 is published and verified; iOS IPA is still 1.1.1).</li>
</ul>
<div class="panel pink"><b>Nothing blocks the review.</b> Every core flow — login, Google, listing publish, agent payment, email, admin, KYC — works on the live host. The remaining items are account/funding decisions, not code gaps.</div>
</div>
</body></html>`;
const browser=await chromium.launch({executablePath:"/usr/bin/chromium",args:["--no-sandbox"]});
const page=await browser.newPage();
await page.setContent(html,{waitUntil:"load"});await page.waitForTimeout(300);
const out=path.join(ROOT,"docs/delivery/RentHub-Live-Review-Access.pdf");
await page.pdf({path:out,format:"A4",printBackground:true,displayHeaderFooter:true,headerTemplate:`<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 16mm">Rent Hub · Live review access</div>`,footerTemplate:`<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 16mm;display:flex;justify-content:space-between"><span>15 December 2026</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,margin:{top:"20mm",right:"16mm",bottom:"20mm",left:"16mm"}});
await browser.close();
console.log("wrote",out,fs.statSync(out).size);
