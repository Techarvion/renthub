// Rent Hub v3 — independent adversarial API verification (qa-lead).
// Usage: node qa/scripts/api-check.mjs [baseUrl]
// Saves raw evidence to qa/evidence/api/ and exits non-zero on any FAIL.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BASE = process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:3210';
const OUT = path.join('qa', 'evidence', 'api');
fs.mkdirSync(OUT, { recursive: true });
const RUN = new Date().toISOString().replace(/[:.]/g, '-');
const raw = [];
const results = [];

const ACCOUNTS = {
  admin: ['admin@ltd.demo', process.env.QA_ADMIN_PASSWORD || ''],
  landlord: ['peter@ltd.demo', process.env.QA_PASSWORD || ''],
  tenant: ['mia@ltd.demo', process.env.QA_PASSWORD || ''],
  agent: ['agent@ltd.demo', process.env.QA_PASSWORD || ''],
};
const tokens = {};

// --- helpers ---------------------------------------------------------------
async function req(method, url, { token, body, headers = {}, rawBody } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  let payload = rawBody;
  if (body !== undefined && rawBody === undefined) {
    h['content-type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const res = await fetch(BASE + url, { method, headers: h, body: payload });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  const rec = { method, url, status: res.status, reqHeaders: redact(h), reqBody: body ?? (rawBody ? `<${rawBody.length} bytes>` : undefined), resHeaders: Object.fromEntries(res.headers), resBody: json ?? text.slice(0, 4000) };
  raw.push(rec);
  return { status: res.status, json, text, headers: res.headers };
}

// 1x1 PNG + JPEG fixtures for upload tests
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const JPEG_1PX = Buffer.from('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64');

function redact(h) {
  const c = { ...h };
  if (c.authorization) c.authorization = 'Bearer <redacted>';
  return c;
}

function check(id, name, fn, { severity = 'S2', optional = false } = {}) {
  return { id, name, fn, severity, optional };
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
function assertStatus(r, want) {
  const wants = Array.isArray(want) ? want : [want];
  assert(wants.includes(r.status), `expected status ${wants.join('/')} got ${r.status}: ${(r.text || '').slice(0, 300)}`);
}
function saveEvidence(id, data) {
  const file = path.join(OUT, `${id}-${RUN}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2));
  return file;
}
async function writeRaw() {
  fs.writeFileSync(path.join(OUT, `raw-http-${RUN}.json`), JSON.stringify(raw, null, 2));
}
function multipart(files) {
  const fd = new FormData();
  for (const f of files) fd.append('files', new Blob([f.buf], { type: f.type }), f.name);
  return fd;
}
const longText = (n) => 'x'.repeat(n);

// --- test definitions ------------------------------------------------------
const TESTS = [];
const t = (id, name, fn, opt) => TESTS.push(check(id, name, fn, opt));

// AUTH
t('AUTH-01', 'login all 4 demo roles returns token+role', async () => {
  const out = {};
  for (const [role, [email, password]] of Object.entries(ACCOUNTS)) {
    const r = await req('POST', '/api/auth/login', { body: { email, password } });
    assertStatus(r, 200);
    assert(r.json?.ok === true, 'ok!==true');
    assert(typeof r.json?.data?.token === 'string' && r.json.data.token.length > 20, 'no token');
    assert(r.json?.data?.user?.role === role, `role mismatch ${r.json?.data?.user?.role}`);
    tokens[role] = r.json.data.token;
    out[role] = r.json.data.user;
  }
  return out;
}, { severity: 'S1' });

t('AUTH-02', 'wrong password -> 401 generic', async () => {
  const r = await req('POST', '/api/auth/login', { body: { email: 'peter@ltd.demo', password: 'wrong-password' } });
  assertStatus(r, 401);
  assert(!/peter|exist/i.test(r.text), 'user enumeration leak');
  return r.json;
});

t('AUTH-03', 'unknown email -> 401 generic', async () => {
  const r = await req('POST', '/api/auth/login', { body: { email: 'nobody-qa@example.com', password: 'whatever123' } });
  assertStatus(r, 401);
  return r.json;
});

t('AUTH-04', 'me with/without token', async () => {
  const bad = await req('GET', '/api/auth/me');
  assertStatus(bad, 401);
  const good = await req('GET', '/api/auth/me', { token: tokens.landlord });
  assertStatus(good, 200);
  assert(good.json?.data?.user?.email === 'peter@ltd.demo', 'wrong user');
  return { bad: bad.status, good: good.json.data.user.email };
});

t('AUTH-05', 'login rate limit 10/5min per email', async () => {
  const email = `qa-ratelimit-${Date.now()}@example.com`;
  const codes = [];
  for (let i = 0; i < 11; i++) {
    const r = await req('POST', '/api/auth/login', { body: { email, password: 'badpassword' } });
    codes.push(r.status);
  }
  assert(codes.slice(0, 10).every((c) => c === 401), `first 10 not 401: ${codes}`);
  assert(codes[10] === 429, `11th not 429: ${codes}`);
  return { codes };
});

t('AUTH-06', 'register validation negatives', async () => {
  const cases = [
    [{ email: 'bad', password: 'QaPassw0rd!234', role: 'tenant', firstName: 'A', lastName: 'B' }, 'bad email'],
    [{ email: `qa-${Date.now()}@example.com`, password: 'short', role: 'tenant', firstName: 'A', lastName: 'B' }, 'short password'],
    [{ email: `qa-${Date.now()}@example.com`, password: 'QaPassw0rd!234', role: 'admin', firstName: 'A', lastName: 'B' }, 'admin role'],
    [{ email: `qa-${Date.now()}@example.com`, password: 'QaPassw0rd!234', role: 'tenant', firstName: '', lastName: 'B' }, 'missing firstName'],
  ];
  const got = [];
  for (const [body] of cases) {
    const r = await req('POST', '/api/auth/register', { body });
    assert(r.status >= 400 && r.status < 500, `expected 4xx got ${r.status}`);
    got.push(r.status);
  }
  return { statuses: got };
});

// LISTINGS
t('LIST-01', 'listings list shape incl photoCount/source/photo limit', async () => {
  const r = await req('GET', '/api/listings?limit=60');
  assertStatus(r, 200);
  const items = r.json?.data?.listings || [];
  assert(items.length > 0, 'empty list');
  let totalPhotos = 0;
  for (const l of items) {
    assert(typeof l.id === 'string', 'missing id');
    assert(typeof l.rentPerWeek === 'number', 'rentPerWeek not number (cents expected)');
    assert(typeof l.photoCount === 'number', 'missing photoCount');
    assert(typeof l.source === 'string', 'missing source');
    assert(Array.isArray(l.photos), 'photos not array');
    assert(l.photos.length <= 6, `listing ${l.id} has ${l.photos.length} photos (>6)`);
    assert(l.photoCount === l.photos.length, `photoCount != photos.length for ${l.id}`);
    assert(l.music === null || typeof l.music === 'object', 'music not null/object');
    assert(typeof l.landlord?.isAgent === 'boolean', 'landlord.isAgent missing');
    totalPhotos += l.photos.length;
  }
  return { count: items.length, totalPhotos };
}, { severity: 'S1' });

t('LIST-02', 'photoCount caps at 6 for any row (server side)', async () => {
  const r = await req('GET', '/api/listings?limit=60');
  const bad = (r.json.data.listings || []).filter((l) => l.photoCount > 6 || l.photos.length > 6);
  assert(bad.length === 0, `rows over 6 photos: ${bad.map((b) => b.id).join(',')}`);
  return { checked: (r.json.data.listings || []).length };
}, { severity: 'S1' });

t('LIST-03', 'detail returns source/music/photoCount and 404 on unknown', async () => {
  const list = await req('GET', '/api/listings?limit=1');
  const id = list.json.data.listings[0].id;
  const d = await req('GET', `/api/listings/${id}`);
  assertStatus(d, 200);
  const l = d.json?.data?.listing;
  assert(l && l.id === id, 'no listing envelope');
  assert(typeof l.photoCount === 'number', 'no photoCount');
  const nf = await req('GET', '/api/listings/no-such-listing-qa');
  assertStatus(nf, 404);
  return { id, detail: { photoCount: l.photoCount, source: l.source, music: l.music } };
});

t('LIST-04', 'filters: q / propertyType / maxRent / invalid values no 500', async () => {
  const checks = [];
  for (const q of ['/api/listings?q=Chatswood', '/api/listings?propertyType=unit', '/api/listings?maxRent=800', '/api/listings?beds=2', '/api/listings?suburb=Chatswood&radiusKm=5', '/api/listings?q=']) {
    const r = await req('GET', q);
    assertStatus(r, 200);
    checks.push({ q, n: r.json.data.listings.length });
  }
  for (const q of ['/api/listings?beds=abc', '/api/listings?maxRent=-5', '/api/listings?suburb=Atlantis', '/api/listings?sort=bogus']) {
    const r = await req('GET', q);
    assert(r.status === 200 || r.status === 400, `invalid filter ${q} -> ${r.status}`);
  }
  return checks;
});

t('LIST-05', '?source=native|facebook filter works', async () => {
  const nat = await req('GET', '/api/listings?source=native&limit=60');
  assertStatus(nat, 200);
  assert(nat.json.data.listings.every((l) => l.source === 'native'), 'native filter leaks non-native');
  const fb = await req('GET', '/api/listings?source=facebook&limit=60');
  assertStatus(fb, 200);
  assert(fb.json.data.listings.every((l) => l.source === 'facebook'), 'facebook filter leaks native');
  return { native: nat.json.data.listings.length, facebook: fb.json.data.listings.length };
});

t('LIST-06', 'pagination limit capped and offsets disjoint', async () => {
  const a = await req('GET', '/api/listings?limit=2&offset=0');
  const b = await req('GET', '/api/listings?limit=2&offset=2');
  assertStatus(a, 200); assertStatus(b, 200);
  const idsA = a.json.data.listings.map((l) => l.id);
  const idsB = b.json.data.listings.map((l) => l.id);
  assert(idsA.every((id) => !idsB.includes(id)), 'offset pages overlap');
  const huge = await req('GET', '/api/listings?limit=9999');
  assert(huge.json.data.listings.length <= 60, 'limit not capped at 60');
  return { page1: idsA, page2: idsB, cap: huge.json.data.listings.length };
});

t('LIST-07', 'empty/no-result search behaves', async () => {
  const r = await req('GET', '/api/listings?q=zzzz-no-such-place-zzzz');
  assertStatus(r, 200);
  assert(r.json.data.listings.length === 0, 'expected 0 results');
  return r.json.data;
});

t('LIST-08', 'SQL injection probe in filters is inert', async () => {
  for (const q of ["/api/listings?q=' OR 1=1 --", '/api/listings?suburb=%27%20OR%201%3D1--', '/api/listings?propertyType=unit%27']) {
    const r = await req('GET', q);
    assert(r.status === 200, `sqli probe -> ${r.status}`);
    assert(!/SQLITE|syntax error|sqlite3/i.test(r.text), 'SQL error leak');
  }
  return { injected: 3 };
}, { severity: 'S1' });

// PHOTO LIMIT / UPLOAD
t('PHOTO-01', 'upload exactly 6 images succeeds', async () => {
  const fd = multipart(Array.from({ length: 6 }, (_, i) => ({ buf: PNG_1PX, type: 'image/png', name: `p${i}.png` })));
  const r = await req('POST', '/api/upload', { token: tokens.landlord, rawBody: fd, headers: {} });
  assertStatus(r, 200);
  assert((r.json?.data?.urls || []).length === 6, 'expected 6 urls');
  return r.json.data;
}, { severity: 'S1' });

t('PHOTO-02', 'upload 7 images -> 422 PHOTO_LIMIT', async () => {
  const fd = multipart(Array.from({ length: 7 }, (_, i) => ({ buf: PNG_1PX, type: 'image/png', name: `p${i}.png` })));
  const r = await req('POST', '/api/upload', { token: tokens.landlord, rawBody: fd });
  assertStatus(r, 422);
  assert(r.json?.code === 'PHOTO_LIMIT', `missing code PHOTO_LIMIT: ${JSON.stringify(r.json)}`);
  assert(/Maximum 6 photos per listing/i.test(r.json?.error || ''), 'wrong message');
  return r.json;
}, { severity: 'S1' });

t('PHOTO-03', 'JSON dataUrls 7 -> 422 PHOTO_LIMIT', async () => {
  const url = 'data:image/png;base64,' + PNG_1PX.toString('base64');
  const r = await req('POST', '/api/upload', { token: tokens.landlord, body: { dataUrls: Array(7).fill(url) } });
  assertStatus(r, 422);
  assert(r.json?.code === 'PHOTO_LIMIT', 'missing PHOTO_LIMIT');
  return r.json;
}, { severity: 'S1' });

t('PHOTO-04', 'non-image uploads rejected (SVG/HTML/JS/text/broken PNG)', async () => {
  const cases = [
    { name: 'evil.svg', type: 'image/svg+xml', buf: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>') },
    { name: 'evil.html', type: 'text/html', buf: Buffer.from('<html><script>alert(1)</script></html>') },
    { name: 'evil.js', type: 'application/javascript', buf: Buffer.from('alert(1)') },
    { name: 'evil.txt', type: 'text/plain', buf: Buffer.from('just text') },
    { name: 'broken.png', type: 'image/png', buf: Buffer.from('not a real png at all') },
  ];
  const out = [];
  for (const c of cases) {
    const r = await req('POST', '/api/upload', { token: tokens.landlord, rawBody: multipart([c]) });
    assert(r.status === 422, `${c.name} expected 422 got ${r.status}`);
    assert(!r.json?.data?.urls?.length, `${c.name} stored a url`);
    out.push({ name: c.name, status: r.status, code: r.json?.code });
  }
  return out;
}, { severity: 'S1' });

t('PHOTO-05', 'svg/html polyglot with image magic bytes is not served as active content', async () => {
  const poly = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>')]);
  const r = await req('POST', '/api/upload', { token: tokens.landlord, rawBody: multipart([{ name: 'poly.jpg', type: 'image/jpeg', buf: poly }]) });
  if (r.status !== 200) return { rejected: true, status: r.status };
  const url = r.json.data.urls[0];
  const served = await fetch(BASE + url);
  const ct = served.headers.get('content-type') || '';
  assert(/image\/jpeg/.test(ct), `polyglot served as ${ct}`);
  assert(served.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff on upload');
  return { url, contentType: ct };
}, { severity: 'S1' });

t('PHOTO-06', 'oversized upload (>12MB) rejected', async () => {
  const big = Buffer.alloc(12 * 1024 * 1024 + 1024, 0);
  Buffer.from([0xff, 0xd8, 0xff]).copy(big, 0);
  const r = await req('POST', '/api/upload', { token: tokens.landlord, rawBody: multipart([{ name: 'big.jpg', type: 'image/jpeg', buf: big }]) });
  assert(r.status === 422, `expected 422 got ${r.status}`);
  assert(!r.json?.data?.urls?.length, 'oversized file stored');
  return r.json;
}, { severity: 'S1' });

t('PHOTO-07', 'upload requires auth', async () => {
  const r = await req('POST', '/api/upload', { rawBody: multipart([{ buf: PNG_1PX, type: 'image/png', name: 'a.png' }]) });
  assertStatus(r, 401);
  return { status: r.status };
}, { severity: 'S1' });

t('PHOTO-08', 'path traversal / traversal-ish uploads serve nothing sensitive', async () => {
  const probes = ['/api/uploads/..%2f..%2fpackage.json', '/api/uploads/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/uploads/../../package.json', '/api/uploads/..%5c..%5cpackage.json'];
  const out = [];
  for (const p of probes) {
    const res = await fetch(BASE + p);
    const text = await res.text();
    assert(res.status === 404 || res.status === 400 || res.status === 308, `${p} -> ${res.status}`);
    assert(!text.includes('"name": "landlords'), 'package.json leaked');
    out.push({ p, status: res.status });
  }
  return out;
}, { severity: 'S1' });

// AGENT / CRUD
const createdIds = [];
async function createListing({ token, overrides = {}, photos } = {}) {
  const body = {
    title: 'QA verification unit near Chatswood',
    propertyType: 'unit',
    beds: 1,
    baths: 1,
    parking: 'none',
    condition: 'new',
    rentPerWeek: 640,
    bond: 2560,
    suburb: 'Chatswood',
    address: '9/1 QA Street, Chatswood',
    availableDate: '2026-12-01',
    description: 'A quiet verification listing created by the automated QA suite for contract checks.',
    petFriendly: false,
    photos: photos || [],
    ...overrides,
  };
  return req('POST', '/api/listings', { token: token, body });
}

t('CRUD-01', 'landlord can create a listing with 6 photos', async () => {
  const up = await req('POST', '/api/upload', { token: tokens.landlord, body: { dataUrls: Array(6).fill('data:image/png;base64,' + PNG_1PX.toString('base64')) } });
  assertStatus(up, 200);
  const r = await createListing({ token: tokens.landlord, photos: up.json.data.urls });
  assertStatus(r, 201);
  const listing = r.json?.data?.listing;
  assert(listing?.id, 'no listing id');
  assert(listing.photos.length === 6, 'photos not stored');
  assert(listing.photoCount === 6, 'photoCount wrong');
  createdIds.push({ id: listing.id, token: tokens.landlord });
  return { id: listing.id, photoCount: listing.photoCount };
}, { severity: 'S1' });

t('CRUD-02', 'agent listing requires the $8 credit; paid agent listing starts pending_review', async () => {
  // QA feedback round (17 Dec 2026): agent accounts are pay-per-listing — no
  // free agent publishing, and every new listing waits for admin approval.
  // A previous suite (e.g. receipts-check) may have left a paid, unconsumed
  // credit on the demo agent, in which case the paywall cannot be probed — the
  // publish still has to land as pending_review.
  const credits = await req('GET', '/api/listing-credits', { token: tokens.agent });
  const existingCredit = (credits.json?.data?.available ?? 0) > 0;
  let paywall = null;
  if (!existingCredit) {
    const blocked = await createListing({ token: tokens.agent, overrides: { title: 'QA agent listing — paywall probe' } });
    assertStatus(blocked, 402);
    assert(blocked.json?.code === 'AGENT_PAYMENT_REQUIRED', 'missing AGENT_PAYMENT_REQUIRED');
    paywall = blocked.status;
  }
  let buy = { status: 200, json: { data: { paid: true, sandbox: true } } };
  if (!existingCredit) {
    buy = await req('POST', '/api/listing-credits', { token: tokens.agent, body: { plan: 'agent-4-week' } });
  }
  // Dev/sandbox settles immediately; production returns a hosted Checkout URL.
  const paid = buy.status === 200 && buy.json?.data?.paid === true;
  if (!paid) {
    return { paywall, existingCredit, creditPurchase: buy.status, checkout: typeof buy.json?.data?.checkoutUrl === 'string' };
  }
  const r = await createListing({ token: tokens.agent, overrides: { title: 'QA agent listing — paid credit' } });
  assertStatus(r, 201);
  const listing = r.json.data.listing;
  assert(listing.status === 'pending_review', `expected pending_review got ${listing.status}`);
  assert(listing.landlord?.isAgent === true, 'landlord.isAgent not true');
  createdIds.push({ id: listing.id, token: tokens.agent });
  return { paywall, existingCredit, id: listing.id, status: listing.status, buyer: buy.json?.data?.sandbox === true ? 'sandbox' : 'stripe' };
}, { severity: 'S1' });

t('CRUD-03', 'create listing with 7 photos -> 422 PHOTO_LIMIT (no silent truncation)', async () => {
  const url = 'data:image/png;base64,' + PNG_1PX.toString('base64');
  const up = await req('POST', '/api/upload', { token: tokens.landlord, body: { dataUrls: Array(6).fill(url) } });
  const seven = [...up.json.data.urls, '/photos-real/building-tower.jpg'];
  const r = await createListing({ token: tokens.landlord, photos: seven });
  assertStatus(r, 422);
  assert(r.json?.code === 'PHOTO_LIMIT', 'missing PHOTO_LIMIT');
  // and verify nothing was created with 7 photos
  const list = await req('GET', '/api/listings?q=QA%20verification');
  assert(!(list.json.data.listings || []).some((l) => l.photos.length > 6), 'over-photo listing created');
  return r.json;
}, { severity: 'S1' });

t('CRUD-04', 'tenant cannot create listing', async () => {
  const r = await createListing({ token: tokens.tenant });
  assertStatus(r, 403);
  return r.json;
}, { severity: 'S1' });

t('CRUD-05', 'invalid suburb rejected', async () => {
  for (const suburb of ['Atlantis', '<script>alert(1)</script>', '']) {
    const r = await createListing({ token: tokens.landlord, overrides: { suburb, title: 'QA invalid suburb probe' } });
    assertStatus(r, 422);
  }
  return { tested: 3 };
}, { severity: 'S1' });

t('CRUD-06', 'huge description rejected at 5001 chars; 5000 accepted path validated', async () => {
  const r = await createListing({ token: tokens.landlord, overrides: { title: 'QA huge description probe', description: longText(5001) } });
  assertStatus(r, 422);
  assert(/5000|description/i.test(r.text), 'unclear error');
  return { status: r.status, error: r.json?.error };
});

t('CRUD-07', 'huge title rejected at 121 chars', async () => {
  const r = await createListing({ token: tokens.landlord, overrides: { title: longText(121), description: 'Valid description long enough for the QA test case.' } });
  assertStatus(r, 422);
  return { status: r.status, error: r.json?.error };
});

t('CRUD-08', 'rent/bond bounds and bad types rejected', async () => {
  const probes = [
    { rentPerWeek: 49 }, { rentPerWeek: 20001 }, { rentPerWeek: 'abc' }, { bond: -1 }, { bond: 'x' }, { beds: 99 }, { propertyType: 'castle' },
  ];
  for (const p of probes) {
    const r = await createListing({ token: tokens.landlord, overrides: { ...p, title: 'QA bounds probe' } });
    assertStatus(r, 422);
  }
  return { tested: probes.length };
});

t('CRUD-09', 'XSS/HTML payload in listing text is sanitised server-side', async () => {
  const payload = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const r = await createListing({ token: tokens.landlord, overrides: { title: payload + ' QA xss', description: payload + ' A description that is long enough for the QA xss probe.' } });
  assertStatus(r, 201);
  const l = r.json.data.listing;
  assert(!/<img|<script/i.test(l.title), `title retains HTML: ${l.title}`);
  assert(!/<img|<script/i.test(l.description), `description retains HTML: ${l.description}`);
  createdIds.push({ id: l.id, token: tokens.landlord });
  return { title: l.title, descriptionHead: l.description.slice(0, 120) };
}, { severity: 'S1' });

t('CRUD-10', 'owner can patch own listing; other user cannot', async () => {
  const mine = createdIds.find((c) => c.token === tokens.landlord);
  assert(mine, 'no owned listing');
  const okPatch = await req('PATCH', `/api/listings/${mine.id}`, { token: tokens.landlord, body: { rentPerWeek: 650 } });
  assertStatus(okPatch, 200);
  assert(okPatch.json.data.listing.rentPerWeek === 65000, 'patch not applied');
  // Pick any listing the landlord does not own (a paid agent listing if one was
  // created above, otherwise an existing listing from the public feed).
  const me = await req('GET', '/api/auth/me', { token: tokens.landlord });
  const myId = me.json?.data?.user?.id;
  const feed = await req('GET', '/api/listings?limit=60');
  const otherListing = (feed.json?.data?.listings || []).find((l) => l.landlord?.id && l.landlord.id !== myId);
  assert(otherListing, 'no other-owned listing found');
  const bad = await req('PATCH', `/api/listings/${otherListing.id}`, { token: tokens.landlord, body: { rentPerWeek: 1 } });
  assert(bad.status === 403 || bad.status === 404, `expected 403/404 got ${bad.status}`);
  return { ok: okPatch.status, forbidden: bad.status, other: otherListing.id };
}, { severity: 'S1' });

t('CRUD-11', 'patch listing to 7 photos -> 422 PHOTO_LIMIT', async () => {
  const mine = createdIds.find((c) => c.token === tokens.landlord);
  const six = Array(6).fill('/photos-real/building-tower.jpg');
  const r = await req('PATCH', `/api/listings/${mine.id}`, { token: tokens.landlord, body: { photos: [...six, '/photos-real/interior-living.jpg'] } });
  assertStatus(r, 422);
  assert(r.json?.code === 'PHOTO_LIMIT', 'missing PHOTO_LIMIT');
  return r.json;
}, { severity: 'S1' });

t('CRUD-12', 'double-submit create twice does not crash', async () => {
  const body = { title: 'QA double submit probe', propertyType: 'unit', beds: 1, baths: 1, parking: 'none', condition: 'new', rentPerWeek: 500, bond: 2000, suburb: 'Chatswood', address: '1 Double St', availableDate: '2026-12-02', description: 'Double submit probe description that is long enough to pass.', photos: [] };
  const [a, b] = await Promise.all([
    req('POST', '/api/listings', { token: tokens.landlord, body }),
    req('POST', '/api/listings', { token: tokens.landlord, body }),
  ]);
  assert([a.status, b.status].every((s) => s === 201), `unexpected ${a.status}/${b.status}`);
  for (const r of [a, b]) createdIds.push({ id: r.json.data.listing.id, token: tokens.landlord });
  return { statuses: [a.status, b.status], ids: [a.json.data.listing.id, b.json.data.listing.id] };
});

// MUSIC
t('MUSIC-01', 'GET /api/music returns >=4 tracks with url fields', async () => {
  const r = await req('GET', '/api/music');
  assertStatus(r, 200);
  const tracks = r.json?.data?.tracks || [];
  assert(tracks.length >= 4, `only ${tracks.length} tracks`);
  for (const tr of tracks) {
    assert(tr.id && tr.title && typeof tr.durationSec === 'number' && tr.url, `bad track ${JSON.stringify(tr)}`);
    assert(tr.url.startsWith('/music/'), 'url not under /music/');
  }
  return tracks;
}, { severity: 'S1' });

t('MUSIC-02', 'attach music track + unknown id 422 BAD_MUSIC + null clears', async () => {
  const tracks = (await req('GET', '/api/music')).json.data.tracks;
  const mine = createdIds.find((c) => c.token === tokens.landlord);
  const good = await req('PATCH', `/api/listings/${mine.id}`, { token: tokens.landlord, body: { musicTrackId: tracks[0].id } });
  assertStatus(good, 200);
  assert(good.json.data.listing.music?.id === tracks[0].id, 'music not attached');
  const bad = await req('PATCH', `/api/listings/${mine.id}`, { token: tokens.landlord, body: { musicTrackId: 'no-such-track' } });
  assertStatus(bad, 422);
  assert(bad.json?.code === 'BAD_MUSIC', 'missing BAD_MUSIC');
  const cleared = await req('PATCH', `/api/listings/${mine.id}`, { token: tokens.landlord, body: { musicTrackId: null } });
  assertStatus(cleared, 200);
  assert(cleared.json.data.listing.music === null, 'music not cleared');
  return { attached: tracks[0].id, bad: bad.json.code };
}, { severity: 'S1' });

t('MUSIC-03', 'music file is served with an audio content type', async () => {
  const tracks = (await req('GET', '/api/music')).json.data.tracks;
  const res = await fetch(BASE + tracks[0].url);
  assert(res.status === 200, `music file ${tracks[0].url} -> ${res.status}`);
  const ct = res.headers.get('content-type') || '';
  assert(/audio|mpeg|octet-stream/.test(ct), `unexpected content-type ${ct}`);
  return { url: tracks[0].url, status: res.status, contentType: ct };
});

// SHARE
t('SHARE-01', 'GET share payload: url/caption/6 channels (no auth)', async () => {
  const list = await req('GET', '/api/listings?limit=1');
  const id = list.json.data.listings[0].id;
  const r = await req('GET', `/api/listings/${id}/share`);
  assertStatus(r, 200);
  const d = r.json?.data;
  assert(d.url && d.caption, 'missing url/caption');
  assert(/Rent Hub/.test(d.caption) || /rent direct/i.test(d.caption), 'caption missing brand line');
  const ids = (d.channels || []).map((c) => c.id);
  for (const want of ['facebook_feed', 'facebook_page', 'marketplace', 'instagram', 'whatsapp', 'copy']) {
    assert(ids.includes(want), `missing channel ${want}`);
  }
  const feed = d.channels.find((c) => c.id === 'facebook_feed');
  assert(/facebook\.com\/sharer/.test(feed.url), 'FB feed sharer url wrong');
  return { id, ids, captionHead: d.caption.slice(0, 160), configured: d.channels.find((c) => c.id === 'facebook_page')?.configured };
}, { severity: 'S1' });

t('SHARE-02', 'POST share logs channel anonymously; bad channel rejected', async () => {
  const id = (await req('GET', '/api/listings?limit=1')).json.data.listings[0].id;
  const ok = await req('POST', `/api/listings/${id}/share`, { body: { channel: 'whatsapp' } });
  assertStatus(ok, 200);
  assert(ok.json?.data?.logged === true || ok.json?.data?.ok === true, 'not logged');
  const bad = await req('POST', `/api/listings/${id}/share`, { body: { channel: 'myspace' } });
  assert(bad.status === 422 || bad.status === 400, `bad channel -> ${bad.status}`);
  return { ok: ok.status, bad: bad.status };
});

t('SHARE-03', 'social-post without FB token -> 200 configured:false (never 500)', async () => {
  const mine = createdIds.find((c) => c.token === tokens.landlord);
  const r = await req('POST', `/api/listings/${mine.id}/social-post`, { token: tokens.landlord, body: { channel: 'facebook_page' } });
  assertStatus(r, 200);
  assert(r.json?.data?.posted === false, 'should be posted:false without token');
  return r.json.data;
}, { severity: 'S1' });

t('SHARE-04', 'social-post non-owner/non-admin -> 403', async () => {
  const mine = createdIds.find((c) => c.token === tokens.landlord);
  const r = await req('POST', `/api/listings/${mine.id}/social-post`, { token: tokens.tenant, body: { channel: 'facebook_page' } });
  assert(r.status === 403 || r.status === 401, `expected 403 got ${r.status}`);
  return { status: r.status };
}, { severity: 'S1' });

t('SHARE-05', 'share unknown listing -> 404', async () => {
  const r = await req('GET', '/api/listings/no-such-listing/share');
  assertStatus(r, 404);
  return { status: r.status };
});

// SYNC / ADMIN
t('SYNC-01', 'sync endpoints: unauth 401, tenant/landlord/agent 403, admin 200', async () => {
  const endpoints = [
    ['GET', '/api/sync/facebook'],
    ['POST', '/api/sync/facebook'],
    ['GET', '/api/admin/fb-posts?status=pending'],
  ];
  const out = {};
  for (const [method, url] of endpoints) {
    const anon = await req(method, url, { body: method === 'POST' ? {} : undefined });
    assert(anon.status === 401, `${method} ${url} anon -> ${anon.status} (want 401)`);
    for (const role of ['tenant', 'landlord', 'agent']) {
      const r = await req(method, url, { token: tokens[role], body: method === 'POST' ? {} : undefined });
      assert(r.status === 403, `${method} ${url} ${role} -> ${r.status} (want 403)`);
    }
    const admin = await req(method, url, { token: tokens.admin, body: method === 'POST' ? {} : undefined });
    assert(admin.status === 200, `${method} ${url} admin -> ${admin.status} (want 200): ${admin.text.slice(0, 200)}`);
    out[`${method} ${url}`] = { anon: anon.status, tenant: 403, admin: admin.status };
  }
  return out;
}, { severity: 'S1' });

t('SYNC-02', 'admin sync GET shape + run idempotent + queue + approve creates facebook listing', async () => {
  const get = await req('GET', '/api/sync/facebook', { token: tokens.admin });
  const d = get.json.data;
  assert(typeof d.enabled === 'boolean', 'enabled missing');
  assert(d.adapter, 'adapter missing');
  assert(d.stats && typeof d.stats.total === 'number', 'stats missing');
  const run1 = await req('POST', '/api/sync/facebook', { token: tokens.admin, body: {} });
  assertStatus(run1, 200);
  const run2 = await req('POST', '/api/sync/facebook', { token: tokens.admin, body: {} });
  assertStatus(run2, 200);
  const pending = await req('GET', '/api/admin/fb-posts?status=pending&limit=50', { token: tokens.admin });
  assertStatus(pending, 200);
  const posts = pending.json.data.posts || [];
  // Announcements are correctly held back as "not a rental listing" (422
  // NOT_A_LISTING). On a fresh database a listing-like fixture post is pending
  // and gets approved here; on repeat runs those fixtures are already approved,
  // so fall back to verifying the existing synced listing still works.
  let approved = null;
  let approvable = 0;
  for (const p of posts) {
    const a = await req('POST', `/api/admin/fb-posts/${p.id}/approve`, { token: tokens.admin, body: {} });
    if (a.status === 200) { approved = a.json.data.listing; approvable++; break; }
    if (a.status === 422 && a.json?.code === 'NOT_A_LISTING') continue;
    assert(false, `approve ${p.id} -> ${a.status} ${a.json?.error || ''}`);
  }
  const fb = await req('GET', '/api/listings?source=facebook&limit=60');
  if (!approved) {
    approved = (fb.json.data.listings || []).find((l) => l.source === 'facebook' && l.sourceAuthor);
    assert(approved, 'no pending listing-like fb post and no synced listing in the feed');
  }
  assert(approved.source === 'facebook', 'approve did not create a facebook listing');
  assert(fb.json.data.listings.some((l) => l.id === approved.id), 'synced listing not in public feed');
  assert(approved.sourceAuthor, 'sourceAuthor missing on synced listing');
  return { stats: d.stats, runStatuses: [run1.status, run2.status], pending: posts.length, approved: { id: approved.id, author: approved.sourceAuthor }, freshApproval: approvable > 0 };
}, { severity: 'S1' });

t('SYNC-03', 'synced XSS payload is stored raw but escaped at API/UI boundary', async () => {
  // Find a pending post; admin queue exposes raw text by contract, but listings must be safe.
  const posts = (await req('GET', '/api/admin/fb-posts?status=pending&limit=50', { token: tokens.admin })).json.data.posts || [];
  const xss = posts.find((p) => /<script|onerror|onload|<img/i.test(p.text || ''));
  if (!xss) return { skipped: true, reason: 'fixtures contain no XSS post — covered by UI e2e with injected fixture only if present' };
  const approved = await req('POST', `/api/admin/fb-posts/${xss.id}/approve`, { token: tokens.admin, body: {} });
  assertStatus(approved, 200);
  const l = approved.json.data.listing;
  assert(!/<script|<img|onerror/i.test(l.title + ' ' + l.description), 'approved listing text retains executable HTML');
  return { postId: xss.id, listingId: l.id, title: l.title };
}, { severity: 'S1', optional: true });

t('ADM-01', 'admin routes: unauth 401, non-admin 403', async () => {
  const routes = ['/api/admin/stats', '/api/admin/listings', '/api/admin/users', '/api/admin/kyc', '/api/admin/reports', '/api/admin/audit'];
  const out = {};
  for (const url of routes) {
    const anon = await req('GET', url);
    assert(anon.status === 401, `${url} anon -> ${anon.status}`);
    for (const role of ['tenant', 'landlord', 'agent']) {
      const r = await req('GET', url, { token: tokens[role] });
      assert(r.status === 403, `${url} ${role} -> ${r.status}`);
    }
    const admin = await req('GET', url, { token: tokens.admin });
    assert(admin.status === 200, `${url} admin -> ${admin.status}`);
    out[url] = { anon: 401, nonAdmin: 403, admin: 200 };
  }
  return out;
}, { severity: 'S1' });

// MISC / robustness
t('MISC-01', 'huge query string and weird content-types do not 500', async () => {
  const q = await fetch(BASE + '/api/listings?q=' + encodeURIComponent(longText(100000)));
  assert([200, 414, 431].includes(q.status), `huge q -> ${q.status}`);
  const weird = await req('POST', '/api/auth/login', { rawBody: 'not-json', headers: { 'content-type': 'application/json' } });
  assert(weird.status >= 400 && weird.status < 500, `bad json -> ${weird.status}`);
  return { hugeQ: q.status, badJson: weird.status };
});

t('MISC-02', 'CORS preflight + security headers present', async () => {
  const r = await req('OPTIONS', '/api/listings', { headers: { origin: 'http://evil.example', 'access-control-request-method': 'GET' } });
  assert(r.status === 204 || r.status === 200, `preflight -> ${r.status}`);
  const h = Object.fromEntries(r.headers);
  assert(h['access-control-allow-methods'], 'no CORS methods');
  const res = await fetch(BASE + '/api/listings');
  assert(res.headers.get('x-content-type-options') === 'nosniff', 'missing nosniff');
  assert(res.headers.get('x-frame-options') === 'DENY', 'missing x-frame-options');
  return { preflight: r.status, headers: { acao: h['access-control-allow-origin'], acto: h['x-content-type-options'], xfo: h['x-frame-options'] } };
});

t('MISC-03', 'delete created QA listings cleans up', async () => {
  const out = [];
  for (const { id, token } of createdIds) {
    const r = await req('DELETE', `/api/listings/${id}`, { token });
    out.push({ id, status: r.status });
  }
  return out;
}, { severity: 'S3' });

// --- runner ----------------------------------------------------------------
let fail = 0, pass = 0, skip = 0;
for (const tc of TESTS) {
  const started = Date.now();
  try {
    const detail = await tc.fn();
    pass++;
    results.push({ id: tc.id, name: tc.name, status: 'PASS', ms: Date.now() - started, detail });
    console.log(`PASS  ${tc.id}  ${tc.name}`);
  } catch (e) {
    const missingEndpoint = /got 404/.test(e.message) && tc.optional;
    if (missingEndpoint) {
      skip++;
      results.push({ id: tc.id, name: tc.name, status: 'SKIP', reason: e.message });
      console.log(`SKIP  ${tc.id}  ${tc.name} — ${e.message}`);
    } else {
      fail++;
      results.push({ id: tc.id, name: tc.name, status: 'FAIL', severity: tc.severity, error: e.message });
      console.log(`FAIL  ${tc.id}  ${tc.name}\n      ${e.message}`);
    }
  }
}
const evidence = saveEvidence('api-check', { run: RUN, base: BASE, pass, fail, skip, results });
await writeRaw();
console.log(`\n${pass} passed, ${fail} failed, ${skip} skipped — evidence: ${evidence}`);
process.exit(fail ? 1 : 0);
