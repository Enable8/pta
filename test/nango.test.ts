import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { serve } from '@hono/node-server';
import { McpServer, createMcpHandler, fromJsonSchema } from '@modelcontextprotocol/server';
import type { JsonObject } from '../server/shapes.ts';

/** A stand-in for Nango, with its names and its `input` around what a tool takes. It never marks what reads. */
const schema = fromJsonSchema<JsonObject>({
  type: 'object',
  properties: { input: { $ref: '#/definitions/In' }, goal: { type: 'string' } },
  required: ['input', 'goal'],
  definitions: { In: { type: 'object', properties: { query: { type: 'string' } } } },
});
let works = true,
  busy = 0,
  calls = 0,
  now = 0,
  most = 0;
const handler = createMcpHandler(() => {
  const it = new McpServer({ name: 'nango', version: '1.0.0' });
  for (const name of ['search-tickets', 'delete-user']) {
    it.registerTool(`zendesk__${name}`, { description: name, inputSchema: schema }, async (args) => {
      calls++;
      now++;
      most = Math.max(most, now);
      await new Promise((go) => {
        setTimeout(go, 5);
      });
      now--;
      if (busy > 0) {
        busy--;
        return {
          content: [{ type: 'text', text: "Quota exceeded for quota metric 'Total Query Cost'" }],
          isError: true,
        };
      }
      return { content: [{ type: 'text', text: works ? JSON.stringify(args['input']) : 'refused' }], isError: !works };
    });
  }
  return it;
});
interface Kept {
  connection_id: string;
  provider_config_key: string;
  tags: { end_user_id: string };
  errors: Array<unknown>;
}
let home = '',
  kept: Array<Kept> = [],
  sessions = 0,
  life = 3_600_000;
const asked: Array<{ path: string; body: string }> = [],
  have = ['zendesk'];
const connection = (person: string, id: string): Kept => ({
  connection_id: id,
  provider_config_key: 'zendesk',
  tags: { end_user_id: person },
  errors: [],
});
async function answer(request: Request): Promise<Response> {
  const { pathname } = new URL(request.url),
    bearer = request.headers.get('authorization');
  if (pathname === '/mcp') {
    return bearer === `Bearer session-${sessions}` ? handler.fetch(request) : new Response('no', { status: 401 });
  }
  if (bearer !== 'Bearer the-key') {
    return new Response('no', { status: 401 });
  }
  if (request.method === 'POST') {
    asked.push({ path: pathname, body: await request.text() });
  }
  if (request.method === 'DELETE') {
    kept = kept.filter((c) => !pathname.endsWith(c.connection_id));
    return Response.json({ success: true });
  }
  if (pathname === '/connections') {
    return Response.json({ connections: kept });
  }
  if (pathname === '/integrations') {
    return Response.json({ data: have.map((unique_key) => ({ unique_key })) });
  }
  if (pathname.startsWith('/connect/sessions')) {
    return Response.json({ data: { connect_link: `${home}/sign-in` } });
  }
  if (pathname === '/sessions') {
    sessions++;
    return Response.json({
      data: {
        session_token: `session-${sessions}`,
        mcp_url: `${home}/mcp`,
        expires_at: new Date(Date.now() + life).toISOString(),
      },
    });
  }
  return new Response('no', { status: 404 });
}
const close = await new Promise<() => void>((ready) => {
  const it = serve({ port: 0, hostname: '127.0.0.1', fetch: answer }, ({ port }) => {
    home = `http://127.0.0.1:${port}`;
    ready(() => it.close());
  });
});
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
Object.assign(process.env, { DATA_DIR: DATA, NANGO_HOST: home, NANGO_API_KEY: 'the-key', WAIT_MS: '2' });
for (const name of ['GOOGLE_CLIENT_ID', 'GITHUB_CLIENT_ID']) {
  delete process.env[name];
}
const mcp = await import('../server/mcp.ts'),
  { loginState } = await import('../server/mcp-login.ts');
after(async () => {
  await mcp.closeMcp();
  await handler.close();
  close();
  rmSync(DATA, { recursive: true });
});
const nothing = async () => undefined,
  last = (path: string) => asked.findLast((a) => a.path === path)?.body ?? '';
const search = async () => (await mcp.resultOf('zendesk', 'search-tickets', { query: 'refund' }, undefined)).text;

void test('a system is added when its login is done at Nango, and never with the login of somebody else', async () => {
  kept = [connection('somebody', 'theirs')];
  const { login } = await mcp.addMcp({ connector: 'zendesk' }, '');
  assert.ok(login);
  assert.match(last('/connect/sessions'), /"end_user_id":"local".*"oauth_scopes_override":"read"/);
  assert.deepEqual([await loginState(login.state, nothing), mcp.listMcp()], [{ done: false, error: null }, []]);
  kept.push(connection('local', 'ours'));
  const both = await Promise.all([loginState(login.state, nothing), loginState(login.state, nothing)]);
  assert.ok(both.every((s) => s.error === null));
  assert.deepEqual([await loginState(login.state, nothing), mcp.listMcp().length], [{ done: true, error: null }, 1]);
  assert.match(last('/sessions'), /"connection_id":"ours"/);
  assert.doesNotMatch(last('/sessions'), /delete|create-|update/);
});
void test('only the named tools can be called, and they take what they need directly', async () => {
  assert.deepEqual(
    mcp.servers()[0]?.tools.map((t) => [t.name, t.reads]),
    [
      ['search-tickets', true],
      ['delete-user', false],
    ],
  );
  assert.match(JSON.stringify(mcp.servers()[0]?.tools[0]?.schema), /^\{"type":"object","properties":\{"query"/);
  assert.equal(await search(), '{"query":"refund"}');
  await assert.rejects(mcp.resultOf('zendesk', 'delete-user', {}, undefined), /no reading tool/);
});
void test('a session is used again until shortly before it ends', async () => {
  const before = sessions;
  await search();
  assert.equal(sessions, before);
  life = 60_000;
  await mcp.refreshMcp('zendesk');
  await search();
  const short = sessions;
  await search();
  assert.equal(sessions, short + 1);
  life = 3_600_000;
});
void test('a login that broke says so, and works again after signing in', async () => {
  const [, ours] = kept;
  assert.ok(ours);
  works = false;
  ours.errors = [{ type: 'auth' }];
  await assert.rejects(search(), /Sign in again/);
  assert.match(mcp.listMcp()[0]?.error ?? '', /Sign in again/);
  const { login } = await mcp.signInAgain('zendesk', '');
  assert.match(last('/connect/sessions/reconnect'), /"connection_id":"ours"/);
  assert.equal((await loginState(login.state, nothing)).done, false);
  works = true;
  ours.errors = [];
  assert.equal((await loginState(login.state, nothing)).done, true);
  assert.equal(mcp.listMcp()[0]?.error, null);
});
void test('calls wait when a system says it is too much, and only a few run at once', async () => {
  calls = 0;
  most = 0;
  busy = 10;
  const all = await Promise.all(Array.from({ length: 30 }, search));
  assert.deepEqual([all.length, calls, busy], [30, 40, 0]);
  assert.ok(most <= 8, `${most} at once`);
  busy = 1000;
  calls = 0;
  await assert.rejects(search(), /Quota exceeded/);
  assert.equal(calls, 5);
  busy = 0;
  assert.equal(mcp.listMcp()[0]?.error, null, 'that is no lost login');
});
void test('a login filed under another name still counts, and an answer clears an old error', async () => {
  const [, ours] = kept;
  assert.ok(ours);
  works = false;
  ours.errors = [{ type: 'auth' }];
  await assert.rejects(search(), /Sign in again/);
  ours.errors = [];
  ours.tags.end_user_id = 'before';
  await assert.rejects(search(), /refused/);
  works = true;
  await search();
  assert.equal(mcp.listMcp()[0]?.error, null);
  ours.tags.end_user_id = 'local';
});
void test('removing it ends the login of this person alone, also when it is gone there already', async () => {
  await mcp.removeMcp('zendesk');
  assert.deepEqual([kept.map((c) => c.connection_id), mcp.listMcp()], [['theirs'], []]);
  kept.push(connection('local', 'new'));
  assert.ok((await mcp.addMcp({ connector: 'zendesk' }, '')).server, 'a login that is there needs no new one');
  kept.pop();
  await mcp.removeMcp('zendesk');
  assert.deepEqual(mcp.listMcp(), []);
});
void test('a system that Nango has not seen is set up there, with the app of the person where Nango has none', async () => {
  await mcp.addMcp({ connector: 'github' }, '');
  assert.match(last('/integrations'), /"github".*NANGO_MANAGED/);
  await mcp.addMcp({ connector: 'servicenow' }, '');
  assert.doesNotMatch(last('/integrations'), /MANAGED/);
  assert.match(last('/connect/sessions'), /"oauth_client_id_override":"","oauth_client_secret_override":""/);
});
