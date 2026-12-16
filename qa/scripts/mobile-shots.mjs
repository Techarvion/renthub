// Rent Hub QA — independent Flutter web (mobile) evidence capture.
// Uses mobile-lead's QA server on :3220 (?screen=...&as=role) at 390x844.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.MOBILE_BASE || 'http://127.0.0.1:3220';
const OUT = path.join('qa', 'shots', 'final', 'mobile');
fs.mkdirSync(OUT, { recursive: true });

const SCREENS = [
  ['splash', 'tenant'], ['welcome', 'tenant'], ['auth', 'tenant'],
  ['home', 'tenant'], ['home_synced', 'tenant'], ['browse', 'tenant'],
  ['filters', 'tenant'], ['map', 'tenant'], ['detail', 'tenant'], ['detail_share', 'tenant'],
  ['create', 'landlord'], ['create_details', 'landlord'], ['create_review', 'landlord'],
  ['messages', 'tenant'], ['chat', 'tenant'], ['dashboard', 'landlord'],
  ['inspections', 'landlord'], ['saved', 'tenant'], ['saved_searches', 'tenant'],
  ['profile', 'tenant'], ['notifications', 'tenant'], ['admin_sync', 'admin'],
];

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' }).catch(() => chromium.launch());
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const issues = [];
page.on('pageerror', (e) => issues.push('pageerror: ' + String(e).slice(0, 200)));
page.on('console', (m) => { if (m.type() === 'error') issues.push('console: ' + m.text().slice(0, 160)); });

const report = [];
for (const [screen, role] of SCREENS) {
  const url = `${BASE}/?screen=${screen}&as=${role}`;
  let status = null;
  try {
    const resp = await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 });
    status = resp?.status() ?? null;
    await page.waitForTimeout(4200);
  } catch (e) { issues.push(`goto ${screen}: ${e.message}`); }
  const file = path.join(OUT, `qa-${screen}-390x844.png`);
  await page.screenshot({ path: file }).catch(() => {});
  const health = await page.evaluate(() => {
    const canvases = [...document.querySelectorAll('canvas')];
    return { title: document.title, canvas: canvases.length, bodyText: (document.body.innerText || '').slice(0, 120) };
  }).catch(() => ({}));
  const bytes = fs.existsSync(file) ? fs.statSync(file).size : 0;
  report.push({ screen, role, status, bytes, blank: bytes < 12000, ...health });
  console.log(`${screen.padEnd(16)} ${role.padEnd(9)} status=${status} bytes=${bytes} blank=${bytes < 12000}`);
}
await browser.close();
fs.writeFileSync(path.join('qa', 'evidence', 'mobile', `mobile-shots-${Date.now()}.json`), JSON.stringify({ base: BASE, report, issues }, null, 2));
const blanks = report.filter((r) => r.blank);
console.log(`\n${report.length} screens, ${blanks.length} blank/suspect, issues=${issues.length}`);
if (blanks.length) console.log('suspect:', blanks.map((b) => b.screen).join(', '));
process.exit(blanks.length ? 1 : 0);
