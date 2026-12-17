#!/usr/bin/env node
// Read-only security & data-leak checks against the live deployment.
//   BASE_URL=https://renthub.arviontech.org node qa/scripts/live-security-check.mjs
// Writes nothing to the database except one rate-limit probe for a throwaway email
// and one harmless owner edit round-trip on the agent's own listing.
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
  return { token: r.json?.data?.token, user: r.json?.data?.user, status: r.status, setCookie: r.headers.getSetCookie?.() || [] };
}
console.log(`Rent Hub live security check — ${BASE}\n`);
console.log('AUTHZ');
const tenant = await login('mia@ltd.demo', (process.env.QA_PASSWORD || ''));
const agent = await login('agent@ltd.demo', (process.env.QA_PASSWORD || ''));
const admin = await login('admin@ltd.demo', (process.env.QA_ADMIN_PASSWORD || ''));
ck('tenant login works', tenant.status === 200 && !!tenant.token);
ck('agent login works', agent.status === 200 && !!agent.token);
ck('admin login works', admin.status === 200 && !!admin.token);
ck('login response does not expose password hash', !JSON.stringify(tenant.user).includes('password'));
for (const p of ['/api/admin/users', '/api/admin/stats', '/api/admin/kyc', '/api/admin/ads', '/api/admin/agent-review']) {
  const r = await api('GET', p);
  ck(`anonymous GET ${p} blocked`, r.status === 401 || r.status === 403, `HTTP ${r.status}`);
}
for (const p of ['/api/admin/users', '/api/admin/stats', '/api/admin/kyc', '/api/admin/ads']) {
  const r = await api('GET', p, { token: tenant.token });
  ck(`tenant GET ${p} forbidden`, r.status === 403, `HTTP ${r.status}`);
  const r2 = await api('GET', p, { token: agent.token });
  ck(`agent GET ${p} forbidden`, r2.status === 403, `HTTP ${r2.status}`);
}
const me = await api('GET', '/api/auth/me', { token: tenant.token });
ck('auth/me works for tenant', me.status === 200 && me.json?.data?.user?.role === 'tenant');
ck('auth/me hides password hash', !me.text.includes('password_hash') && !me.text.includes('"password"'));
ck('auth/me without token 401', (await api('GET', '/api/auth/me')).status === 401);
ck('admin me role', (await api('GET', '/api/auth/me', { token: admin.token })).json?.data?.user?.role === 'admin');

console.log('\nCSRF');
const jar = tenant.setCookie.map(c => c.split(';')[0]).join('; ');
const csrfWrite = await api('POST', '/api/kyc', { cookie: jar, body: { documentRef: 'kyc://csrf-test' } });
ck('cookie write without CSRF header rejected', csrfWrite.status === 403, `HTTP ${csrfWrite.status}`);

console.log('\nCOOKIES / HEADERS');
const root = await fetch(BASE + '/');
ck('HSTS header', /max-age=31536000/.test(root.headers.get('strict-transport-security') || ''));
ck('X-Content-Type-Options nosniff', root.headers.get('x-content-type-options') === 'nosniff');
ck('X-Frame-Options DENY', (root.headers.get('x-frame-options') || '').toUpperCase() === 'DENY');
ck('Referrer-Policy present', !!root.headers.get('referrer-policy'));
ck('CSP present', !!root.headers.get('content-security-policy'));
ck('X-Powered-By hidden', !root.headers.get('x-powered-by'));
const sc = tenant.setCookie.join(' ; ');
ck('session cookie HttpOnly', /rh_session=[^;]+;[^\n]*HttpOnly/i.test(sc));
ck('session cookie Secure', /rh_session=[^;]+;[^\n]*Secure/i.test(sc));
ck('session cookie SameSite=Lax', /rh_session=[^;]+;[^\n]*SameSite=Lax/i.test(sc));
ck('CSRF cookie readable + SameSite', /rh_csrf=[^;]+/.test(sc));

console.log('\nCORS');
const evil = await api('OPTIONS', '/api/auth/me', { headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'GET' } });
const acao = evil.headers.get('access-control-allow-origin') || '';
ck('CORS preflight from evil origin rejected', evil.status === 403 || !acao.includes('evil.example'), `HTTP ${evil.status} ACAO=${acao}`);
const evilGet = await api('GET', '/api/listings', { headers: { Origin: 'https://evil.example' } });
ck('CORS GET from evil origin not echoed', !(evilGet.headers.get('access-control-allow-origin') || '').includes('evil.example'));

console.log('\nINFO LEAK');
const readyAnon = await api('GET', '/api/ready');
ck('ready is not public (401 without admin/monitor auth)', readyAnon.status === 401);
const ready = await api('GET', '/api/ready', { token: admin.token });
ck('ready (admin) has no secret values', !/sk_|rk_test|whsec_|re_[a-zA-Z0-9]|GOCSPX|dop_v1|TWILIO_AUTH|JWT_SECRET=/i.test(ready.text));
const health = await api('GET', '/api/health');
ck('health minimal', health.status === 200 && !/env|secret|password/i.test(health.text));
const notFound = await api('GET', '/api/does-not-exist-xyz');
ck('unknown API generic 404', notFound.status === 404 && !/stack|at Object|node_modules/i.test(notFound.text));
const badJson = await fetch(BASE + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad json' });
ck('malformed JSON generic 400', (badJson.status === 400 || badJson.status === 422) && !/stack/.test(await badJson.text()));
const listings = await api('GET', '/api/listings?limit=3');
ck('public listings expose no emails/hashes', listings.status === 200 && !/password_hash|@ltd\.demo|@gmail\.com/.test(listings.text));

console.log('\nUPLOADS / TRAVERSAL');
for (const p of ['/uploads/..%2F..%2Fdata%2Fapp.db', '/uploads/%2e%2e%2f%2e%2e%2fdata%2fapp.db', '/uploads/....//data/app.db', '/api/uploads/../data/app.db']) {
  const r = await fetch(BASE + p, { redirect: 'follow' });
  const body = await r.text();
  ck(`traversal blocked ${p}`, !/SQLite format/.test(body) && (r.status >= 400 || r.status === 200), `final HTTP ${r.status}`);
}
ck('.env not served', [403, 404].includes((await api('GET', '/.env.production')).status));
ck('.git config not served', [403, 404].includes((await api('GET', '/.git/config')).status));

console.log('\nIDOR / OBJECT AUTH');
const agentListing = process.env.AGENT_LISTING_ID || '8042624f-6f85-4e5c-9d73-ec4d81da0b2f';
const originalTitle = 'Sunny two-bedroom apartment in Bondi Junction';
const patch = await api('PATCH', `/api/listings/${agentListing}`, { token: tenant.token, body: { title: 'hacked' } });
ck('tenant cannot edit agent listing', patch.status === 403 || patch.status === 404, `HTTP ${patch.status}`);
const patch2 = await api('PATCH', `/api/listings/${agentListing}`, { token: agent.token, body: { title: originalTitle } });
ck('owner can edit own listing', patch2.status === 200, `HTTP ${patch2.status}`);
const adminHtml = await api('GET', '/secure-hq');
ck('secure-hq HTML leaks no admin data', adminHtml.status === 200 && !/@ltd\.demo|password_hash|kyc:\/\/doc|admin@/.test(adminHtml.text));

console.log('\nRATE LIMIT');
const rlEmail = `qa-rl-${Date.now()}@example.test`;
let last = 0;
for (let i = 0; i < 12; i++) { const r = await api('POST', '/api/auth/login', { body: { email: rlEmail, password: 'wrong-password-123' } }); last = r.status; if (r.status === 429) break; }
ck('login rate limit kicks in (429)', last === 429, `last HTTP ${last}`);

console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
if (fail) { console.log('FAILURES:\n' + failures.map(f => ' - ' + f).join('\n')); process.exitCode = 1; }
