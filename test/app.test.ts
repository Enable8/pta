import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Hono } from 'hono';

const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  HOME = 'http://127.0.0.1:4320',
  SECRET = 'x'.repeat(32),
  APP = { 'x-pta-app': 'of-the-app' };
Object.assign(process.env, {
  DATA_DIR: DATA,
  PTA_APP: 'of-the-app',
  LOGIN: 'true',
  GITHUB_CLIENT_ID: 'id',
  GITHUB_CLIENT_SECRET: 'secret',
  BETTER_AUTH_SECRET: SECRET,
});
const { openLogin } = await import('../server/login.ts'),
  { headersOf, signInFor } = await import('../server/app.ts');
const login = await openLogin(HOME),
  app = new Hono();
signInFor(app, login, HOME);
after(() => rmSync(DATA, { recursive: true }));
const nameOf = async (headers: Record<string, string>) =>
  (await login.api.getSession({ headers: headersOf(new Request(HOME, { headers })) }))?.user.name ?? null;

void test('a login in the browser reaches the app that asked for it, and nobody else', async () => {
  const { internalAdapter } = await login.$context;
  const user = await internalAdapter.createUser(
      { name: 'Ann', email: 'ann@example.net', emailVerified: true },
      { method: 'oauth' },
    ),
    { token } = await internalAdapter.createSession(user.id);
  const cookie = `other=1; better-auth.session_token=${encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)}`;
  assert.equal(await nameOf({ cookie }), 'Ann');
  assert.equal((await app.request('/app/signed-in', { headers: { cookie } })).status, 400);
  assert.equal((await app.request('/app/sign-in/github')).status, 400);
  assert.equal((await app.request('/api/app/sign-in', { method: 'POST' })).status, 403);

  assert.equal((await app.request('/api/app/sign-in', { method: 'POST', headers: APP })).status, 200);
  const sent = await app.request('/app/sign-in/github');
  assert.equal(sent.status, 302);
  assert.match(sent.headers.get('location') ?? '', /^https:\/\/github\.com\/login/);
  assert.ok(sent.headers.getSetCookie().length);
  assert.equal(await nameOf(APP), null);
  assert.equal((await app.request('/app/signed-in', { headers: { cookie } })).status, 200);
  assert.equal(await nameOf(APP), 'Ann');
  assert.equal(await nameOf({ 'x-pta-app': 'guess' }), null);
  assert.doesNotMatch(readFileSync(join(DATA, 'app-login.json'), 'utf8'), /other/);
  assert.equal((await app.request('/app/signed-in', { headers: { cookie } })).status, 400);

  await app.request('/api/app/sign-out', { method: 'POST', headers: APP });
  assert.equal(await nameOf(APP), null);
  assert.equal(await nameOf({ cookie }), null);
});
