import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { serve } from '@hono/node-server';
import { McpServer, createMcpHandler, fromJsonSchema } from '@modelcontextprotocol/server';
import { stringIn } from '../server/shapes.ts';
import type { JsonObject, Update } from '../server/shapes.ts';

/** An MCP server with a login of its own, on this computer. It accepts each refresh token once, as Linear does. */
const handler = createMcpHandler(() => {
  const it = new McpServer({ name: 'desk', version: '1.0.0' });
  it.registerTool(
    'list_issues',
    {
      description: 'Lists issues',
      annotations: { readOnlyHint: true },
      inputSchema: fromJsonSchema<JsonObject>({ type: 'object' }),
    },
    () => ({ content: [{ type: 'text', text: 'ENG-1' }] }),
  );
  // Pages of two, and each issue in full only on its own, as real systems do.
  it.registerTool(
    'page_issues',
    {
      description: 'Pages',
      annotations: { readOnlyHint: true },
      inputSchema: fromJsonSchema<JsonObject>({ type: 'object' }),
    },
    ({ after }) => {
      const from = Number(after ?? 0),
        all = [1, 2, 3, 4, 5].map((n) => ({
          key: `ENG-${n}`,
          title: `Issue ${n}`,
          state: { name: n % 2 ? 'Done' : 'Open' },
        }));
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              issues: all.slice(from, from + 2),
              page: { next: from + 2 < all.length ? String(from + 2) : null },
            }),
          },
        ],
      };
    },
  );
  it.registerTool(
    'get_issue',
    {
      description: 'One',
      annotations: { readOnlyHint: true },
      inputSchema: fromJsonSchema<JsonObject>({ type: 'object' }),
    },
    ({ key }) => ({ content: [{ type: 'text', text: JSON.stringify({ key, comments: [`About ${String(key)}`] }) }] }),
  );
  it.registerTool(
    'delete_issue',
    { description: 'Deletes', inputSchema: fromJsonSchema<JsonObject>({ type: 'object' }) },
    () => ({ content: [{ type: 'text', text: 'Gone' }] }),
  );
  return it;
});
let home = '',
  turn = 0,
  renewals = 0,
  access = 'none',
  refresh = 'none',
  challenge = '';
const registered: Array<unknown> = [];
function tokens(): Response {
  turn++;
  access = `access-secret-${turn}`;
  refresh = `refresh-secret-${turn}`;
  return Response.json({ access_token: access, refresh_token: refresh, token_type: 'Bearer', expires_in: 3600 });
}
async function answer(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === '/.well-known/oauth-protected-resource/mcp') {
    return Response.json({
      resource: `${home}/mcp`,
      authorization_servers: [home],
      scopes_supported: ['read', 'write'],
    });
  }
  if (pathname === '/.well-known/oauth-authorization-server') {
    return Response.json({
      issuer: home,
      authorization_endpoint: `${home}/authorize`,
      token_endpoint: `${home}/token`,
      registration_endpoint: `${home}/register`,
      response_types_supported: ['code'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none'],
      authorization_response_iss_parameter_supported: true,
    });
  }
  if (pathname === '/register') {
    const asked: unknown = await request.json();
    registered.push(asked);
    return Response.json({ client_id: 'us', redirect_uris: [BACK] }, { status: 201 });
  }
  if (pathname === '/token') {
    const form = new URLSearchParams(await request.text());
    if (form.get('grant_type') === 'refresh_token') {
      renewals++;
      return form.get('refresh_token') === refresh
        ? tokens()
        : Response.json({ error: 'invalid_grant' }, { status: 400 });
    }
    const right =
      form.get('code') === 'the-code' &&
      createHash('sha256')
        .update(form.get('code_verifier') ?? '')
        .digest('base64url') === challenge;
    return right ? tokens() : Response.json({ error: 'invalid_grant' }, { status: 400 });
  }
  if (pathname !== '/mcp') {
    return new Response('no', { status: 404 });
  }
  return request.headers.get('authorization') === `Bearer ${access}`
    ? handler.fetch(request)
    : new Response('no', { status: 401 });
}
const BACK = 'http://127.0.0.1:4320/signed-in/mcp';
const close = await new Promise<() => void>((ready) => {
  const it = serve({ port: 0, hostname: '127.0.0.1', fetch: answer }, ({ port }) => {
    home = `http://127.0.0.1:${port}`;
    ready(() => it.close());
  });
});
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env['DATA_DIR'] = DATA;
for (const name of ['GOOGLE_CLIENT_ID', 'GITHUB_CLIENT_ID']) {
  delete process.env[name];
}
const mcp = await import('../server/mcp.ts'),
  { endLogin, loginState, rightsOf } = await import('../server/mcp-login.ts'),
  { pack, unpack } = await import('../server/mount.ts');
after(async () => {
  await mcp.closeMcp();
  await handler.close();
  close();
  rmSync(DATA, { recursive: true });
});

const nothing = async () => undefined;
/** Asks for the login. Gives what the browser is sent to, and what it comes back with. */
async function begin() {
  const { login } = await mcp.addMcp({ url: `${home}/mcp`, name: 'Desk' }, BACK);
  assert.ok(login);
  const { searchParams: asked } = new URL(login.url);
  challenge = asked.get('code_challenge') ?? '';
  return {
    asked,
    state: login.state,
    back: (more: Record<string, string>) => new URLSearchParams({ state: login.state, iss: home, ...more }),
  };
}

void test('a server that wants a login is saved only after it, and is asked for reading alone', async () => {
  const { asked, state, back } = await begin();
  assert.equal(asked.get('scope'), 'read');
  assert.equal(asked.get('redirect_uri'), BACK);
  assert.match(JSON.stringify(registered.at(-1)), /"scope":"read"/);
  assert.deepEqual([mcp.listMcp(), await loginState(state, nothing)], [[], { done: false, error: null }]);
  assert.equal(await endLogin(new URLSearchParams({ state: 'made-up', code: 'the-code' }), nothing), false);
  assert.equal(await endLogin(back({ code: 'the-code' }), nothing), true);
  assert.deepEqual(await loginState(state, nothing), { done: true, error: null });
  assert.equal(await endLogin(back({ code: 'the-code' }), nothing), false, 'it counts once');
  const [it] = mcp.listMcp();
  assert.deepEqual([it?.id, it?.signed, it?.keyed, it?.tools.length], ['desk', true, false, 4]);
  assert.doesNotMatch(JSON.stringify(mcp.listMcp()), /secret/);
});
void test('a login that was refused, or comes from another place, saves nothing', async () => {
  const answers: Array<Record<string, string>> = [
    { error: 'access_denied' },
    { code: 'wrong' },
    { code: 'the-code', iss: 'https://evil.example.com' },
  ];
  for (const more of answers) {
    const { state, back } = await begin();
    assert.equal(await endLogin(back(more), nothing), false);
    assert.match((await loginState(state, nothing)).error ?? '', /did not work/);
  }
  assert.equal(mcp.listMcp().length, 1);
});
void test('calls at the same time renew a login once, and one that cannot be renewed says so', async () => {
  const ask = async () => (await mcp.resultOf('desk', 'list_issues', {}, undefined)).text;
  assert.equal(await ask(), 'ENG-1');
  access = 'ran out';
  assert.deepEqual(await Promise.all([ask(), ask(), ask()]), ['ENG-1', 'ENG-1', 'ENG-1']);
  assert.equal(renewals, 1);
  assert.match(readFileSync(join(DATA, 'mcp.json'), 'utf8'), new RegExp(refresh));
  access = 'ran out';
  refresh = 'taken back';
  await assert.rejects(ask(), /Desk: Sign in again/);
  assert.match(mcp.listMcp()[0]?.error ?? '', /Sign in again/);
  const { login } = await mcp.signInAgain('desk', BACK);
  challenge = new URL(login.url).searchParams.get('code_challenge') ?? '';
  assert.equal(await endLogin(new URLSearchParams({ state: login.state, iss: home, code: 'the-code' }), nothing), true);
  assert.deepEqual([mcp.listMcp().length, mcp.listMcp()[0]?.error, await ask()], [1, null, 'ENG-1']);
});
const rights = (scopes_supported: Array<string>) =>
  rightsOf({ authorizationServerUrl: home, resourceMetadata: { resource: home, scopes_supported } });
void test('nothing that sounds like writing is asked for', () => {
  assert.deepEqual(
    [rights(['read', 'write', 'issues:create']), rights(['mail.readonly', 'mail.send']), rights(['write'])],
    ['read', 'mail.readonly', undefined],
  );
});
void test('an app that the person registered is used as it is, and again when they sign in again', async () => {
  const before = registered.length,
    { login } = await mcp.addMcp(
      { url: `${home}/mcp`, name: 'Ours', client_id: 'our-app', client_secret: 'app-secret' },
      BACK,
    );
  assert.ok(login);
  assert.equal(new URL(login.url).searchParams.get('client_id'), 'our-app');
  challenge = new URL(login.url).searchParams.get('code_challenge') ?? '';
  assert.equal(await endLogin(new URLSearchParams({ state: login.state, iss: home, code: 'the-code' }), nothing), true);
  const again = await mcp.signInAgain('ours', BACK);
  assert.equal(new URL(again.login.url).searchParams.get('client_id'), 'our-app');
  assert.equal(registered.length, before);
  assert.doesNotMatch(JSON.stringify(mcp.listMcp()), /app-secret/);
});
async function until<T>(look: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 400; i++) {
    const found = look();
    if (found) {
      return found;
    }
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  throw new Error('It never happened.');
}
const made = (n: number) => ({
  id: `r${n === 1 ? 1 : 2}`,
  prompt: `Issue ${n}`,
  answer: 'Done',
  said: JSON.stringify([`About ENG-${n}`]),
  sources: [`ours:ENG-${n}`],
});
void test('a script keeps the records of a system at Daytona, and code turns them into rows', async (t) => {
  process.env['DAYTONA_API_KEY'] = 'secret-key';
  const chats = await import('../server/chats.ts'),
    sets = await import('../server/datasets.ts'),
    { LEAD } = await import('../server/team.ts'),
    { models } = await import('../server/models.ts');
  const faux = fauxProvider(),
    real = globalThis.fetch,
    files = new Map<string, string>(),
    sent: Array<string> = [];
  let busy = 1;
  models.setProvider(faux.provider);
  LEAD.model = 'faux/faux-1';
  LEAD.tools.push('import_file');
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    const [to, init] = args,
      url = new URL(typeof to === 'object' && 'url' in to ? to.url : to),
      path = url.searchParams.get('path') ?? '',
      method = init?.method;
    if (!url.host.endsWith('daytona.test') && url.host !== 'api.daytona.com') {
      return real(...args);
    }
    sent.push(`${method} ${url.pathname} ${typeof init?.body === 'string' ? init.body : ''}`);
    if (url.pathname.endsWith('/files/upload')) {
      files.set(
        path,
        await new Response(init?.body).formData().then((form) => {
          const it = form.get('file');
          return typeof it === 'object' && it ? it.text() : '';
        }),
      );
      return new Response(null);
    }
    if (url.pathname.endsWith('/files/download')) {
      return new Response(files.get(path));
    }
    if (url.pathname.endsWith('/processes')) {
      return Response.json({ state: 'terminal', exitCode: 0 });
    }
    if (method === 'DELETE') {
      return url.pathname.startsWith('/volumes') && busy-- > 0
        ? Response.json({ message: 'attached' }, { status: 409 })
        : Response.json({}, { status: 202 });
    }
    return Response.json(
      url.pathname === '/volumes'
        ? { id: 'vol' }
        : { id: 'box', toolbox_proxy_url: 'https://daytona.test/toolbox', status: 'running' },
    );
  });
  sets.createDataset('issues', 'table', 'Issues');
  const chat = chats.createChat('Rows'),
    seen: Array<Update> = [],
    rests = () => seen.at(-1)?.live.busy === false;
  const said = async (name: string, args: JsonObject) => {
    const before = seen.flatMap((u) => u.items).length;
    faux.setResponses([
      fauxAssistantMessage([fauxToolCall(name, args, { id: `call-${before}` })], { stopReason: 'toolUse' }),
      fauxAssistantMessage([fauxText('Done.')]),
    ]);
    await chats.send(chat.id, 'Go');
    const result = await until(() => {
      const asks = seen.at(-1)?.live.calls.find((c) => c.status === 'sleeping');
      return asks
        ? { question: stringIn(asks.details, 'question') ?? '', task: asks.task! }
        : seen
            .flatMap((u) => u.items)
            .slice(before)
            .find((i) => i.type === 'result');
    });
    if ('question' in result) {
      await chats.approve(chat.id, result.task, true);
      await until(() =>
        seen
          .flatMap((u) => u.items)
          .slice(before)
          .some((i) => i.type === 'result'),
      );
    }
    await until(rests);
    return 'question' in result ? result.question : result.text;
  };
  await chats.openChat(chat.id);
  const stop = await chats.follow(chat.id, null, async (u) => {
    seen.push(u);
  });
  const script = `let after, n = 0;
do { const it = await tools.mcp__ours__page_issues({ ...(after ? { after } : {}), keep: { list: 'issues', id: 'key' } }); n += it.issues.length; after = it.page.next; } while (after);
await Promise.all(['ENG-1', 'ENG-3'].map((key) => tools.mcp__ours__get_issue({ key, keep: { argument: 'key' } })));
text(n + ' kept');`;
  assert.match(
    await said('codemode', { code: script }),
    /asks|not.*(found|available)|no.*tool|unavailable/i,
    'a system that asks before each call is not for scripts',
  );
  await mcp.editMcp('ours', { ask: false });
  await chats.refresh();
  assert.match(await said('codemode', { code: script }), /no open sandbox/);
  assert.match(await said('shell', { command: 'ls' }), /Exit code 0/);
  assert.match(
    sent.find((s) => s.startsWith('POST /sandboxes')) ?? '',
    /"volumes":\[\{"volume":"vol","mount_path":"\/project"\}\]/,
  );
  assert.match(await said('codemode', { code: script }), /5 kept/);
  assert.match(
    await said('mcp__ours__page_issues', { keep: { list: 'issues', id: 'number' } }),
    /no "number". They have: key, title, state/,
  );
  assert.match(await said('mcp__ours__list_issues', { keep: { id: 'key' } }), /text and not JSON/);

  // What the agent wrote into its file does not count: only which records it names.
  files.set(
    '/tmp/chosen.jsonl',
    ['ENG-1', 'ENG-3', 'ENG-3'].map((id) => JSON.stringify({ id, title: 'made up' })).join('\n'),
  );
  const rows = {
    dataset: 'issues',
    file: '/tmp/chosen.jsonl',
    columns: { prompt: '{title}', answer: '{state.name}', said: '{comments}' },
    source: 'ours:{id}',
    limit: 10,
  };
  assert.match(await said('import_file', rows), /Added 2 rows, skipped 1/);
  assert.deepEqual(sets.readRows('issues'), [made(1), made(3)]);
  assert.match(await said('import_file', rows), /Added 0 rows, skipped 3/);
  // The import made a new version, so what was mounted before counts no more.
  const folder = '/tmp/datasets/issues',
    back = (...more: Array<JsonObject>) => {
      files.set(
        '/tmp/datasets/.issues.jsonl',
        pack(
          new Map([
            ['rows.jsonl', Buffer.from([...sets.readRows('issues'), ...more].map((r) => JSON.stringify(r)).join('\n'))],
          ]),
        ),
      );
    };
  const commit = () => said('commit_dataset', { dataset: 'issues', message: 'More' });
  assert.match(await commit(), /not mounted in an open sandbox/);
  assert.match(
    await said('mount_dataset', { dataset: 'issues' }),
    /"folder": "\/tmp\/datasets\/issues"[\s\S]*"rows": 2/,
  );
  assert.match(
    unpack(files.get('/tmp/datasets/.issues.jsonl') ?? '')
      .get('records.jsonl')
      ?.toString() ?? '',
    /"source":"ours:ENG-1".*About ENG-1/,
  );
  back({ prompt: 'x', sources: ['ours:ENG-99'] });
  assert.match(await commit(), /not kept in this project: ours:ENG-99/);
  for (const [file, text] of files) {
    files.set(file, text.replaceAll('Issue 2', 'Changed'));
  }
  back({ prompt: 'x', sources: ['ours:ENG-2'] });
  assert.match(await commit(), /was changed after it was written/);
  assert.equal(sets.readRows('issues').length, 2);
  back({ prompt: 'mine', sources: [] });
  assert.match(await commit(), /1 added \(r3 to r3\), 0 changed, 0 removed\. 3 now\. 1 of the new ones name no source/);
  assert.match(files.get(`${folder}/rows.jsonl`) ?? '', /"id":"r3","prompt":"mine"/);
  back({ prompt: 'more', sources: [] });
  assert.match(await commit(), /1 added \(r4 to r4\)/, 'a second commit needs no new mount');
  await stop();
  await chats.removeChat(chat.id);
  assert.deepEqual(
    sent.flatMap((s) => (s.startsWith('DELETE') ? [s.trim()] : [])),
    ['DELETE /sandboxes/box', 'DELETE /volumes/vol', 'DELETE /volumes/vol'],
  );
  assert.equal(sets.recordsIn('issues').size, 2, 'the records behind the rows stay with them');
  await chats.closeAll();
});
