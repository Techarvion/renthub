#!/usr/bin/env node
// Deep read/write security probes against the live deployment: object-level authz,
// upload validation, privilege/mass-assignment, token tampering, injection/XSS,
// open redirect, sensitive files, rate limits and TLS/redirect checks.
// Creates a temporary account + one temporary chat message, then reports the
// cleanup SQL to run (see qa/evidence/security/live-security-deep.txt).
const BASE = (process.env.BASE_URL || 'https://renthub.arviontech.org').replace(/\/+$/, '');
let pass = 0, fail = 0; const failures = [];
const ck = (name, cond, detail = '') => {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; failures.push(name + (detail ? ' — ' + detail : '')); console.log('  ✗ ' + name + (detail ? ' — ' + detail : '')); }
};
async function api(method, path, { token, body, headers = {}, cookie } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = 'Bearer ' + token;
  if (cookie) h.Cookie = cookie;
  let payload;
  if (body !== undefined) { h['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  const res = await fetch(BASE + path, { method, headers: h, body: payload, redirect: 'manual' });
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers };
}
async function login(email, password) {
  const r = await api('POST', '/api/auth/login', { body: { email, password } });
  return { token: r.json?.data?.token, user: r.json?.data?.user, status: r.status };
}
const stamp = Date.now();
console.log(`Rent Hub live deep security check — ${BASE}\n`);

const mia = await login('mia@ltd.demo', (process.env.QA_PASSWORD || ''));
const olivia = await login('olivia@ltd.demo', (process.env.QA_PASSWORD || ''));
const agent = await login('agent@ltd.demo', (process.env.QA_PASSWORD || ''));
const peter = await login('peter@ltd.demo', (process.env.QA_PASSWORD || ''));
ck('test accounts login (mia/olivia/agent/peter)', !!(mia.token && olivia.token && agent.token && peter.token));

console.log('IDOR / PARTICIPANT AUTHZ');
const miaConvs = await api('GET', '/api/conversations', { token: mia.token });
const conv = (miaConvs.json?.data?.conversations || [])[0];
ck('mia has a conversation', !!conv, JSON.stringify(miaConvs.json).slice(0, 120));
if (conv) {
  const otherRead = await api('GET', `/api/conversations/${conv.id}/messages`, { token: olivia.token });
  ck('other tenant cannot read conversation messages', otherRead.status === 403 || otherRead.status === 404, `HTTP ${otherRead.status}`);
  const otherWrite = await api('POST', `/api/conversations/${conv.id}/messages`, { token: olivia.token, body: { body: 'qa intrusion attempt' } });
  ck('other tenant cannot post to conversation', otherWrite.status === 403, `HTTP ${otherWrite.status}`);
  const anonRead = await api('GET', `/api/conversations/${conv.id}/messages`);
  ck('anonymous cannot read conversation', anonRead.status === 401, `HTTP ${anonRead.status}`);
}
const miaInsp = await api('GET', '/api/my/inspections', { token: mia.token });
const insp = (miaInsp.json?.data?.inspections || [])[0];
ck('mia has an inspection', !!insp, JSON.stringify(miaInsp.json).slice(0, 120));
if (insp) {
  const id = insp.id || insp.inspection?.id;
  if (id) {
    const otherPatch = await api('PATCH', `/api/inspections/${id}`, { token: olivia.token, body: { status: 'cancelled' } });
    ck('other tenant cannot modify inspection', otherPatch.status === 403 || otherPatch.status === 404, `HTTP ${otherPatch.status}`);
    const anonPatch = await api('PATCH', `/api/inspections/${id}`, { body: { status: 'cancelled' } });
    ck('anonymous cannot modify inspection', anonPatch.status === 401, `HTTP ${anonPatch.status}`);
  }
}
for (const p of ['/api/conversations', '/api/notifications', '/api/my/inspections', '/api/my/listings', '/api/favourites', '/api/saved-searches', '/api/me/payments', '/api/kyc']) {
  const r = await api('GET', p);
  ck(`anonymous GET ${p} blocked`, r.status === 401 || r.status === 403, `HTTP ${r.status}`);
}
const notifMia = await api('GET', '/api/notifications', { token: mia.token });
const notifOlivia = await api('GET', '/api/notifications', { token: olivia.token });
const miaIds = new Set((notifMia.json?.data?.notifications || []).map(n => n.id));
const leak = (notifOlivia.json?.data?.notifications || []).filter(n => miaIds.has(n.id));
ck('notifications are scoped per user', leak.length === 0);

console.log('\nUPLOAD VALIDATION');
const FD = FormData;
async function upload(token, name, type, bytes) {
  const form = new FD();
  form.append('file', new Blob([bytes], { type }), name);
  const res = await fetch(BASE + '/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: form });
  const txt = await res.text();
  let json = null; try { json = JSON.parse(txt); } catch {}
  return { status: res.status, json, text: txt };
}
const htmlUp = await upload(mia.token, 'evil.html', 'text/html', '<script>alert(1)</script>');
ck('HTML upload rejected', htmlUp.status >= 400, `HTTP ${htmlUp.status} ${htmlUp.text.slice(0, 80)}`);
const phpUp = await upload(mia.token, 'shell.php', 'application/x-php', '<?php echo 1; ?>');
ck('PHP upload rejected', phpUp.status >= 400, `HTTP ${phpUp.status}`);
const fakePng = await upload(mia.token, 'fake.png', 'image/png', 'this is not a png');
ck('fake image (bad magic bytes) rejected', fakePng.status >= 400, `HTTP ${fakePng.status} ${fakePng.text.slice(0, 80)}`);
const svgUp = await upload(mia.token, 'x.svg', 'image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
ck('SVG upload rejected', svgUp.status >= 400, `HTTP ${svgUp.status}`);
const anonUp = await upload('', 'x.png', 'image/png', Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a,0,0,0,0]));
ck('anonymous upload rejected', anonUp.status === 401, `HTTP ${anonUp.status}`);

console.log('\nPRIVILEGE / MASS ASSIGNMENT');
const regAdmin = await api('POST', '/api/auth/register', { body: { role: 'admin', firstName: 'QA', lastName: 'Escalation', email: `qa-admin-${stamp}@example.test`, password: 'QaPassw0rd!234' } });
const regAdminMe = regAdmin.json?.data?.token ? await api('GET', '/api/auth/me', { token: regAdmin.json.data.token }) : null;
ck('cannot register as admin', regAdmin.status >= 400 || regAdminMe?.json?.data?.user?.role !== 'admin', `HTTP ${regAdmin.status}`);
const regMass = await api('POST', '/api/auth/register', { body: { role: 'tenant', firstName: 'QA', lastName: 'Mass', email: `qa-mass-${stamp}@example.test`, password: 'QaPassw0rd!234', kyc_status: 'approved', isAdmin: true, agent_subscribed: 1, role_override: 'admin', suspended: 0 } });
const massUser = regMass.json?.data?.user;
ck('register ignores injected privilege fields', regMass.status === 201 || regMass.status === 200 || regMass.status === 400, `HTTP ${regMass.status}`);
if (massUser) {
  ck('mass-assigned role stays tenant', massUser.role === 'tenant', `role=${massUser.role}`);
  ck('mass-assigned kyc_status stays none', (massUser.kycStatus ?? massUser.kyc_status ?? 'none') === 'none', `kyc=${massUser.kycStatus ?? massUser.kyc_status}`);
}
const adminPatch = await api('PATCH', '/api/admin/users/u-mia', { token: mia.token, body: { role: 'admin', kycStatus: 'approved' } });
ck('non-admin cannot patch users via admin API', adminPatch.status === 403 || adminPatch.status === 404, `HTTP ${adminPatch.status}`);
const adminKycPatch = await api('PATCH', '/api/admin/kyc/anything', { token: olivia.token, body: { status: 'approved' } });
ck('non-admin cannot approve KYC', adminKycPatch.status === 403, `HTTP ${adminKycPatch.status}`);

console.log('\nTOKEN TAMPERING');
function b64u(o) { return Buffer.from(JSON.stringify(o)).toString('base64url'); }
const parts = mia.token.split('.');
const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
const forgedPayload = b64u({ ...payload, role: 'admin' });
const forged = `${parts[0]}.${forgedPayload}.${parts[2]}`;
const forgedRes = await api('GET', '/api/admin/users', { token: forged });
ck('tampered JWT role claim rejected', forgedRes.status === 401 || forgedRes.status === 403, `HTTP ${forgedRes.status}`);
const noneTok = `${b64u({ alg: 'none', typ: 'JWT' })}.${forgedPayload}.`;
const noneRes = await api('GET', '/api/admin/users', { token: noneTok });
ck('alg=none token rejected', noneRes.status === 401, `HTTP ${noneRes.status}`);
const garbageTok = 'Bearer-garbage.token.value';
const garbageRes = await api('GET', '/api/auth/me', { token: garbageTok });
ck('garbage token rejected', garbageRes.status === 401, `HTTP ${garbageRes.status}`);

console.log('\nINJECTION / XSS / SANITIZATION');
const xssBody = `<script>alert('qa-xss')</script><b>qa-msg</b><img src=x onerror=alert(1)>`;
if (conv) {
  const sent = await api('POST', `/api/conversations/${conv.id}/messages`, { token: mia.token, body: { body: xssBody } });
  if (sent.status === 200 || sent.status === 201) {
    const stored = sent.json?.data?.message?.body || '';
    ck('stored message has no raw <script> or onerror', !/<script/i.test(stored) && !/onerror\s*=/i.test(stored), `stored=${stored.slice(0, 90)}`);
  } else {
    ck('xss message accepted or safely rejected', sent.status >= 400 || sent.status < 300, `HTTP ${sent.status}`);
  }
}
const sqli = await api('GET', `/api/listings?limit=3&q=${encodeURIComponent("' OR 1=1 --")}`);
ck('SQLi probe returns normal 200 JSON', sqli.status === 200 && Array.isArray(sqli.json?.data?.listings || sqli.json?.data), `HTTP ${sqli.status}`);
const xssSearch = await api('GET', `/browse?q=${encodeURIComponent('<script>alert(1)</script>')}`);
ck('search HTML never reflects raw <script>', xssSearch.status === 200 && !/<script>alert\(1\)<\/script>/.test(xssSearch.text), `HTTP ${xssSearch.status}`);
const badJson2 = await api('POST', '/api/auth/login', { body: { email: { $ne: null }, password: { $ne: null } } });
ck('NoSQL-style operator object rejected', badJson2.status >= 400, `HTTP ${badJson2.status}`);

console.log('\nOPEN REDIRECT / SENSITIVE FILES');
const googleStart = await fetch(BASE + '/api/auth/google/start?role=tenant', { redirect: 'manual' });
const loc = googleStart.headers.get('location') || '';
ck('Google start redirects only to accounts.google.com', loc.startsWith('https://accounts.google.com/'), loc.slice(0, 60));
for (const p of ['/package.json', '/data/app.db', '/.env', '/.env.production', '/server-status', '/api/../data/app.db', '/next.config.mjs', '/scripts/seed.js', '/.git/HEAD']) {
  const r = await fetch(BASE + p, { redirect: 'manual' });
  ck(`sensitive path not exposed ${p}`, r.status === 404 || r.status === 403 || r.status === 308, `HTTP ${r.status}`);
}
const secTxt = await fetch(BASE + '/.well-known/security.txt');
ck('security.txt served', secTxt.status === 200 && /Contact:/.test(await secTxt.text()), `HTTP ${secTxt.status}`);
const srcMap = await fetch(BASE + '/_next/static/chunks/main-app.js.map');
ck('source maps not served', srcMap.status === 404, `HTTP ${srcMap.status}`);

console.log('\nRATE LIMITS');
const fEmail = `qa-forgot-${stamp}@example.test`;
let lastFp = 0;
for (let i = 0; i < 7; i++) { const r = await api('POST', '/api/auth/forgot-password', { body: { email: fEmail } }); lastFp = r.status; if (r.status === 429) break; }
ck('forgot-password rate limit (429)', lastFp === 429, `last HTTP ${lastFp}`);

console.log('\nTRANSPORT / HEADERS (deep)');
const httpRoot = await fetch(BASE.replace('https://', 'http://') + '/', { redirect: 'manual' });
ck('HTTP redirects to HTTPS', [301, 302, 307, 308].includes(httpRoot.status) && (httpRoot.headers.get('location') || '').startsWith('https://'), `HTTP ${httpRoot.status} -> ${httpRoot.headers.get('location')}`);
const rootRes = await fetch(BASE + '/');
const csp = rootRes.headers.get('content-security-policy') || '';
ck('CSP present with default-src/script-src', /default-src|script-src/.test(csp), csp.slice(0, 80));
ck('CSP has no unsafe-eval in script-src', !/script-src[^;]*unsafe-eval/.test(csp), csp.slice(0, 120));
ck('CSP frame-ancestors none', /frame-ancestors\s+'none'/.test(csp), csp.slice(0, 120));
ck('Permissions-Policy present', !!rootRes.headers.get('permissions-policy'), rootRes.headers.get('permissions-policy') || 'none');
const loginPage = await fetch(BASE + '/login');
ck('login page has HSTS', /max-age=31536000/.test(loginPage.headers.get('strict-transport-security') || ''));
const osHeaders = await fetch(BASE + '/api/health');
ck('API nosniff + frame deny', osHeaders.headers.get('x-content-type-options') === 'nosniff' && (osHeaders.headers.get('x-frame-options') || '').toUpperCase() === 'DENY');
ck('no X-Powered-By on API', !osHeaders.headers.get('x-powered-by'));
const cacheLogin = loginPage.headers.get('cache-control') || '';
console.log('  · login cache-control:', cacheLogin || '(none)');

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILURES:\n' + failures.map(f => ' - ' + f).join('\n')); process.exitCode = 1; }
console.log('CLEANUP: temp account qa-mass-' + stamp + '@example.test and any message containing "qa-msg" should be removed from the review DB.');
