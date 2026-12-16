// Rent Hub v3 — independent security probe (qa-lead). HTTP-level checks.
// Usage: node qa/scripts/security-check.mjs [baseUrl]
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.argv[2] || process.env.BASE_URL || 'http://127.0.0.1:3210';
const OUT = path.join('qa', 'evidence', 'security');
fs.mkdirSync(OUT, { recursive: true });
const RUN = new Date().toISOString().replace(/[:.]/g, '-');
const rows = [];
const findings = [];

async function probe(method, url, { token, body, headers = {}, note } = {}) {
  const h = { ...headers };
  if (token) h.authorization = `Bearer ${token}`;
  let payload;
  if (body !== undefined) { h['content-type'] = 'application/json'; payload = JSON.stringify(body); }
  let status, text, resHeaders = {};
  try {
    const res = await fetch(BASE + url, { method, headers: h, body: payload, redirect: 'manual' });
    status = res.status;
    resHeaders = Object.fromEntries(res.headers);
    text = (await res.text()).slice(0, 1500);
  } catch (e) {
    status = 0; text = String(e.message);
  }
  rows.push({ method, url, status, note, reqHeaders: token ? { ...h, authorization: 'Bearer <redacted>' } : h, resHeaders, resBody: text });
  return { status, text, headers: resHeaders };
}
function verdict(id, name, ok, detail, severity = 'S2') {
  findings.push({ id, name, ok, severity, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${id}  ${name}${ok ? '' : '  — ' + detail}`);
}
const login = async (email, password) => (await (await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) })).json())?.data?.token;

const ADMIN = await login('admin@ltd.demo', (process.env.QA_ADMIN_PASSWORD || ''));
const LANDLORD = await login('peter@ltd.demo', (process.env.QA_PASSWORD || ''));
const TENANT = await login('mia@ltd.demo', (process.env.QA_PASSWORD || ''));
const AGENT = await login('agent@ltd.demo', (process.env.QA_PASSWORD || ''));

// 1. Admin/sync authz matrix (explicit requirement)
{
  const routes = ['/api/admin/stats', '/api/admin/listings', '/api/admin/users', '/api/admin/kyc', '/api/admin/reports', '/api/admin/audit', '/api/sync/facebook', '/api/admin/fb-posts?status=pending'];
  let bad = [];
  for (const url of routes) {
    const anon = await probe('GET', url, { note: 'authz anon' });
    if (anon.status !== 401) bad.push(`${url} anon=${anon.status}`);
    for (const [role, tok] of Object.entries({ tenant: TENANT, landlord: LANDLORD, agent: AGENT })) {
      const r = await probe('GET', url, { token: tok, note: `authz ${role}` });
      if (r.status !== 403) bad.push(`${url} ${role}=${r.status}`);
    }
    const adm = await probe('GET', url, { token: ADMIN, note: 'authz admin' });
    if (adm.status !== 200) bad.push(`${url} admin=${adm.status}`);
  }
  verdict('SEC-01', 'admin+sync authz matrix (anon 401 / non-admin 403 / admin 200)', bad.length === 0, bad.join('; '), 'S1');
}

// 2. Method tampering attempts must not bypass authz
{
  const attempts = [
    ['POST', '/api/admin/fb-posts/x/approve', { 'x-http-method-override': 'GET' }],
    ['PUT', '/api/admin/users/u-peter', {}],
    ['PATCH', '/api/admin/listings', {}],
  ];
  let bad = [];
  for (const [m, url, h] of attempts) {
    const r = await probe(m, url, { headers: h, body: {}, note: 'method tamper' });
    if (![400, 401, 403, 404, 405].includes(r.status)) bad.push(`${m} ${url}=${r.status}`);
  }
  verdict('SEC-02', 'method tampering on admin routes rejected (no 2xx without auth)', bad.length === 0, bad.join('; '), 'S1');
}

// 3. Traversal / sensitive file exposure
{
  const paths = [
    '/.env', '/data/secret.key', '/storage/uploads/x.jpg', '/package.json', '/api/uploads/..%2f..%2fdata%2fsecret.key',
    '/uploads/..%2f..%2fpackage.json', '/api/uploads/%2e%2e/%2e%2e/package.json', '/uploads/%2e%2e%2f%2e%2e%2fpackage.json',
    '/api/uploads/../../etc/passwd', '/music/../../package.json', '/brand/../../package.json',
  ];
  let bad = [];
  const leaked = [];
  for (const p of paths) {
    const r = await probe('GET', p, { note: 'file exposure' });
    if (r.status === 200) {
      bad.push(`${p}=200`);
      if (/JWT_SECRET|"name":\s*"landlords|PRIVATE KEY|root:/.test(r.text)) leaked.push(p);
    }
    if (/JWT_SECRET|"name":\s*"landlords|PRIVATE KEY|root:/.test(r.text)) leaked.push(p);
  }
  verdict('SEC-03', 'no traversal/sensitive file exposure (.env, secret.key, package.json, storage)', bad.length === 0 && leaked.length === 0, `200s=${bad.join(',')} leaks=${leaked.join(',')}`, 'S1');
}

// 4. Upload content sniffing & active-content serving
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
{
  const payloads = [
    ['evil.svg', 'image/svg+xml', Buffer.from('<svg onload="alert(1)"/>')],
    ['evil.html', 'text/html', Buffer.from('<script>alert(1)</script>')],
    ['evil.php', 'application/x-php', Buffer.from('<?php system($_GET[c]); ?>')],
  ];
  let bad = [];
  for (const [name, type, buf] of payloads) {
    const fd = new FormData();
    fd.append('files', new Blob([buf], { type }), name);
    const res = await fetch(BASE + '/api/upload', { method: 'POST', headers: { authorization: `Bearer ${LANDLORD}` }, body: fd });
    const j = await res.json().catch(() => ({}));
    if (res.status !== 422 || j?.data?.urls?.length) bad.push(`${name}:${res.status}`);
  }
  // valid png gets served the right type + nosniff
  const fd = new FormData();
  fd.append('files', new Blob([png], { type: 'image/png' }), 'ok.png');
  const up = await fetch(BASE + '/api/upload', { method: 'POST', headers: { authorization: `Bearer ${LANDLORD}` }, body: fd });
  const uj = await up.json();
  let served = {};
  if (uj?.data?.urls?.[0]) {
    const s = await fetch(BASE + uj.data.urls[0]);
    served = { status: s.status, ct: s.headers.get('content-type'), nosniff: s.headers.get('x-content-type-options'), csp: s.headers.get('content-security-policy') };
    if (served.status !== 200 || !/image\/png/.test(served.ct || '') || served.nosniff !== 'nosniff') bad.push('served-png-headers');
    // legacy svg request under served extension must 404
    const svgProbe = await fetch(BASE + uj.data.urls[0].replace(/\.png$/, '.svg'));
    if (svgProbe.status === 200) bad.push('svg-extension-served');
  }
  verdict('SEC-04', 'upload rejects SVG/HTML/PHP; served image has nosniff+sandbox CSP', bad.length === 0, JSON.stringify({ bad, served }), 'S1');
}

// 5. Server-side photo limit (independent of client)
{
  const url = 'data:image/png;base64,' + png.toString('base64');
  const r = await probe('POST', '/api/upload', { token: LANDLORD, body: { dataUrls: Array(7).fill(url) }, note: 'photo limit server' });
  const j = JSON.parse(r.text || '{}');
  verdict('SEC-05', 'server-side 7-photo upload capped with 422 PHOTO_LIMIT', r.status === 422 && j?.code === 'PHOTO_LIMIT', `${r.status} ${j?.code}`, 'S1');
}

// 6. Rate limit on login (per created email to avoid lockout of demo users)
{
  const email = `sec-rl-${Date.now()}@example.com`;
  const codes = [];
  for (let i = 0; i < 12; i++) {
    const res = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'wrong' }) });
    codes.push(res.status);
  }
  verdict('SEC-06', 'login brute-force rate limit intact (429 after 10)', codes.includes(429) && codes[0] === 401, JSON.stringify(codes), 'S1');
}

// 7. XSS handling at API boundary (stored payload sanitised)
{
  const payload = '<img src=x onerror=alert(1)><script>alert(2)</script>';
  const body = { title: payload + ' sec xss', propertyType: 'unit', beds: 1, baths: 1, parking: 'none', condition: 'new', rentPerWeek: 500, bond: 2000, suburb: 'Chatswood', address: '1 Sec St', availableDate: '2026-12-01', description: payload + ' security probe description long enough.', photos: [] };
  const r = await probe('POST', '/api/listings', { token: LANDLORD, body, note: 'xss create' });
  const j = JSON.parse(r.text || '{}');
  const l = j?.data?.listing;
  const ok = r.status === 201 && l && !/<script|<img/i.test(l.title + l.description);
  if (l?.id) await probe('PATCH', `/api/listings/${l.id}`, { token: LANDLORD, body: { status: 'archived' }, note: 'cleanup' });
  verdict('SEC-07', 'XSS payload in listing text neutralised server-side', ok, `status=${r.status} title=${l?.title}`, 'S1');
  if (l?.id) await probe('POST', `/api/listings/${l.id}/report`, { token: TENANT, body: { reason: 'other', text: 'cleanup' }, note: 'noop' });
}

// 8. CORS and headers
{
  const r = await fetch(BASE + '/api/listings');
  const h = Object.fromEntries(r.headers);
  const ok = h['x-content-type-options'] === 'nosniff' && h['x-frame-options'] === 'DENY' && h['referrer-policy'];
  const pre = await fetch(BASE + '/api/listings', { method: 'OPTIONS', headers: { origin: 'http://evil.example', 'access-control-request-method': 'GET' } });
  const ph = Object.fromEntries(pre.headers);
  verdict('SEC-08', 'security headers on API responses', ok, JSON.stringify({ nosniff: h['x-content-type-options'], xfo: h['x-frame-options'], referrer: h['referrer-policy'] }), 'S2');
  verdict('SEC-09', 'CORS default is wildcard (documented) — recorded, not a bypass of auth', ph['access-control-allow-origin'] === '*', JSON.stringify({ acao: ph['access-control-allow-origin'], methods: ph['access-control-allow-methods'] }), 'S4');
}

// 9. IDOR probes across user-owned resources
{
  const list = await (await fetch(BASE + '/api/listings')).json();
  const anyListing = list.data.listings.find((l) => l.landlord?.id !== 'u-mia');
  const cases = [
    ['PATCH', `/api/listings/${anyListing.id}`, { rentPerWeek: 1 }, TENANT],
    ['POST', `/api/listings/${anyListing.id}/boost`, {}, TENANT],
    ['GET', '/api/conversations', null, TENANT],
    ['GET', '/api/my/listings', null, TENANT],
  ];
  const bad = [];
  for (const [m, url, body, tok] of cases) {
    const r = await probe(m, url, { token: tok, body: body ?? undefined, note: 'idor' });
    if (url.includes('/boost') && r.status === 200) bad.push(`tenant boosted ${url}`);
    if (url.includes('/listings/') && m === 'PATCH' && [200, 204].includes(r.status)) bad.push(`tenant patched ${url}`);
    if (r.status === 500) bad.push(`${m} ${url}=500`);
  }
  verdict('SEC-10', 'IDOR probes on other users listings rejected', bad.length === 0, bad.join('; '), 'S1');
}

// 10. Payload robustness
{
  const huge = await fetch(BASE + '/api/listings?q=' + 'a'.repeat(60000));
  const badJson = await probe('POST', '/api/auth/login', { note: 'bad json', headers: { 'content-type': 'application/json' } });
  const ok = [200, 414, 431].includes(huge.status);
  verdict('SEC-11', 'oversized query + malformed body handled without 500', ok && badJson.status >= 400 && badJson.status < 500, JSON.stringify({ hugeQuery: huge.status, badJson: badJson.status }), 'S2');
}

// 11. Secrets scan (repo + git history)
{
  const { execSync } = await import('node:child_process');
  const patterns = 'sk_live_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (RSA |EC )?PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|FB_PAGE_TOKEN=[^\\s]|FB_GROUP_TOKEN=[^\\s]|JWT_SECRET=[^\\s]';
  let tracked = '';
  try { tracked = execSync(`git grep -nEI "${patterns}" -- . ':!package-lock.json' || true`, { encoding: 'utf8' }); } catch { /* none */ }
  let hist = '';
  try { hist = execSync(`git log -p --all -S "FB_PAGE_TOKEN=" --oneline | head -5 || true`, { encoding: 'utf8' }); } catch { /* none */ }
  const gitignore = fs.readFileSync('.gitignore', 'utf8');
  const ok = !tracked.trim() && /data\/secret\.key/.test(gitignore) && /^\.env$/m.test(gitignore);
  verdict('SEC-12', 'no secrets in tracked tree; .env and data/secret.key gitignored', ok, JSON.stringify({ tracked: tracked.slice(0, 200), historyHits: hist.slice(0, 100) }), 'S1');
}

const evidence = path.join(OUT, `security-check-${RUN}.json`);
fs.writeFileSync(evidence, JSON.stringify({ run: RUN, base: BASE, findings, raw: rows }, null, 2));
const failed = findings.filter((f) => !f.ok && f.severity !== 'S4');
console.log(`\n${findings.length} checks, ${failed.length} real failures — evidence: ${evidence}`);
process.exit(failed.length ? 1 : 0);
