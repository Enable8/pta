import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { JsonObject } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
for (const name of ['EXA', 'FIRECRAWL', 'TAVILY', 'BRAVE', 'PARALLEL']) {
  delete process.env[`${name}_API_KEY`];
}
const { chosen, connectEngine, disconnectEngine, listEngines, searchWeb } = await import('../server/search.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
const connected = () =>
  listEngines()
    .filter((e) => e.connected)
    .map((e) => e.id);

void test('an empty search tells a right key from a wrong one, also at Brave, which answers 422 to both', async (t) => {
  let status = 401,
    body = '{}';
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }));
  await assert.rejects(connectEngine('exa', 'secret'), /does not accept/);
  status = 422;
  body = '{"error":{"code":"SUBSCRIPTION_TOKEN_INVALID"}}';
  await assert.rejects(connectEngine('brave', 'secret'), /does not accept/);
  status = 500;
  await assert.rejects(connectEngine('exa', 'secret'), /not saved/);
  assert.deepEqual(connected(), []);
  assert.throws(() => chosen('exa'), /on the page Connectors/);
  status = 422;
  body = '{"error":{"code":"VALIDATION"}}';
  await connectEngine('brave', 'secret');
  assert.deepEqual(connected(), ['brave']);
  assert.equal(chosen('brave').id, 'brave');
  assert.throws(() => chosen('exa'), /Exa is not connected. Connected: brave/);
  assert.ok(!JSON.stringify(listEngines()).includes('secret'));
  disconnectEngine('brave');
  assert.deepEqual(connected(), []);
});

void test('the results of every provider come out in one form, and one failed search keeps the others', async (t) => {
  const page = { title: 'A page', url: 'https://example.com' },
    want = { ...page, text: 'words' };
  const answers: Record<string, JsonObject> = {
    exa: { results: [{ ...page, highlights: ['words'], publishedDate: '2026-01-02' }] },
    firecrawl: { data: { web: [{ ...page, description: 'words' }] } },
    tavily: { results: [{ ...page, content: 'words', published_date: null }] },
    brave: { grounding: { generic: [{ ...page, snippets: ['words'] }] } },
    parallel: { results: [{ ...page, excerpts: ['words'] }] },
  };
  let now = '';
  t.mock.method(globalThis, 'fetch', async (request: Request) =>
    ((await request.clone().text()) + request.url).includes('broken')
      ? new Response('no', { status: 500 })
      : Response.json(answers[now]),
  );
  for (const id of Object.keys(answers)) {
    now = id;
    await connectEngine(id, 'secret');
    assert.deepEqual(
      await searchWeb(id, ['fine']),
      [{ query: 'fine', results: [id === 'exa' ? { ...want, date: '2026-01-02' } : want] }],
      id,
    );
  }
  const [first, second] = await searchWeb('tavily', ['broken', 'fine']);
  assert.ok('error' in first && 'results' in second);
});

void test('the key of Daytona is checked where every account can ask, not in the list of sandboxes, which some may not read', async (t) => {
  const { connectSandbox, disconnectSandbox, listSandboxes } = await import('../server/sandbox.ts');
  t.mock.method(
    globalThis,
    'fetch',
    async (url: string) => new Response('{}', { status: url.endsWith('/api-keys/current') ? 200 : 410 }),
  );
  await connectSandbox('daytona', 'secret');
  assert.equal(listSandboxes().find((s) => s.id === 'daytona')?.connected, 'key');
  disconnectSandbox('daytona');
});
