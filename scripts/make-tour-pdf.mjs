// Live product tour PDF: every screenshot captured on the production host.
// Source images: docs/evidence/live-tour/*.png (captured 14 Dec 2026).
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const ROOT = process.cwd();
const DIR = path.join(ROOT, "docs/evidence/live-tour");
const OUT = path.join(ROOT, "docs/delivery/RentHub-Live-Product-Tour.pdf");
const logo = `data:image/jpeg;base64,${fs.readFileSync(path.join(ROOT, "public/brand/rent-hub-cover-web.jpg")).toString("base64")}`;

const TITLES = {
  "01-home": "Home — public marketplace",
  "02-browse": "Browse rentals",
  "03-discover": "Discover / tenant notices",
  "04-pricing-agent": "Agent pricing ($8 / 28 days)",
  "05-promote": "Launch kit (/promote)",
  "06-advertise": "Local services advertising (/advertise)",
  "07-login": "Login — email/password + Continue with Google",
  "08-register": "Create account",
  "09-forgot-password": "Forgot password (Resend email live)",
  "10-listing-agent-paid": "Paid agent listing — Agent badge, 28-day plan",
  "11-listing-landlord-free": "Free landlord listing — 7-day plan",
  "12-listing-demo": "Demo landlord listing",
  "20-landlord-dashboard": "Landlord dashboard",
  "21-new-listing-wizard": "New listing wizard — photos step",
  "22-landlord-billing": "Landlord billing",
  "23-landlord-inspections": "Landlord inspections",
  "24-landlord-messages": "Landlord messages",
  "30-tenant-dashboard": "Tenant dashboard",
  "31-tenant-post-wanted": "Tenant wanted post",
  "32-tenant-inspections": "Tenant inspections",
  "33-tenant-billing": "Tenant billing",
  "40-agent-dashboard": "Agent dashboard",
  "41-agent-billing": "Agent billing — $8 Stripe test payments + passes",
  "42-agent-edit-listing": "Agent listing editor",
  "43-agent-pricing-signedin": "Agent pricing while signed in",
  "50-admin-sync": "Admin console — Facebook group sync queue",
  "51-admin-agent-review": "Admin — Agent review",
  "52-admin-advertisers": "Admin — Advertisers",
  "53-admin-integrations": "Admin — Integration readiness (7/11 ready)",
  "54-admin-moderation": "Admin — Moderation",
  "55-admin-kyc": "Admin — KYC review queue",
  "56-admin-reports": "Admin — Reports",
  "57-admin-users": "Admin — Users",
};
const files = fs.readdirSync(DIR).filter(f => f.endsWith(".png")).sort();
const items = files.map(f => {
  const key = f.replace(/\.png$/, "");
  const b64 = fs.readFileSync(path.join(DIR, f)).toString("base64");
  return { key, title: TITLES[key] || key, b64 };
});

const MOBILE_DIR = path.join(ROOT, "docs/evidence/mobile");
const SITE_DIR = path.join(ROOT, "docs/evidence/site");
const MOBILE_TITLES = {
  "03-mobile-home-tenant-live": "Mobile · tenant home (live API)",
  "04-mobile-browse-live": "Mobile · browse (13 live homes)",
  "05-mobile-listing-detail-live": "Mobile · listing detail",
  "06-mobile-listing-detail-agent": "Mobile · agent contact, safety, inspections",
  "07-mobile-inspection-booked": "Mobile · inspection booked",
  "09-mobile-chat-sent": "Mobile · chat with agent (sent)",
  "10-mobile-profile-verified": "Mobile · profile — KYC Verified",
  "12-mobile-agent-home-live": "Mobile · agent home",
  "13-mobile-agent-profile": "Mobile · agent profile + dashboard entry",
  "16-mobile-profile-1.2.0": "Mobile 1.2.0 · profile (terms, version)",
  "17-mobile-login-google-1.2.0": "Mobile 1.2.0 · Continue with Google",
  "18-mobile-google-native-flow": "Mobile · native Google credential flow",
  "19-mobile-payment-sheet-opened": "Mobile · Stripe PaymentSheet for Featured badge",
  "20-mobile-payment-card-filled": "Mobile · test card entered in PaymentSheet",
  "21-mobile-payment-processing": "Mobile · payment processing",
  "22-mobile-dashboard-addons-1.2.0": "Mobile 1.2.0 · agent add-ons menu",
  "24-agent-sees-inspection-booked": "Booking shows for the agent — Confirmed · with Mia",
  "25-tenant-sees-inspection-booked": "Booking shows for the tenant — Confirmed · with Angela",
};
const mobileItems = Object.entries(MOBILE_TITLES).map(([k, title]) => {
  const f = path.join(MOBILE_DIR, k + ".png");
  return fs.existsSync(f) ? { key: k, title, b64: fs.readFileSync(f).toString("base64") } : null;
}).filter(Boolean);
const SITE_TITLES = {
  "01-site-home": "Website · home with Open the web app",
  "02-site-support": "Website · support & web app FAQ",
  "03-site-privacy": "Website · privacy policy",
  "04-site-terms": "Website · terms of use",
  "05-site-startup": "Website · about / startup",
};
const siteItems = Object.entries(SITE_TITLES).map(([k, title]) => {
  const f = path.join(SITE_DIR, k + ".png");
  return fs.existsSync(f) ? { key: k, title, b64: fs.readFileSync(f).toString("base64") } : null;
}).filter(Boolean);

console.log("web screenshots:", items.length, "mobile:", mobileItems.length, "site:", siteItems.length);

const css = `
@page { size: A4 landscape; margin: 12mm 12mm 12mm 12mm; }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin:0; font-family: Inter, "Segoe UI", Arial, sans-serif; color:#0B0B0C; }
.cover { height: 180mm; display:flex; flex-direction:column; justify-content:space-between; page-break-after:always; padding:10mm 6mm; }
.brand { width:70mm; border-radius:3mm; }
.rule { height:1.3mm; background:#D6157F; width:26mm; border-radius:2mm; margin:8mm 0; }
.eyebrow { font-size:8pt; font-weight:800; letter-spacing:1.8pt; text-transform:uppercase; color:#686870; margin-bottom:2mm; }
h1 { font-family: Archivo, Inter, Arial, sans-serif; font-size:36pt; line-height:1.02; letter-spacing:-1.4pt; font-weight:900; margin:0; }
.lead { font-size:13pt; color:#43434A; max-width:180mm; margin-top:6mm; line-height:1.55; }
.url { font-family:"SFMono-Regular",Consolas,monospace; font-size:15pt; color:#A80E5C; font-weight:700; margin-top:8mm; }
.meta { display:grid; grid-template-columns:repeat(3,1fr); gap:4mm 10mm; border-top:.5pt solid #E9E7E2; padding-top:6mm; font-size:9.5pt; color:#43434A; }
.meta b { color:#0B0B0C; display:block; }
.foot { font-size:8pt; color:#686870; border-top:.5pt solid #E9E7E2; padding-top:4mm; }
.page { page-break-after: always; }
.page:last-child { page-break-after: auto; }
.shot-head { display:flex; justify-content:space-between; align-items:baseline; border-bottom:.6pt solid #0B0B0C; padding-bottom:2.5mm; margin-bottom:4mm; }
.shot-head .n { font-family: Archivo, Inter, Arial, sans-serif; font-weight:900; font-size:17pt; letter-spacing:-.5pt; }
.shot-head .k { font-family:"SFMono-Regular",Consolas,monospace; font-size:8pt; color:#686870; }
.shot { width:100%; border:.5pt solid #E9E7E2; border-radius:2.5mm; display:block; max-height:162mm; object-fit:contain; object-position:top center; background:#F6F5F2; }
.cap { font-size:8.5pt; color:#686870; margin-top:3mm; }
.section-title { page-break-before:always; padding-top:18mm; }
.section-title h2 { font-family: Archivo, Inter, Arial, sans-serif; font-size:26pt; letter-spacing:-.8pt; font-weight:900; margin:0 0 4mm; }
.section-title p { font-size:11pt; color:#43434A; max-width:190mm; }
.grid { display:grid; grid-template-columns:1fr 1fr; gap:5mm; }
.grid img { width:100%; border:.5pt solid #E9E7E2; border-radius:2mm; }
.grid .g-cap { font-size:7.5pt; color:#686870; margin-top:1.2mm; }
.mgrid { display:grid; grid-template-columns:1fr 1fr; gap:6mm; align-items:start; }
.mcard { text-align:center; }
.mcard img { max-height:142mm; max-width:100%; border:.5pt solid #E9E7E2; border-radius:2.5mm; background:#F6F5F2; }
.mcard .m-cap { font-size:8pt; color:#43434A; margin-top:2mm; font-weight:700; }
.section-title { page-break-before:always; padding-top:10mm; }
.section-title h2 { font-family: Archivo, Inter, Arial, sans-serif; font-size:26pt; letter-spacing:-.8pt; font-weight:900; margin:0 0 3mm; }
.section-title p { font-size:10.5pt; color:#43434A; max-width:200mm; }
`;
function chunk(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }
const imgs = items.map((it, i) => `
<div class="page">
  <div class="shot-head"><div class="n">${it.title}</div><div class="k">${it.key}.png · live 14 Dec 2026</div></div>
  <img class="shot" src="data:image/png;base64,${it.b64}" alt="${it.title}">
  <div class="cap">Captured on https://renthub.arviontech.org (DigitalOcean production host, demo data).</div>
</div>`).join("\n");

const html = `<!doctype html><html><head><meta charset="utf-8"><title>Rent Hub — Live Product Tour</title><style>${css}</style></head><body>
<div class="cover"><div>
  <img class="brand" src="${logo}" alt="Rent Hub"><div class="rule"></div>
  <div class="eyebrow">Live product tour</div>
  <h1>Every screen, captured live.</h1>
  <p class="lead">${items.length} screenshots taken on the production host: the public marketplace, authentication with Google, the landlord, tenant, agent and admin dashboards, the paid Stripe checkout flow, KYC review and the integration readiness panel.</p>
  <div class="url">https://renthub.arviontech.org/</div>
  <div class="meta">
    <div><b>Prepared</b>14 December 2026</div>
    <div><b>Host</b>DigitalOcean · renthub-prod · SGP1</div>
    <div><b>Stack</b>Next.js 15 · Docker Compose · Caddy TLS</div>
  </div>
</div><div class="foot">Rent Hub is a trading name of Landlords &amp; Tenants Direct · Sydney, NSW · Demo data / Stripe test mode · Do not publish this document.</div></div>
${imgs}

<div class="section-title"><h2>Mobile app — live API</h2><p>Android 1.2.0, release-signed, pointed at https://renthub.arviontech.org. Captured on an Android 15 emulator against the live production host: tenant login, browse, listing detail, inspection booking (shown on both sides), chat, KYC-verified profile, agent dashboard, Continue with Google, and native Stripe PaymentSheet purchases for the Featured badge and Agent badge.</p></div>
${chunk(mobileItems, 2).map(pair => `<div class="page"><div class="mgrid">${pair.map(it => `<div class="mcard"><img src="data:image/png;base64,${it.b64}" alt="${it.title}"><div class="m-cap">${it.title}</div></div>`).join("")}</div></div>`).join("\n")}
<div class="section-title"><h2>Marketing website — renthub.de5.net</h2><p>Static site with “Open the web app” links to the live product, CSP/referrer meta, clickjacking frame-busting and verified release 1.2.0 links.</p></div>
${siteItems.map(it => `<div class="page"><div class="shot-head"><div class="n">${it.title}</div><div class="k">${it.key}.png</div></div><img class="shot" src="data:image/png;base64,${it.b64}" alt="${it.title}"><div class="cap">Captured on https://renthub.de5.net.</div></div>`).join("\n")}

</body></html>`;

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const page = await browser.newPage();
await page.setContent(html, { waitUntil: "load" });
await page.waitForTimeout(500);
await page.pdf({ path: OUT, format: "A4", landscape: true, printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: `<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 12mm">Rent Hub · Live product tour</div>`,
  footerTemplate: `<div style="font-size:7pt;color:#9a9aa2;width:100%;padding:0 12mm;display:flex;justify-content:space-between"><span>14 December 2026</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
  margin: { top: "16mm", right: "12mm", bottom: "16mm", left: "12mm" } });
await browser.close();
console.log("wrote", OUT, fs.statSync(OUT).size, "bytes");
