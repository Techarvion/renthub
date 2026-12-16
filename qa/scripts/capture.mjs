// Rent Hub QA — screenshot + page-health capture.
// Usage: node qa/scripts/capture.mjs <outDir> [baseUrl] [label]
// Writes PNGs into <outDir>/<label>/<name>-<width>.png and a health.json report.
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const [outDir = 'qa/shots/baseline', base = 'http://127.0.0.1:3210', label = 'baseline'] = process.argv.slice(2);
const DEST = path.join(outDir, label);
fs.mkdirSync(DEST, { recursive: true });

const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
];

// listing id / dashboard paths vary per build — caller can override via env
const LISTING_PATH = process.env.QA_LISTING || '/listing/l3';

const PAGES = [
  { name: 'landing', path: '/', auth: null },
  { name: 'browse', path: '/browse', auth: null },
  { name: 'listing', path: LISTING_PATH, auth: null },
  { name: 'login', path: '/login', auth: null },
  { name: 'register', path: '/register', auth: null },
  { name: 'dashboard-landlord', path: '/dashboard', auth: 'landlord' },
  { name: 'create-listing', path: '/dashboard/listings/new', auth: 'landlord' },
  { name: 'admin', path: '/secure-hq', auth: 'admin' },
];

const ACCOUNTS = {
  landlord: ['peter@ltd.demo', (process.env.QA_PASSWORD || '')],
  tenant: ['mia@ltd.demo', (process.env.QA_PASSWORD || '')],
  agent: ['agent@ltd.demo', (process.env.QA_PASSWORD || '')],
  admin: ['admin@ltd.demo', (process.env.QA_ADMIN_PASSWORD || '')],
};

async function login(page, role) {
  const [email, password] = ACCOUNTS[role];
  const res = await page.request.post(`${base}/api/auth/login`, { data: { email, password } });
  const json = await res.json();
  if (!json?.data?.token) throw new Error(`login failed for ${role}: ${JSON.stringify(json)}`);
  await page.goto(base + '/login', { waitUntil: 'domcontentloaded' });
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), ['ltd_token', json.data.token]);
  return json.data.token;
}

const health = [];
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' }).catch(() => chromium.launch());

for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  let tokens = {};
  for (const spec of PAGES) {
    const errors = [];
    const onConsole = (m) => { if (m.type() === 'error') errors.push(m.text()); };
    const onPageError = (e) => errors.push('pageerror: ' + String(e));
    page.on('console', onConsole);
    page.on('pageerror', onPageError);
    let status = null;
    try {
      if (spec.auth && !tokens[spec.auth]) tokens[spec.auth] = await login(page, spec.auth);
      if (spec.auth === null) await page.evaluate(() => localStorage.removeItem('ltd_token')).catch(() => {});
      const resp = await page.goto(base + spec.path, { waitUntil: 'networkidle', timeout: 45000 });
      status = resp ? resp.status() : null;
      await page.waitForTimeout(900);
    } catch (e) {
      errors.push('goto: ' + e.message);
    }
    const file = path.join(DEST, `${spec.name}-${vp.name}.png`);
    try { await page.screenshot({ path: file, fullPage: true }); } catch (e) { errors.push('shot: ' + e.message); }
    const metrics = await page.evaluate(() => ({
      title: document.title,
      h1: [...document.querySelectorAll('h1')].slice(0, 3).map((n) => n.textContent.trim().replace(/\s+/g, ' ')),
      hScroll: document.documentElement.scrollWidth > window.innerWidth + 1,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      imagesNoAlt: [...document.querySelectorAll('img')].filter((i) => !i.getAttribute('alt')).length,
      images: document.querySelectorAll('img').length,
      buttonsNoLabel: [...document.querySelectorAll('button')].filter((b) => !b.textContent.trim() && !b.getAttribute('aria-label')).length,
      bodyText: (document.body.innerText || '').slice(0, 600),
    })).catch(() => ({}));
    health.push({ vp: vp.name, name: spec.name, path: spec.path, status, file: path.relative('qa', file), errors: [...new Set(errors)].slice(0, 20), ...metrics });
    page.off('console', onConsole);
    page.off('pageerror', onPageError);
    console.log(`${vp.name} ${spec.name} status=${status} errors=${errors.length} hScroll=${metrics.hScroll ?? '?'}`);
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(path.join(outDir, `health-${label}.json`), JSON.stringify(health, null, 2));
console.log('health written to', path.join(outDir, `health-${label}.json`));
