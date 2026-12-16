// Rent Hub v3 — independent verification of the /discover swipe deck (qa-lead).
// Usage: node qa/scripts/discover-check.mjs [baseUrl]
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:3210';
const EVID = path.join('qa', 'evidence', 'e2e');
fs.mkdirSync(EVID, { recursive: true });
const RUN = new Date().toISOString().replace(/[:.]/g, '-');
const results = [];
function record(id, name, ok, detail, severity = 'S2') {
  results.push({ id, name, ok, severity, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 500)}`);
}
function assert(c, m) { if (!c) throw new Error(m); }

async function api(method, url, { token, body } = {}) {
  const h = {};
  if (token) h.authorization = `Bearer ${token}`;
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(BASE + url, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  const t = await r.text();
  let j = null; try { j = JSON.parse(t); } catch { /* */ }
  return { status: r.status, json: j, text: t };
}
async function token(role) {
  const creds = { tenant: ['mia@ltd.demo', (process.env.QA_PASSWORD || '')], landlord: ['peter@ltd.demo', (process.env.QA_PASSWORD || '')] };
  const [email, password] = creds[role];
  const r = await api('POST', '/api/auth/login', { body: { email, password } });
  return r.json.data.token;
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' }).catch(() => chromium.launch());
const list = (await api('GET', '/api/listings?limit=60&sort=featured')).json.data.listings;

async function newDeckPage({ vp = { width: 1440, height: 900 }, role = null } = {}) {
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const issues = { console: [], pageerror: [], reqs: [] };
  page.on('console', (m) => { if (m.type() === 'error') issues.console.push(m.text().slice(0, 200)); });
  page.on('pageerror', (e) => issues.pageerror.push(String(e).slice(0, 300)));
  page.on('request', (r) => { if (/\/api\/favourites/.test(r.url())) issues.reqs.push(`${r.method()} ${new URL(r.url()).pathname}`); });
  if (role) {
    const tok = await token(role);
    await page.goto(BASE + '/login', { waitUntil: 'domcontentloaded' });
    await page.evaluate((t) => localStorage.setItem('ltd_token', t), tok);
  }
  return { ctx, page, issues, tok: role ? await token(role) : null };
}
const progress = (page) => page.evaluate(() => { const m = (document.body.innerText || '').match(/(\d+)\s*of\s*(\d+)/); return m ? { cur: +m[1], total: +m[2] } : null; }).catch(() => null);
const bodyText = (page) => page.evaluate(() => document.body.innerText || '').catch(() => '');
const btn = (page, label) => page.getByRole('button', { name: new RegExp(label, 'i') }).first();
async function waitAdvance(page, from, timeout = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const p = await progress(page);
    if (p && p.cur > from) return p;
    await page.waitForTimeout(100);
  }
  return await progress(page);
}

try {
  // 1. Rendering + matrix health at three viewports
  for (const [w, h] of [[1440, 900], [768, 1024], [390, 844]]) {
    const { ctx, page, issues } = await newDeckPage({ vp: { width: w, height: h } });
    try {
      const resp = await page.goto(BASE + '/discover', { waitUntil: 'networkidle', timeout: 45000 });
      await page.waitForTimeout(1200);
      const p = await progress(page);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      const labels = await page.evaluate(() => [...document.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label')));
      const file = path.join('qa', 'shots', 'final', 'web', 'matrix', `discover-${w}.png`);
      await page.screenshot({ path: file, fullPage: true });
      record(`DISC-RWD-${w}`, `/discover @${w} renders 200, progress, controls, no overflow/errors`, resp.status() === 200 && p && p.total === list.length && !overflow && issues.pageerror.length === 0,
        JSON.stringify({ status: resp.status(), p, overflow, labels, console: issues.console.slice(0, 2), pageerror: issues.pageerror.slice(0, 2) }));
    } finally { await ctx.close(); }
  }

  // 2. Guest save: advances, login prompt, NO favourites write
  {
    const { ctx, page, issues } = await newDeckPage();
    try {
      await page.goto(BASE + '/discover', { waitUntil: 'networkidle' }); await page.waitForTimeout(800);
      const before = await progress(page);
      await btn(page, 'Save this home').click(); await page.waitForTimeout(900);
      const after = await progress(page);
      const text = await bodyText(page);
      const loginPrompt = /log in|sign in|login/i.test(text);
      const writes = issues.reqs.filter((r) => !r.startsWith('GET'));
      record('DISC-05', 'guest Save advances card, shows login prompt, performs no favourites write', after && after.cur > before.cur && loginPrompt && writes.length === 0,
        JSON.stringify({ before, after, loginPrompt, writes, console: issues.console.slice(0, 2) }), 'S1');
    } finally { await ctx.close(); }
  }

  // 3. Logged-in save writes favourite; undo deletes it and steps back
  {
    const { ctx, page, issues, tok } = await newDeckPage({ role: 'tenant' });
    try {
      await page.goto(BASE + '/discover', { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
      const before = await progress(page);
      await btn(page, 'Save this home').click(); await page.waitForTimeout(1200);
      const after = await progress(page);
      const saved = (await api('GET', '/api/favourites', { token: tok })).json.data.listings || [];
      const postFired = issues.reqs.some((r) => r.startsWith('POST'));
      await btn(page, 'Undo the last swipe').click(); await page.waitForTimeout(1200);
      const undone = await progress(page);
      const delFired = issues.reqs.some((r) => r.startsWith('DELETE'));
      const savedAfter = (await api('GET', '/api/favourites', { token: tok })).json.data.listings || [];
      record('DISC-06', 'logged-in Save POSTs favourite + advances; Undo DELETEs + steps back', postFired && after.cur > before.cur && saved.length >= 1 && delFired && undone.cur === before.cur && savedAfter.length === saved.length - 1,
        JSON.stringify({ before, after, undone, postFired, delFired, saved: saved.length, savedAfter: savedAfter.length, console: issues.console.slice(0, 2) }), 'S1');
    } finally { await ctx.close(); }
  }

  // 4. Skip button + keyboard shortcuts (S/X/U/ArrowRight/ArrowLeft)
  {
    const { ctx, page, issues } = await newDeckPage({ role: 'tenant' });
    try {
      await page.goto(BASE + '/discover', { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
      const p0 = await progress(page);
      await btn(page, 'Skip this home').click(); await page.waitForTimeout(900);
      const p1 = await progress(page);
      await page.keyboard.press('s'); await page.waitForTimeout(900);
      const p2 = await progress(page);
      await page.keyboard.press('u'); await page.waitForTimeout(900);
      const p3 = await progress(page);
      await page.keyboard.press('ArrowLeft'); await page.waitForTimeout(900);
      const p4 = await progress(page);
      await page.keyboard.press('ArrowRight'); await page.waitForTimeout(900);
      const p5 = await progress(page);
      record('DISC-07', 'Skip advances; S saves; U undoes; ArrowLeft skips; ArrowRight saves', p1.cur === p0.cur + 1 && p2.cur === p1.cur + 1 && p3.cur === p2.cur - 1 && p4.cur === p3.cur + 1 && p5.cur === p4.cur + 1,
        JSON.stringify({ p0, p1, p2, p3, p4, p5, console: issues.console.slice(0, 2) }), 'S1');
    } finally { await ctx.close(); }
  }

  // 5. Open listing in full navigates to the listing detail
  {
    const { ctx, page, issues } = await newDeckPage();
    try {
      await page.goto(BASE + '/discover', { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
      const topId = list[0].id;
      await btn(page, 'Open this listing in full').click(); await page.waitForTimeout(1800);
      record('DISC-08', 'Open this listing in full navigates to /listing/:id', /\/listing\//.test(page.url()), JSON.stringify({ url: page.url(), expect: topId, console: issues.console.slice(0, 2) }), 'S1');
    } finally { await ctx.close(); }
  }

  // 6. Drag threshold: <96px does not advance, >96px does
  {
    const { ctx, page } = await newDeckPage();
    try {
      await page.goto(BASE + '/discover', { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
      const p0 = await progress(page);
      const box = await page.evaluate(() => {
        const el = document.querySelector('[aria-label*="Card "]') || document.querySelector('[aria-label*="of "]');
        const r = el ? el.getBoundingClientRect() : { x: innerWidth / 2 - 150, y: innerHeight / 2 - 150, width: 300, height: 300 };
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      });
      const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
      // short drag 50px
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let i = 1; i <= 5; i++) await page.mouse.move(cx + (50 / 5) * i, cy, { steps: 1 });
      await page.mouse.up(); await page.waitForTimeout(700);
      const pShort = await progress(page);
      // long drag 200px right (save)
      await page.mouse.move(cx, cy); await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(cx + 20 * i, cy, { steps: 1 });
      await page.mouse.up(); await page.waitForTimeout(1200);
      const pLong = await progress(page);
      record('DISC-09', 'drag under 96px does not advance; drag over 96px advances', pShort.cur === p0.cur && pLong.cur === p0.cur + 1,
        JSON.stringify({ p0, pShort, pLong, box }), 'S2');
    } finally { await ctx.close(); }
  }

  // 7. End state + restart (skip through the whole deck as guest)
  {
    const { ctx, page, issues } = await newDeckPage();
    try {
      await page.goto(BASE + '/discover', { waitUntil: 'networkidle' }); await page.waitForTimeout(900);
      let p = await progress(page);
      const total = p.total;
      for (let i = 0; i < total + 2; i++) {
        const skip = page.getByRole('button', { name: /Skip this home/i }).first();
        if (await skip.count()) { await skip.click().catch(() => {}); await page.waitForTimeout(320); }
        else break;
      }
      await page.waitForTimeout(800);
      const text = await bodyText(page);
      const endState = /every rental for now/i.test(text);
      const startAgain = await page.getByRole('button', { name: /Start again/i }).count();
      await page.screenshot({ path: path.join('qa', 'shots', 'final', 'web', 'matrix', 'discover-end-1440.png') });
      if (startAgain) { await page.getByRole('button', { name: /Start again/i }).first().click(); await page.waitForTimeout(1500); }
      const restarted = await progress(page);
      record('DISC-10', 'end state after last card + Start again resets to card 1', endState && startAgain > 0 && restarted && restarted.cur === 1,
        JSON.stringify({ total, endState, startAgain, restarted, console: issues.console.slice(0, 2), pageerror: issues.pageerror.slice(0, 2) }), 'S2');
    } finally { await ctx.close(); }
  }
} finally {
  await browser.close();
}

// clean up any favourites this run may have created
try {
  const tok = await token('tenant');
  const favs = (await api('GET', '/api/favourites', { token: tok })).json.data.listings || [];
  for (const f of favs) { if (/discover/i.test(f.title)) await api('DELETE', `/api/favourites/${f.id}`, { token: tok }); }
} catch { /* best effort */ }

const evidence = path.join(EVID, `discover-check-${RUN}.json`);
fs.writeFileSync(evidence, JSON.stringify({ run: RUN, base: BASE, deckSize: list.length, results }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length} checks, ${failed.length} failed — evidence: ${evidence}`);
process.exit(failed.length ? 1 : 0);
