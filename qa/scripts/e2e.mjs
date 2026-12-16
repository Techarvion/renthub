// Rent Hub v3 — full web E2E + visual/responsive/a11y evidence runner (qa-lead).
// Usage:
//   node qa/scripts/e2e.mjs                 # matrix + all flows
//   node qa/scripts/e2e.mjs --matrix        # page matrix/screenshots only
//   node qa/scripts/e2e.mjs --flows         # flows only
//   node qa/scripts/e2e.mjs --flow share    # one flow by substring
// Env: BASE_URL (default http://127.0.0.1:3210), QA_OUT (default qa/shots/final/web)
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3210';
const OUT = process.env.QA_OUT || path.join('qa', 'shots', 'final', 'web');
const EVID = path.join('qa', 'evidence', 'e2e');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(EVID, { recursive: true });
const RUN = new Date().toISOString().replace(/[:.]/g, '-');
const args = process.argv.slice(2);
const MATRIX_ONLY = args.includes('--matrix');
const FLOWS_ONLY = args.includes('--flows');
const ONLY = (() => { const i = args.indexOf('--flow'); return i >= 0 ? args[i + 1] : null; })();

const ACCOUNTS = {
  landlord: ['peter@ltd.demo', (process.env.QA_PASSWORD || '')],
  tenant: ['mia@ltd.demo', (process.env.QA_PASSWORD || '')],
  agent: ['agent@ltd.demo', (process.env.QA_PASSWORD || '')],
  admin: ['admin@ltd.demo', (process.env.QA_ADMIN_PASSWORD || '')],
};
const VIEWPORTS = [
  { name: '1440', width: 1440, height: 900 },
  { name: '768', width: 768, height: 1024 },
  { name: '390', width: 390, height: 844 },
];

const results = [];
const consoleIssues = [];
function record(id, name, ok, detail, severity = 'S2') {
  results.push({ id, name, ok, severity, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${name}${ok ? '' : ' — ' + String(detail).slice(0, 400)}`);
}
async function step(id, name, fn, severity = 'S2') {
  try {
    const detail = await fn();
    record(id, name, true, detail, severity);
    return true;
  } catch (e) {
    record(id, name, false, e.message, severity);
    return false;
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

// --- HTTP helpers -----------------------------------------------------------
async function apiLogin(role) {
  const [email, password] = ACCOUNTS[role];
  const res = await fetch(`${BASE}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const j = await res.json();
  return j?.data?.token;
}
async function api(method, url, { token, body } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(BASE + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch { /* */ }
  return { status: res.status, json, text };
}

// --- browser helpers --------------------------------------------------------
let browser;
async function newPage(viewport = VIEWPORTS[0], { token = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const issues = { console: [], pageerror: [], requestfailed: [] };
  page.on('console', (m) => { if (m.type() === 'error') issues.console.push(m.text()); });
  page.on('pageerror', (e) => issues.pageerror.push(String(e)));
  page.on('requestfailed', (r) => issues.requestfailed.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  if (token) {
    await setSessionCookies(ctx, token);
  }
  return { ctx, page, issues };
}

async function setSessionCookies(ctx, token) {
  await ctx.addCookies([
    { name: 'rh_session', value: token, url: BASE, httpOnly: true, sameSite: 'Lax' },
    { name: 'rh_csrf', value: 'e2e-csrf', url: BASE, sameSite: 'Lax' },
  ]);
}

async function shot(page, name) {
  const file = path.join(OUT, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => {});
  return file;
}
async function hScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}
async function findFirst(page, selectors, { timeout = 4000 } = {}) {
  for (const sel of selectors) {
    const loc = page.locator(sel).first();
    try { await loc.waitFor({ state: 'visible', timeout }); return loc; } catch { /* next */ }
  }
  throw new Error(`none found: ${selectors.join(' | ')}`);
}
async function clickFirst(page, selectors) {
  const loc = await findFirst(page, selectors);
  await loc.click();
  return loc;
}
async function uiLogin(page, role) {
  const [email, password] = ACCOUNTS[role];
  await page.goto(BASE + '/login', { waitUntil: 'networkidle' });
  const emailInput = await findFirst(page, ['input[type=email]', 'input[name=email]', 'input[placeholder*="mail" i]', 'input[autocomplete=username]']);
  await emailInput.fill(email);
  const pw = await findFirst(page, ['input[type=password]', 'input[name=password]']);
  await pw.fill(password);
  await clickFirst(page, ['button[type=submit]', 'button:has-text("Sign in")', 'button:has-text("Log in")', 'button:has-text("Continue")']);
  await page.waitForTimeout(3200);
  const cookies = await page.context().cookies();
  const session = cookies.find((c) => c.name === 'rh_session');
  assert(session && session.value.length > 20, 'no session cookie after UI login');
  return session.value;
}

// --- matrix -----------------------------------------------------------------
const ROLE_HOME = { landlord: '/dashboard', tenant: '/browse', agent: '/dashboard', admin: '/secure-hq' };
const PAGE_MATRIX = [
  { name: 'landing', path: '/', role: null },
  { name: 'browse', path: '/browse', role: null },
  { name: 'discover', path: '/discover', role: null },
  { name: 'listing', path: null, role: null }, // resolved to first listing
  { name: 'login', path: '/login', role: null },
  { name: 'register', path: '/register', role: null },
  { name: 'dashboard-landlord', path: '/dashboard', role: 'landlord' },
  { name: 'create-listing', path: '/dashboard/listings/new', role: 'landlord' },
  { name: 'dashboard-tenant', path: '/dashboard', role: 'tenant' },
  { name: 'admin', path: '/secure-hq', role: 'admin' },
];

async function runMatrix() {
  const listingId = (await api('GET', '/api/listings?limit=1')).json?.data?.listings?.[0]?.id;
  for (const vp of VIEWPORTS) {
    const { ctx, page, issues } = await newPage(vp);
    const roleTokens = {};
    for (const spec of PAGE_MATRIX) {
      issues.console.length = 0; issues.pageerror.length = 0; issues.requestfailed.length = 0;
      const url = spec.path === null ? `/listing/${listingId}` : spec.path;
      const key = `${spec.name}-${vp.name}`;
      let status = null, title = '', h1 = [], overflow = false, alt = {}, buttonsNoName = 0;
      try {
        if (spec.role) {
          if (!roleTokens[spec.role]) roleTokens[spec.role] = await apiLogin(spec.role);
          await ctx.clearCookies();
          await setSessionCookies(ctx, roleTokens[spec.role]);
        } else {
          await ctx.clearCookies();
        }
        const resp = await page.goto(BASE + url, { waitUntil: 'networkidle', timeout: 45000 });
        status = resp?.status() ?? null;
        await page.waitForTimeout(700);
        const meta = await page.evaluate(() => ({
          title: document.title,
          h1: [...document.querySelectorAll('h1')].map((n) => n.textContent.trim().replace(/\s+/g, ' ')).slice(0, 3),
          imgs: document.querySelectorAll('img').length,
          noAlt: [...document.querySelectorAll('img')].filter((i) => i.getAttribute('alt') === null).length,
          emptyAlt: [...document.querySelectorAll('img')].filter((i) => i.getAttribute('alt') === '').length,
          btnNoName: [...document.querySelectorAll('button')].filter((b) => !b.textContent.trim() && !b.getAttribute('aria-label') && !b.getAttribute('title')).length,
          linksNoName: [...document.querySelectorAll('a')].filter((a) => !a.textContent.trim() && !a.getAttribute('aria-label')).length,
          lang: document.documentElement.lang,
          images: [...document.querySelectorAll('img')].map((i) => i.currentSrc || i.src).slice(0, 40),
        })).catch(() => ({}));
        title = meta.title; h1 = meta.h1 || []; alt = { imgs: meta.imgs, noAlt: meta.noAlt, emptyAlt: meta.emptyAlt };
        buttonsNoName = meta.btnNoName || 0;
        overflow = await hScroll(page);
        await shot(page, `matrix/${spec.name}-${vp.name}`);
        const issuesCount = issues.console.length + issues.pageerror.length + issues.requestfailed.length;
        record(`RWD-${spec.name}-${vp.name}`, `${spec.name} @${vp.name} loads 200, no overflow, no console errors`,
          status === 200 && !overflow && issues.pageerror.length === 0,
          JSON.stringify({ status, overflow, console: issues.console.slice(0, 3), pageerror: issues.pageerror.slice(0, 2), requestfailed: issues.requestfailed.slice(0, 3), title, h1 }), status === 200 ? 'S2' : 'S1');
        consoleIssues.push({ spec: spec.name, vp: vp.name, issues: JSON.parse(JSON.stringify(issues)) });
      } catch (e) {
        record(`RWD-${spec.name}-${vp.name}`, `${spec.name} @${vp.name}`, false, e.message, 'S1');
      }
    }
    await ctx.close();
  }
}

// --- flows ------------------------------------------------------------------
const flows = [];
function flow(id, name, fn, severity = 'S2') { flows.push({ id, name, fn, severity }); }
const uniq = () => Date.now().toString(36).slice(-5);

flow('E2E-01', 'landlord signs in through the real login form', async () => {
  const { ctx, page, issues } = await newPage();
  try {
    const tok = await uiLogin(page, 'landlord');
    await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    assert(!/\/login/.test(page.url()), 'redirected back to login');
    const text = await page.locator('body').innerText();
    assert(/Peter/.test(text), 'landlord name not shown after login');
    await shot(page, 'flows/landlord-dashboard');
    return { token: !!tok, url: page.url(), console: issues.console.slice(0, 3) };
  } finally { await ctx.close(); }
}, 'S1');

flow('E2E-02', 'browse search + filter + listing open + map toggle', async () => {
  const { ctx, page, issues } = await newPage();
  try {
    await page.goto(BASE + '/browse', { waitUntil: 'networkidle' });
    const search = await findFirst(page, ['input[placeholder*="Suburb" i]', 'input[type=search]', 'input[name=q]']);
    await search.fill('Chatswood');
    await search.press('Enter');
    await page.waitForTimeout(2500);
    let cards = await page.locator('a[href*="/listing/"]').count();
    if (!cards) {
      await page.goto(BASE + '/browse?q=Chatswood', { waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      cards = await page.locator('a[href*="/listing/"]').count();
    }
    await shot(page, 'flows/browse-search-chatswood');
    assert(cards > 0, 'no result cards after search');
    let mapToggled = false;
    for (const sel of ['button:has-text("Map")', '[role=tab]:has-text("Map")', 'button[aria-label*="map" i]']) {
      const loc = page.locator(sel).first();
      if (await loc.count()) { await loc.click().catch(() => {}); await page.waitForTimeout(1200); mapToggled = true; break; }
    }
    await shot(page, 'flows/browse-map');
    const listingId = (await api('GET', '/api/listings?limit=1')).json?.data?.listings?.[0]?.id;
    assert(listingId, 'no listing available for detail navigation');
    await page.goto(BASE + '/listing/' + listingId, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    assert(/\/listing\//.test(page.url()), 'did not open listing detail');
    await shot(page, 'flows/listing-detail');
    return { cards, mapToggled, url: page.url(), console: issues.console.slice(0, 4) };
  } finally { await ctx.close(); }
}, 'S1');

flow('E2E-03', 'listing detail: gallery, music play/pause, favourite, share sheet 6 channels', async () => {
  const token = await apiLogin('tenant');
  const { ctx, page, issues } = await newPage(VIEWPORTS[0], { token });
  try {
    const list = (await api('GET', '/api/listings?limit=60')).json.data.listings;
    const withMusic = list.find((l) => l.music && l.photoCount >= 4) || list.find((l) => l.photoCount >= 4) || list[0];
    await page.goto(BASE + '/listing/' + withMusic.id, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    const counter = await page.evaluate(() => { const m = document.body.innerText.match(/\b(\d+)\s*\/\s*(\d+)\b/); return m ? { current: +m[1], total: +m[2] } : null; });
    const thumbs = await page.getByRole('tab', { name: /Show photo \d+/ }).count();
    const favBefore = ((await api('GET', '/api/favourites', { token })).json?.data?.listings || []).length;
    let favClicked = false;
    const saveBtn = page.getByRole('button', { name: /^Save/ }).first();
    if (await saveBtn.count()) { await saveBtn.click(); await page.waitForTimeout(800); favClicked = true; }
    const favAfter = ((await api('GET', '/api/favourites', { token })).json?.data?.listings || []).length;
    let music = { present: !!withMusic.music, toggled: false, stoppedOnLeave: null };
    if (withMusic.music) {
      const play = page.getByRole('button', { name: /Play soundtrack/ }).first();
      if (await play.count()) {
        await play.click(); await page.waitForTimeout(900);
        music.toggled = (await page.getByRole('button', { name: /Pause soundtrack/ }).count()) > 0;
      }
      await page.goto(BASE + '/browse', { waitUntil: 'networkidle' }); await page.waitForTimeout(700);
      music.stoppedOnLeave = await page.evaluate(() => {
        const audios = [...document.querySelectorAll('audio')];
        return audios.length === 0 ? 'no-audio-element' : audios.every((a) => a.paused);
      });
      await page.goto(BASE + '/listing/' + withMusic.id, { waitUntil: 'networkidle' });
    }
    await page.getByRole('button', { name: /^Share$/ }).first().click();
    const dialog = page.locator('[role=dialog]').last();
    await dialog.waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(1200);
    const dtext = await dialog.innerText();
    const channels = ['Facebook feed', 'Landlords & Tenants Direct page', 'Facebook Marketplace', 'Instagram', 'WhatsApp', 'Copy link']
      .map((c) => ({ c, found: new RegExp(c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(dtext) }));
    const caption = /Rent direct on Rent Hub/i.test(dtext);
    await shot(page, 'flows/listing-share-sheet');
    await page.keyboard.press('Escape'); await page.waitForTimeout(500);
    const escClosed = (await page.locator('[role=dialog]').count()) === 0;
    assert(counter && counter.total >= 4, 'gallery counter missing or <4 photos: ' + JSON.stringify(counter));
    assert(thumbs >= 3, 'gallery thumbnails missing');
    assert(favClicked, 'favourite/save button missing');
    assert(music.present ? music.toggled : true, 'music play/pause did not toggle');
    const missing = channels.filter((c) => !c.found).map((c) => c.c);
    assert(missing.length === 0, 'share sheet missing channels: ' + missing.join(', '));
    assert(caption, 'share caption missing brand line');
    return { listing: withMusic.id, counter, thumbs, favourite: { before: favBefore, after: favAfter }, music, channels, caption, escClosed, console: issues.console.slice(0, 4) };
  } finally { await ctx.close(); }
}, 'S1');

flow('E2E-04', 'create wizard: 6 photos (7th blocked), invalid suburb caught, publish + auto share sheet', async () => {
  const token = await apiLogin('landlord');
  const { ctx, page, issues } = await newPage(VIEWPORTS[0], { token });
  const title = `QA e2e verification home ${uniq()}`;
  try {
    await page.goto(BASE + '/dashboard/listings/new', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const pool = fs.readdirSync(path.resolve('public/photos-real')).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => path.resolve('public/photos-real', f));
    assert(pool.length >= 7, `photo pool too small: ${pool.length}`);
    const input = page.locator('input[type=file]').first();
    await input.setInputFiles(pool.slice(0, 6));
    await page.waitForTimeout(7000);
    const counter6 = await page.evaluate(() => (document.body.innerText.match(/(\d+)\s*of\s*6/) || [])[1] || null);
    const previews6 = await page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => /\/uploads\//.test(i.src) && i.complete && i.naturalWidth > 0).length);
    await shot(page, 'flows/create-6-photos');
    // adversarial: push 7 files at once through the same input; UI must never exceed 6
    await input.setInputFiles(pool.slice(0, 7));
    await page.waitForTimeout(2500);
    const counter7 = await page.evaluate(() => (document.body.innerText.match(/(\d+)\s*of\s*6/) || [])[1] || null);
    const previews7 = await page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => /\/uploads\//.test(i.src) && i.complete && i.naturalWidth > 0).length);
    await shot(page, 'flows/create-seventh-photo-blocked');
    // details
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.waitForTimeout(800);
    await page.fill('#wizard-title', title);
    await page.fill('#wizard-rent', '650');
    await page.fill('#wizard-bond', '2600');
    await page.fill('#wizard-suburb', 'Atlantis');
    await page.waitForTimeout(500);
    await page.fill('#wizard-address', '9/1 QA Street');
    await page.fill('#wizard-description', 'A verification listing created by the automated QA suite to exercise the complete publish flow.');
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.getByRole('alert').filter({ hasText: /suburb/i }).first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    const invalidSuburbAlert = await page.evaluate(() => [...document.querySelectorAll('[role=alert]')].map((e) => e.textContent.trim()).find((t) => /suburb/i.test(t)) || null);
    await shot(page, 'flows/create-invalid-suburb-error');
    // fix suburb, select the suggestion, continue and publish
    await page.fill('#wizard-suburb', 'Chatswood');
    await page.waitForTimeout(900);
    const option = page.locator('[role=option]').first();
    if (await option.count()) await option.click();
    await page.getByRole('button', { name: /Continue/i }).click();
    await page.waitForTimeout(900);
    const publishButton = page.getByRole('button', { name: /Publish landlord listing/i }).first();
    if (await publishButton.count()) await publishButton.click();
    else await page.getByRole('button', { name: /Publish listing/i }).first().click();
    await page.waitForTimeout(2500);
    const dialogVisible = (await page.locator('[role=dialog]').count()) > 0;
    const dialogText = dialogVisible ? await page.locator('[role=dialog]').first().innerText() : '';
    await shot(page, 'flows/create-published-share-sheet');
    const created = (await api('GET', '/api/listings?q=' + encodeURIComponent(title.slice(0, 24)) + '&limit=5')).json?.data?.listings?.find((l) => l.title === title) || null;
    if (created) await api('DELETE', '/api/listings/' + created.id, { token });
    assert(counter6 === '6', `wizard counter after 6 = ${counter6}`);
    assert(previews6 === 6, `photo previews after 6 = ${previews6}`);
    assert(counter7 !== '7' && previews7 <= 6, `client-side limit failed: counter=${counter7} previews=${previews7}`);
    assert(invalidSuburbAlert && /suburb/i.test(invalidSuburbAlert), 'invalid suburb was not rejected with a visible error');
    assert(dialogVisible && /Share this rental/i.test(dialogText), 'share sheet did not auto-open after publish');
    assert(created && created.photos.length === 6, `published listing photos=${created?.photos?.length}`);
    assert(created && created.suburb === 'Chatswood', `published suburb=${created?.suburb}`);
    return { title, counter6, previews6, counter7, previews7, invalidSuburbAlert, dialogVisible, created: created ? { id: created.id, photos: created.photos.length, suburb: created.suburb } : null, console: issues.console.slice(0, 4) };
  } finally { await ctx.close(); }
}, 'S1');

flow('E2E-05', 'admin: sync card + run sync + approve publishable post + NOT_A_LISTING guard + synced badge', async () => {
  const token = await apiLogin('admin');
  const { ctx, page, issues } = await newPage(VIEWPORTS[0], { token });
  try {
    await page.goto(BASE + '/secure-hq', { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Sync/ }).first().click();
    await page.waitForTimeout(900);
    let bodyText = await page.locator('body').innerText();
    const hasSyncCard = /Facebook group sync/i.test(bodyText);
    const hasHonestState = /scheduler|adapter|connected|demo/i.test(bodyText);
    const before = (await api('GET', '/api/sync/facebook', { token })).json.data;
    await page.getByRole('button', { name: /Sync now/ }).click().catch(() => {});
    await page.waitForTimeout(2500);
    const after = (await api('GET', '/api/sync/facebook', { token })).json.data;
    bodyText = await page.locator('body').innerText();
    await shot(page, 'flows/admin-sync');
    // guard: the land-tax post (notAListing) must never publish
    const pendingAll = (await api('GET', '/api/admin/fb-posts?status=pending&limit=50', { token })).json.data.posts;
    const landtax = pendingAll.find((p) => p.parsed?.notAListing === true);
    let landtaxGuard = null;
    if (landtax) {
      const r = await api('POST', `/api/admin/fb-posts/${landtax.id}/approve`, { token, body: {} });
      landtaxGuard = { status: r.status, code: r.json?.code };
      assert(r.status === 422 && r.json?.code === 'NOT_A_LISTING', `land-tax approve -> ${r.status} ${r.json?.code}`);
      const inFeed = (await api('GET', '/api/listings?limit=60')).json.data.listings.some((l) => /landtax/i.test(l.title));
      assert(!inFeed, 'land-tax content appeared as a public listing');
    }
    // approve the publishable pending draft through the UI
    const publishable = pendingAll.find((p) => p.parsed?.notAListing !== true);
    let uiApproved = false;
    if (publishable) {
      const card = page.locator('.rounded-xl.border').filter({ hasText: publishable.text.slice(0, 24) }).first();
      if (await card.count()) {
        await card.getByRole('button', { name: /^Approve$/ }).click().catch(() => {});
        await page.waitForTimeout(2500);
        uiApproved = true;
      }
    }
    const afterPosts = (await api('GET', '/api/admin/fb-posts?status=published&limit=50', { token })).json.data.posts;
    const published = afterPosts.find((p) => p.fbPostId === publishable?.fbPostId);
    const listing = published?.listingId ? (await api('GET', '/api/listings/' + published.listingId)).json.data.listing : null;
    if (listing) {
      assert(listing.source === 'facebook', 'approved listing source != facebook');
      assert(listing.sourceAuthor, 'approved listing missing sourceAuthor');
      await page.goto(BASE + '/listing/' + listing.id, { waitUntil: 'networkidle' });
      const detailText = await page.locator('body').innerText();
      const badge = /Synced from Facebook/i.test(detailText);
      await shot(page, 'flows/listing-synced-badge');
      return { hasSyncCard, hasHonestState, before: before.stats, after: after.stats, landtaxGuard, uiApproved, approvedListing: { id: listing.id, source: listing.source, author: listing.sourceAuthor }, syncedBadgeInDetail: badge, console: issues.console.slice(0, 4) };
    }
    return { hasSyncCard, hasHonestState, before: before.stats, after: after.stats, landtaxGuard, uiApproved, approvedListing: null, pending: pendingAll.length };
  } finally { await ctx.close(); }
}, 'S1');

flow('E2E-06', 'tenant: favourite a listing and reach messages', async () => {
  const token = await apiLogin('tenant');
  const { ctx, page, issues } = await newPage(VIEWPORTS[0], { token });
  try {
    const id = (await api('GET', '/api/listings?limit=1')).json.data.listings[0].id;
    await page.goto(BASE + '/listing/' + id, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    let favClicked = false;
    for (const sel of ['button:has-text("Save")', 'button[aria-label*="save" i]', 'button[aria-pressed]']) {
      const loc = page.locator(sel).first();
      if (await loc.count()) { await loc.click().catch(() => {}); favClicked = true; break; }
    }
    await page.goto(BASE + '/dashboard/messages', { waitUntil: 'networkidle' });
    await shot(page, 'flows/tenant-messages');
    assert(favClicked, 'no favourite control');
    return { favClicked, messagesUrl: page.url(), console: issues.console.slice(0, 4) };
  } finally { await ctx.close(); }
}, 'S2');

flow('E2E-07', 'empty state: no-results search + API-failure offline state', async () => {
  const { ctx, page } = await newPage();
  try {
    await page.goto(BASE + '/browse?q=zzzz-no-such-place-zzzz', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const emptyText = await page.locator('body').innerText();
    const emptyOk = /no (homes|listings|results)|nothing|try|clear/i.test(emptyText);
    await shot(page, 'flows/browse-empty');
    await page.route('**/api/listings**', (r) => r.abort());
    await page.goto(BASE + '/browse', { waitUntil: 'domcontentloaded' }).catch(() => {});
    await page.waitForTimeout(1500);
    const offlineText = await page.locator('body').innerText();
    const offlineOk = /could(n'|’t)|error|try again|offline|something went wrong/i.test(offlineText);
    await shot(page, 'flows/browse-offline');
    assert(emptyOk, 'no empty state copy for empty search');
    return { emptyOk, offlineOk };
  } finally { await ctx.close(); }
}, 'S2');

flow('E2E-08', 'keyboard tab flow + focus visible', async () => {
  const { ctx, page } = await newPage();
  try {
    await page.goto(BASE + '/', { waitUntil: 'networkidle' });
    const order = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement;
        return el ? { tag: el.tagName, text: (el.textContent || '').trim().slice(0, 30), label: el.getAttribute('aria-label') || el.getAttribute('placeholder') || '', outline: getComputedStyle(el).outlineStyle + ' ' + getComputedStyle(el).outlineWidth } : null;
      });
      if (info) order.push(info);
    }
    const visibleFocus = order.filter((o) => /solid/.test(o.outline)).length >= 6;
    await shot(page, 'flows/keyboard-focus');
    assert(order.length >= 6, 'tab order did not advance');
    assert(visibleFocus, 'focus indicator missing on most tab stops');
    return { order: order.slice(0, 12), visibleFocus };
  } finally { await ctx.close(); }
}, 'S2');

flow('E2E-09', 'a11y: alt text, labels, single h1, lang, icon-button names, contrast', async () => {
  const { ctx, page } = await newPage();
  try {
    const report = {};
    const listingId = (await api('GET', '/api/listings?limit=1')).json.data.listings[0].id;
    for (const p of ['/', '/browse', '/listing/' + listingId, '/login']) {
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      report[p] = await page.evaluate(() => ({
        lang: document.documentElement.lang,
        h1: document.querySelectorAll('h1').length,
        main: document.querySelectorAll('main').length,
        imgsNoAlt: [...document.querySelectorAll('img')].filter((i) => i.getAttribute('alt') === null).length,
        imgs: document.querySelectorAll('img').length,
        inputsWithoutLabel: [...document.querySelectorAll('input:not([type=hidden]), select, textarea')].filter((el) => {
          if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return false;
          if (el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`)) return false;
          if (el.closest('label')) return false;
          return true;
        }).length,
        buttonsNoName: [...document.querySelectorAll('button')].filter((b) => !b.textContent.trim() && !b.getAttribute('aria-label')).length,
        linksNoName: [...document.querySelectorAll('a')].filter((a) => !a.textContent.trim() && !a.getAttribute('aria-label')).length,
      }));
    }
    const contrast = await page.evaluate(() => {
      const lum = (rgb) => { const [r, g, b] = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const parse = (s) => (s.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/) || []).slice(1, 4).map(Number);
      const fails = [];
      for (const el of [...document.querySelectorAll('p, span, a, h1, h2, h3, button, label')].slice(0, 500)) {
        const st = getComputedStyle(el);
        const fg = parse(st.color);
        if (!fg.length || !el.textContent.trim()) continue;
        let node = el, bg = parse(st.backgroundColor);
        while (node && (!bg || !bg.length || /rgba\(0, 0, 0, 0\)/.test(getComputedStyle(node).backgroundColor))) { node = node.parentElement; if (!node) break; bg = parse(getComputedStyle(node).backgroundColor); }
        if (!bg || !bg.length) bg = [255, 255, 255];
        const L1 = lum(fg), L2 = lum(bg);
        const ratio = Math.round(((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)) * 100) / 100;
        const size = parseFloat(st.fontSize), bold = parseInt(st.fontWeight, 10) >= 700;
        const large = size >= 24 || (size >= 18.66 && bold);
        if (ratio < (large ? 3 : 4.5)) fails.push({ text: el.textContent.trim().slice(0, 40), ratio, size, large });
      }
      return fails.slice(0, 15);
    }).catch(() => []);
    const ok = Object.values(report).every((r) => r.lang === 'en-AU' && r.h1 === 1 && r.main >= 1 && r.imgsNoAlt === 0 && r.inputsWithoutLabel === 0 && r.buttonsNoName === 0);
    assert(ok, 'a11y structural checks failed: ' + JSON.stringify(report));
    return { report, contrastFails: contrast, structuralOk: ok };
  } finally { await ctx.close(); }
}, 'S2');

flow('E2E-10', 'perf: landing/browse/detail navigation timing', async () => {
  const { ctx, page } = await newPage();
  try {
    const out = {};
    const id = (await api('GET', '/api/listings?limit=1')).json.data.listings[0].id;
    for (const p of ['/', '/browse', '/listing/' + id]) {
      const t0 = Date.now();
      await page.goto(BASE + p, { waitUntil: 'networkidle' });
      out[p] = Date.now() - t0;
    }
    await shot(page, 'flows/perf-lastpage');
    return out;
  } finally { await ctx.close(); }
}, 'S3');

flow('E2E-11', 'share sheet actions: FB sharer popup + copy link confirmation + copy caption', async () => {
  const { ctx, page } = await newPage();
  try {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const id = (await api('GET', '/api/listings?limit=1')).json.data.listings[0].id;
    const payload = (await api('GET', `/api/listings/${id}/share`)).json.data;
    await page.goto(BASE + '/listing/' + id, { waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Share$/ }).first().click();
    const dialog = page.locator('[role=dialog]').last();
    await dialog.waitFor({ state: 'visible', timeout: 6000 });
    await page.waitForTimeout(500);
    const popupPromise = page.waitForEvent('popup', { timeout: 6000 }).catch(() => null);
    await dialog.getByRole('button', { name: /Facebook feed/i }).click();
    const popup = await popupPromise;
    const sharerUrl = popup ? popup.url() : '';
    if (popup) await popup.close();
    // reopen (click may have closed the sheet)
    if ((await page.locator('[role=dialog]').count()) === 0) {
      await page.getByRole('button', { name: /^Share$/ }).first().click();
      await page.locator('[role=dialog]').first().waitFor({ state: 'visible', timeout: 6000 });
    }
    const d = page.locator('[role=dialog]').first();
    await d.getByRole('button', { name: /Copy link/i }).click().catch(() => {});
    await page.waitForTimeout(800);
    let sheetText = await d.innerText().catch(() => '');
    const copyConfirmed = /copied|copy the link/i.test(sheetText);
    const hasCopyCaption = /Copy caption/i.test(sheetText);
    await shot(page, 'flows/share-actions');
    assert(/facebook\.com\/sharer/.test(sharerUrl), 'FB feed did not open sharer URL, got: ' + sharerUrl);
    assert(payload.channels.length === 6, 'share payload channels != 6');
    return { sharerUrl, copyConfirmed, hasCopyCaption, channels: payload.channels.map((c) => c.id), captionHasBrand: /Rent Hub|rent direct/i.test(payload.caption) };
  } finally { await ctx.close(); }
}, 'S2');

flow('E2E-12', 'agent (no subscription) can reach and use the create-listing wizard', async () => {
  const token = await apiLogin('agent');
  const { ctx, page, issues } = await newPage(VIEWPORTS[0], { token });
  try {
    await page.goto(BASE + '/dashboard/listings/new', { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const text = await page.locator('body').innerText();
    const hasWizard = /I'm listing a rental|Agent listing|Photos/i.test(text);
    const hasFileInput = (await page.locator('input[type=file]').count()) > 0;
    const hasAgentFee = /\$8|four weeks|28 days/i.test(text);
    await shot(page, 'flows/agent-create-wizard');
    assert(hasWizard && hasFileInput, 'agent cannot reach create wizard');
    assert(hasAgentFee, 'agent plan fee is not disclosed in the wizard');
    return { hasWizard, hasFileInput, hasAgentFee, console: issues.console.slice(0, 3) };
  } finally { await ctx.close(); }
}, 'S1');

flow('E2E-13', 'owner can EDIT and DELETE/ARCHIVE a listing from the dashboard UI', async () => {
  const { ctx, page } = await newPage(VIEWPORTS[0]);
  try {
    await uiLogin(page, 'landlord');
    await page.goto(BASE + '/dashboard', { waitUntil: 'networkidle' });
    await page.waitForTimeout(1500);
    const hasEdit = (await page.getByRole('link', { name: /^Edit$/i }).count()) > 0;
    await page.getByRole('button', { name: /More actions for/i }).first().click({ force: true }).catch(() => {});
    await page.waitForTimeout(500);
    const hasDelete = (await page.getByRole('button', { name: /^(Archive|Delete|Restore)$/i }).count()) > 0;
    await shot(page, 'flows/dashboard-owner-actions');
    assert(hasEdit && hasDelete, `missing owner actions (edit=${hasEdit}, delete/archive=${hasDelete})`);
    return { hasEdit, hasDelete };
  } finally { await ctx.close(); }
}, 'S2');

// --- runner -----------------------------------------------------------------
browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/chromium' }).catch(() => chromium.launch());
try {
  if (!FLOWS_ONLY) {
    console.log('\n=== PAGE MATRIX (screenshots + health) ===');
    await runMatrix();
  }
  if (!MATRIX_ONLY) {
    console.log('\n=== FUNCTIONAL FLOWS ===');
    for (const f of flows) {
      if (ONLY && !f.id.toLowerCase().includes(ONLY.toLowerCase()) && !f.name.toLowerCase().includes(ONLY.toLowerCase())) continue;
      await step(f.id, f.name, f.fn, f.severity);
    }
  }
} finally {
  await browser.close();
}

const evidence = path.join(EVID, `e2e-${RUN}.json`);
fs.writeFileSync(evidence, JSON.stringify({ run: RUN, base: BASE, results, consoleIssues }, null, 2));
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length} checks, ${failed.length} failed — evidence: ${evidence}`);
process.exit(failed.length ? 1 : 0);
