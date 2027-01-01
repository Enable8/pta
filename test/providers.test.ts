import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
for (const name of ['PRIME_API_KEY', 'FIREWORKS_API_KEY', 'TOGETHER_API_KEY', 'TINKER_API_KEY', 'RUNPOD_API_KEY']) {
  delete process.env[name];
}
const { IDS, about, connect, disconnect, keyOf, listProviders, signIn } = await import('../server/providers.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
const connected = () =>
  listProviders()
    .filter((p) => p.connected)
    .map((p) => p.id);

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

void test('a sign-in opens the page of RunPod for a new request, and saves nothing by itself', async (t) => {
  let up = true;
  t.mock.method(globalThis, 'fetch', async () => {
    if (!up) {
      throw new TypeError('fetch failed');
    }
    return Response.json({ data: { createFlashAuthRequest: { id: 'request 1' } } });
  });
  await assert.rejects(signIn('tinker'), /no sign-in in the browser/);
  assert.deepEqual(await signIn('runpod'), { url: 'https://console.runpod.io/flash/login?request=request%201' });
  assert.equal(keyOf('runpod'), null);
  up = false;
  await assert.rejects(signIn('runpod'), /could not be reached/);
});
