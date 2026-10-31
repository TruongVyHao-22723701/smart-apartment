// Run against synthetic accounts only. Credentials stay in memory and are never printed.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

export async function smoke(login, password) {
  assert(login && password, 'Set DEMO_LOGIN and DEMO_PASSWORD to a synthetic account');
  const origin = process.env.DEMO_ORIGIN ?? 'https://127.0.0.1:8443';
  assert.equal(new URL(origin).protocol, 'https:');
  assert(process.env.DEMO_CA_FILE, 'Set DEMO_CA_FILE to the exported public root.crt');
  const ca = readFileSync(process.env.DEMO_CA_FILE);
  const request = (path, method = 'GET', headers = {}, body) =>
    new Promise((resolve, reject) => {
      const req = https.request(new URL(path, origin), { method, ca, headers }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (part) => {
          text += part;
        });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text }));
      });
      req.setTimeout(10_000, () => req.destroy(new Error('HTTPS request timed out')));
      req.on('error', reject);
      req.end(body);
    });
  const health = await request('/api/v1/health');
  assert.equal(health.status, 200);
  assert.match(health.headers['cache-control'], /no-store/);
  const web = await request('/');
  assert.equal(web.status, 200);
  assert.match(web.text, /<html/);
  const route = await request('/admin/accounts');
  assert.equal(route.text, web.text, 'SPA fallback');
  assert.equal((await request('/api/v1/does-not-exist')).status, 404);
  assert.equal((await request('/files/private-image')).status, 404);
  const json = { 'content-type': 'application/json', origin, 'sec-fetch-site': 'same-origin' };
  const body = JSON.stringify({ login_id: login, password });
  assert.equal(
    (
      await request(
        '/api/v1/auth/login',
        'POST',
        { ...json, origin: 'https://foreign.invalid' },
        body,
      )
    ).status,
    403,
  );
  const logged = await request('/api/v1/auth/login', 'POST', json, body);
  assert.equal(logged.status, 200, 'synthetic login through TLS proxy');
  const cookies = logged.headers['set-cookie'];
  assert.equal(cookies.length, 2);
  for (const cookie of cookies) {
    assert.match(cookie, /^__Host-/);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; Path=\//);
    assert.match(cookie, /; SameSite=Lax/);
    assert.doesNotMatch(cookie, /; Domain=/i);
  }
  assert.match(
    cookies.find((c) => c.startsWith('__Host-sa_sid=')),
    /; HttpOnly/,
  );
  const authenticated = { ...json, cookie: cookies.map((c) => c.split(';')[0]).join('; ') };
  assert.equal((await request('/api/v1/auth/me', 'GET', authenticated)).status, 200);
  assert.equal((await request('/api/v1/auth/logout', 'POST', authenticated)).status, 403);
  assert.equal(
    (await request('/api/v1/auth/logout', 'POST', { ...authenticated, 'x-csrf-token': 'wrong' }))
      .status,
    403,
  );
  const csrf = JSON.parse(logged.text).csrf_token;
  assert.equal(
    (await request('/api/v1/auth/logout', 'POST', { ...authenticated, 'x-csrf-token': csrf }))
      .status,
    204,
  );
  assert.equal((await request('/api/v1/auth/me', 'GET', authenticated)).status, 401);
  console.log(
    'PASS: trusted TLS, web build/SPA, API/file routing, secure cookies, Origin, CSRF, logout',
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await smoke(process.env.DEMO_LOGIN, process.env.DEMO_PASSWORD);
}
