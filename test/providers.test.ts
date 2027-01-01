import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { anObject, read } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
for (const name of ['PRIME_API_KEY', 'FIREWORKS_API_KEY', 'TOGETHER_API_KEY', 'TINKER_API_KEY', 'RUNPOD_API_KEY']) {
  delete process.env[name];
}
const { IDS, about, connect, disconnect, keyOf, listProviders, signIn } = await import('../server/providers.ts'),
  { loginState } = await import('../server/mcp-login.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
const connected = () =>
  listProviders()
    .filter((p) => p.connected)
    .map((p) => p.id);
const nothing = async () => {};

void test('only a key that the provider accepts is saved, and the page never sees it', async (t) => {
  let status = 401;
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status }));
  await assert.rejects(connect('prime', 'secret-1'), /does not accept/);
  status = 500;
  await assert.rejects(connect('prime', 'secret-1'), /not saved/);
  assert.deepEqual(connected(), []);
  status = 200;
  await connect('prime', ' secret-1\n');
  await connect('tinker', 'secret-2');
  assert.equal(keyOf('prime'), 'secret-1');
  assert.deepEqual(connected(), ['prime', 'tinker']);
  assert.ok(!JSON.stringify(listProviders()).includes('secret'));
  assert.equal(statSync(join(DATA, 'provider-keys.json')).mode & 0o777, 0o600);
  disconnect('prime');
  assert.equal(keyOf('prime'), null);
  assert.deepEqual(connected(), ['tinker']);
  await assert.rejects(connect('nobody', 'x'), /no such provider/);
});

void test('every provider says what it can train, and the number of models is the length of its list', () => {
  for (const id of IDS) {
    const { meta, body } = about(id);
    for (const key of ['techniques', 'weights', 'models', 'data', 'price', 'result', 'agents']) {
      assert.ok(meta[key], `${id}: ${key}`);
    }
    const listed = body.split('\n').filter((l) => l.startsWith('| ')).length - 2,
      said = /^\d+/.exec(meta['models']);
    if (said) {
      assert.equal(listed, Number(said[0]), id);
    }
  }
});

void test('a sign-in in the browser saves the key that RunPod hands over, and only for the request that this server made', async (t) => {
  type Answer = { status: string; apiKey?: string | null } | { errors: Array<{ message: string }> } | 'down' | 'fault';
  let answer: Answer = { status: 'PENDING', apiKey: null },
    made = 0;
  const asked: Array<unknown> = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: { body: string }) => {
    assert.equal(url, 'https://api.runpod.io/graphql');
    if (answer === 'down') {
      throw new TypeError('fetch failed');
    }
    if (answer === 'fault') {
      return new Response('<html>Bad gateway</html>', { status: 502 });
    }
    const { query, variables } = read(anObject, JSON.parse(init.body), 'What was sent');
    if (String(query).startsWith('mutation')) {
      made += 1;
      return Response.json({ data: { createFlashAuthRequest: { id: `request ${made}` } } });
    }
    asked.push(variables);
    return Response.json('errors' in answer ? answer : { data: { flashAuthRequestStatus: answer } });
  });
  const state = async (of: string, now: Answer) => {
      answer = now;
      return loginState(of, nothing);
    },
    waits = { done: false, error: null };
  await assert.rejects(signIn('tinker'), /no sign-in in the browser/);
  answer = 'down';
  await assert.rejects(signIn('runpod'), /could not be reached/);
  answer = { status: 'PENDING' };
  const { login } = await signIn('runpod');
  assert.equal(login.url, 'https://console.runpod.io/flash/login?request=request%201');
  assert.ok(!login.state.includes('request'));

  // Nothing is the end of it while the person has not answered.
  for (const now of [{ status: 'PENDING', apiKey: null }, 'down', 'fault', { status: 'APPROVED' }] as const) {
    assert.deepEqual(await state(login.state, now), waits);
  }
  assert.match((await state(login.state, { status: 'DENIED' })).error ?? '', /refused/);
  assert.match((await state(login.state, { status: 'EXPIRED' })).error ?? '', /ran out/);
  assert.match((await state(login.state, { status: 'CONSUMED' })).error ?? '', /ran out/);
  assert.match(
    (await state(login.state, { errors: [{ message: 'Auth request not found' }] })).error ?? '',
    /RunPod: Auth request not found/,
  );
  assert.equal(keyOf('runpod'), null);

  // A state that this server did not give out asks RunPod nothing, so no page can bring a request of its own.
  const before = asked.length;
  assert.match(
    (await state('request 1', { status: 'APPROVED', apiKey: 'secret-of-somebody' })).error ?? '',
    /too long/,
  );
  assert.deepEqual([asked.length, keyOf('runpod')], [before, null]);

  assert.deepEqual(await state(login.state, { status: 'CONSUMED', apiKey: 'secret-3' }), { done: true, error: null });
  assert.equal(keyOf('runpod'), 'secret-3');
  assert.deepEqual([...new Set(asked.map((a) => JSON.stringify(a)))], ['{"id":"request 1"}']);
  const runpod = listProviders().find((p) => p.id === 'runpod');
  assert.deepEqual([runpod?.connected, runpod?.signIn], ['key', true]);
  assert.ok(!JSON.stringify(listProviders()).includes('secret'));
  disconnect('runpod');

  const again = await signIn('runpod');
  assert.deepEqual(await state(again.login.state, { status: 'APPROVED', apiKey: 'secret-4' }), {
    done: true,
    error: null,
  });
  assert.deepEqual([keyOf('runpod'), asked.at(-1)], ['secret-4', { id: 'request 2' }]);
  disconnect('runpod');
  assert.equal(keyOf('runpod'), null);
});
