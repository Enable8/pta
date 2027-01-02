import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { serve } from '@hono/node-server';
import { McpServer, createMcpHandler, fromJsonSchema } from '@modelcontextprotocol/server';
import { stringIn } from '../server/shapes.ts';
import type { CustomTool, JsonObject, TriggerEdit, Update } from '../server/shapes.ts';

/** A real MCP server on this computer, and a page that notes what it is asked. */
const said: Array<JsonObject> = [],
  keys = new Set<string | null>(),
  asked: Array<string> = [];
const handler = createMcpHandler(() => {
  const it = new McpServer({ name: 'kitchen', version: '1.0.0' });
  it.registerTool(
    'drop.notes',
    { description: 'Deletes all notes', inputSchema: fromJsonSchema<JsonObject>({ type: 'object' }) },
    () => ({ content: [{ type: 'text', text: 'Gone' }] }),
  );
  it.registerTool(
    'find.note',
    {
      description: 'Finds a note',
      annotations: { readOnlyHint: true },
      inputSchema: fromJsonSchema<JsonObject>({
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
      }),
    },
    (args) => {
      said.push(args);
      return { content: [{ type: 'text', text: `Found: ${stringIn(args, 'text')}` }] };
    },
  );
  return it;
});
const mcpAt = await new Promise<{ port: number; close: () => void }>((ready) => {
  const it = serve(
    {
      port: 0,
      hostname: '127.0.0.1',
      fetch: (request) => {
        const key = request.headers.get('authorization');
        keys.add(key);
        return key === 'Bearer mcp-secret' ? handler.fetch(request) : new Response('no', { status: 401 });
      },
    },
    ({ port }) => ready({ port, close: () => it.close() }),
  );
});
const page = createServer((request, response) => {
  let body = '';
  request
    .setEncoding('utf8')
    .on('data', (part: string) => {
      body += part;
    })
    .on('end', () => {
      asked.push(`${request.method} ${request.url} ${body} ${String(request.headers['x-key'])}`);
      response.end('fine');
    });
});
await new Promise<void>((ready) => {
  page.listen(0, '127.0.0.1', ready);
});
const place = page.address(),
  DATA = mkdtempSync(join(tmpdir(), 'pta-'));
assert.ok(place !== null && typeof place === 'object');
Object.assign(process.env, { DATA_DIR: DATA, DAYTONA_API_KEY: 'test' });
for (const name of ['GOOGLE_CLIENT_ID', 'GITHUB_CLIENT_ID']) {
  delete process.env[name];
}

const team = await import('../server/team.ts'),
  chats = await import('../server/chats.ts'),
  tools = await import('../server/tools.ts'),
  custom = await import('../server/custom.ts'),
  mcp = await import('../server/mcp.ts'),
  triggers = await import('../server/triggers.ts');
const { models } = await import('../server/models.ts'),
  { logOf } = await import('../server/calls.ts'),
  { checkAddress } = await import('../server/address.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
team.LEAD.model = 'faux/faux-1';
after(async () => {
  await chats.closeAll();
  await mcp.closeMcp();
  await handler.close();
  mcpAt.close();
  page.close();
  rmSync(DATA, { recursive: true });
});

const BACK = 'http://127.0.0.1:4320/signed-in/mcp';
async function until<T>(look: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 200; i++) {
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
const call = (name: string, args: JsonObject) =>
  fauxAssistantMessage([fauxToolCall(name, args, { id: `call-${name}` })], { stopReason: 'toolUse' });
const callsOf = (name: string) => tools.listTools().find((t) => t.name === name)?.calls;
const done = () => fauxAssistantMessage([fauxText('Done.')]);
/** The lead calls one tool. Gives the question it asks, and a way to answer. */
async function asks(name: string, args: JsonObject) {
  faux.setResponses([call(name, args), done()]);
  const chat = chats.createChat('Go'),
    seen: Array<Update> = [];
  await chats.send(chat.id, 'Go');
  const stop = await chats.follow(chat.id, null, async (u) => {
      seen.push(u);
    }),
    it = await until(() => seen.at(-1)?.live.calls.find((c) => c.status === 'sleeping'));
  return {
    question: stringIn(it.details, 'question') ?? '',
    answer: async (yes: boolean) => {
      await chats.approve(chat.id, it.task!, yes);
      await until(() => seen.at(-1)?.live.busy === false);
      await stop();
      return JSON.stringify(seen);
    },
  };
}
const note: CustomTool = {
  name: 'send_note',
  description: 'Sends a note',
  kind: 'http',
  parameters: [
    { name: 'q', description: '', type: 'string', required: true },
    { name: 'n', description: '', type: 'number', required: false },
  ],
  method: 'POST',
  url: `http://127.0.0.1:${place.port}/x?q={q}`,
  header: 'x-key',
  text: '{"q":"{q}","n":{n},"other":"{none}"}',
  ask: true,
  seconds: 10,
};

void test('a changed agent lies over the one that came, its history can be taken back, and it can go', async () => {
  const was = team.roleOf('builder').prompt;
  assert.deepEqual(team.roleHistory.versions('builder'), []);
  team.editRole('builder', { prompt: 'Be brief.', turns: 5 });
  assert.deepEqual(
    [team.roleOf('builder').prompt, tools.setup(team.roleOf('builder')).maxTurns, team.originOfRole('builder')],
    ['Be brief.', 5, 'changed'],
  );
  const [second, first] = team.roleHistory.versions('builder');
  assert.deepEqual([second.number, second.what, first.what], [2, 'Changed prompt, turns', 'As it came']);
  assert.match(team.roleHistory.patch('builder', second.id).patch, /-turns: 80\n\+turns: 5[\s\S]*\+Be brief\./);
  team.roleHistory.restore('builder', first.id);
  assert.equal(team.roleOf('builder').prompt, was);
  team.resetRole('builder');
  assert.equal(team.originOfRole('builder'), 'built-in');
  assert.throws(() => team.resetRole('builder'), /was not changed/);
  assert.throws(() => team.roleHistory.patch('builder', '--output=x'), /no such version/);
  assert.throws(() => team.editRole('builder', { tools: ['a, b'] }), /cannot be a name/);
  assert.throws(() => team.editRole('../x', {}), /no agent/);
});
void test('a new agent joins the team and works, a new skill can be read, and a missing one is counted', async () => {
  const cook = team.addRole({ name: 'Cook: the "best"\nmodel: x', description: 'Knows recipes' }),
    skill = team.addSkill({ name: 'Salt', description: 'When it is bland' });
  assert.deepEqual([cook.id, team.roleOf(cook.id).model], ['cook-the-best-model-x', 'faux/faux-1']);
  team.editRole(cook.id, { skills: [skill.id] });
  team.editSkill(skill.id, { body: 'Add salt.' });
  assert.match(team.instructions(team.roleOf('lead')), new RegExp(`- ${cook.id}: Knows recipes`));
  faux.setResponses([
    call('delegate', { agent: cook.id, title: 'Cook', task: 'Cook' }),
    fauxAssistantMessage(
      [
        fauxToolCall('read_skill', { skill: 'salt' }, { id: 'a' }),
        fauxToolCall('read_skill', { skill: 'pepper' }, { id: 'b' }),
      ],
      { stopReason: 'toolUse' },
    ),
    done(),
    done(),
  ]);
  const chat = chats.createChat('Cook'),
    seen: Array<Update> = [];
  await chats.send(chat.id, 'Cook');
  const stop = await chats.follow(chat.id, null, async (u) => {
    seen.push(u);
  });
  await until(() => seen.at(-1)?.live.busy === false && seen.length > 1);
  await stop();
  const { skills, missed } = team.listSkills();
  assert.deepEqual(
    [skills.find((s) => s.id === 'salt')?.calls, missed.map((m) => [m.id, m.calls])],
    [1, [['pepper', 1]]],
  );
  assert.equal(callsOf('read_skill'), 2);
  assert.match(readFileSync(join(DATA, 'calls.jsonl'), 'utf8'), new RegExp(`"tool":"read_skill","agent":"${cook.id}"`));
  team.resetRole(cook.id);
  assert.throws(() => team.roleOf(cook.id), /no agent/);
});
void test('the files a skill links to can be opened, and nothing else', () => {
  for (const { id, body, files } of team.listSkills().skills) {
    for (const [, path] of body.matchAll(/\]\((references\/[^)]+)\)/g)) {
      assert.equal(team.skillText(id, path), files.find((f) => f.path === path)?.body);
    }
  }
  const id = 'creating-harbor-tasks';
  assert.match(team.skillText(id, 'references/example-tasks.md'), /^# /);
  assert.throws(() => team.skillText(id, '../../package.json'), /has no file/);
  assert.throws(() => team.skillText('pepper', 'references/example-tasks.md'), /no skill/);
});
void test('any skill can be deleted, also one that came, and no agent is told of it again', () => {
  const id = 'table-datasets',
    has = () => team.library().some((s) => s.id === id),
    told = () => team.instructions(team.roleOf('builder')).includes(`- ${id}:`);
  assert.ok(has() && told());
  team.editSkill(id, { body: 'Mine.' });
  team.resetSkill(id);
  assert.ok(has());
  team.editSkill(id, { body: 'Mine.' });
  team.deleteSkill(id);
  assert.ok(!has() && !told());
  assert.throws(() => team.deleteSkill(id), /no skill/);
  assert.throws(() => team.editSkill(id, { body: 'Back' }), /no skill/);
  const own = team.addSkill({ name: 'Table datasets', description: 'Ours' });
  assert.deepEqual([own.id, own.origin], [`${id}-2`, 'own']);
  team.deleteSkill(own.id);
  assert.ok(!team.library().some((s) => s.id === own.id));
});
void test('only addresses that are safe to ask are taken', async () => {
  for (const [url, why] of [
    ['nothing', /not a web address/],
    ['http://example.com', /https/],
    ['file:///etc/passwd', /https/],
    ['https://a:b@example.com', /own field/],
  ] as const) {
    await assert.rejects(checkAddress(url), why);
  }
  await checkAddress('http://localhost:1/mcp');
});
void test('a tool over HTTP asks first, and what it is given cannot break out of its place', async () => {
  await custom.saveTool('send_note', { tool: note, key: 'http-secret' }, tools.isBuiltIn);
  team.editRole('lead', { tools: [...team.roleOf('lead').tools, 'send_note', 'gone'] });
  await chats.refresh();
  const no = await asks('send_note', { q: 'a' });
  await no.answer(false);
  assert.deepEqual(asked, []);
  const yes = await asks('send_note', { q: 'a&b="c"', n: 3 });
  assert.match(yes.question, /POST http.*a%26b%3D%22c%22/);
  assert.match(await yes.answer(true), /fine/);
  assert.deepEqual(asked, [`POST /x?q=a%26b%3D%22c%22 {"q":"a&b=\\"c\\"","n":3,"other":"{none}"} http-secret`]);
  await custom.saveTool('send_note', { tool: { ...note, description: 'Other' } }, tools.isBuiltIn);
  assert.equal(tools.listTools().find((t) => t.name === 'send_note')?.keyed, true);
  await assert.rejects(custom.saveTool('shell', { tool: { ...note, name: 'shell' } }, tools.isBuiltIn), /built-in/);
  await assert.rejects(
    custom.saveTool('send_note', { tool: { ...note, url: 'https://{q}.example.com' } }, tools.isBuiltIn),
    /name of the server/,
  );
});
void test('what a command is given stays one word', async () => {
  const command: CustomTool = { ...note, name: 'say', kind: 'command', text: 'printf %s {q}' },
    evil = `'; echo "$HOME" $(id) \`id\``;
  assert.equal(execFileSync('sh', ['-c', custom.commandOf(command, { q: evil })], { encoding: 'utf8' }), evil);
  await assert.rejects(
    custom.saveTool('say', { tool: { ...command, text: 'echo "hi {q}"' } }, tools.isBuiltIn),
    /without quotes/,
  );
  await custom.saveTool('say', { tool: command }, tools.isBuiltIn);
  team.editRole('lead', { tools: [...team.roleOf('lead').tools, 'say'] });
  await chats.refresh();
  const it = await asks('say', { q: 'hello' });
  assert.match(it.question, /Run this in the sandbox\?.*printf %s 'hello'$/);
  await it.answer(false);
});
void test('the tools of an MCP server reach the agents that read every system until they are turned off, and nothing is sent before a yes', async () => {
  const url = `http://127.0.0.1:${mcpAt.port}/mcp`;
  await assert.rejects(mcp.addMcp({ url }, BACK), /needs a key/);
  await assert.rejects(mcp.addMcp({ url, key: 'wrong' }, BACK), /does not accept the key/);
  assert.deepEqual(mcp.listMcp(), []);
  const { server: it } = await mcp.addMcp({ url, name: 'My Kitchen', key: 'mcp-secret' }, BACK),
    name = 'mcp__my-kitchen__find_note';
  assert.ok(it);
  assert.deepEqual(
    [it.id, it.ask, it.keyed, it.tools],
    [
      'my-kitchen',
      true,
      true,
      [
        { name: 'drop.notes', description: 'Deletes all notes', schema: { type: 'object' }, reads: false },
        {
          name: 'find.note',
          description: 'Finds a note',
          schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
          reads: true,
        },
      ],
    ],
  );
  const has = () => tools.setup(team.roleOf('lead')).tools.some((t) => t.name === name);
  assert.equal(has(), true);
  team.editRole('lead', { mcp: [] });
  assert.equal(has(), false);
  assert.equal(
    tools.setup(team.roleOf('reviewer')).tools.some((t) => t.name === name),
    false,
  );
  team.editRole('lead', { mcp: [it.id] });
  assert.equal(has(), true);
  assert.equal(
    tools.setup(team.roleOf('lead')).tools.some((t) => t.name.includes('drop_notes')),
    false,
    'what is not marked as reading is for no agent',
  );
  await chats.refresh();
  const no = await asks(name, { text: 'salt' });
  assert.match(no.question, /Use find\.note at My Kitchen\? It sends \{"text":"salt"\}/);
  await no.answer(false);
  assert.deepEqual(said, []);
  const yes = await asks(name, { text: 'salt' });
  assert.match(await yes.answer(true), /Found: salt/);
  assert.deepEqual(said, [{ text: 'salt' }]);
  const {
    total,
    rows: [line],
  } = logOf(`mcp/${it.id}`, 0);
  assert.deepEqual(
    [total, line.agent, line.tool, line.text, line.ok],
    [1, 'lead', 'find_note', 'text: salt', true],
    'what was refused is not in the log',
  );
  await assert.rejects(mcp.editMcp(it.id, { url: 'https://other.example.com' }), /Give its key too/);
  assert.equal((await mcp.refreshMcp(it.id)).error, null);
});
void test('no key reaches the page or the history', () => {
  assert.doesNotMatch(
    JSON.stringify([tools.listTools(), mcp.listMcp(), tools.listAgents(), team.listSkills()]),
    /http-secret|mcp-secret/,
  );
  assert.doesNotMatch(
    execFileSync('git', ['log', '-p'], { cwd: join(DATA, 'team'), encoding: 'utf8' }),
    /http-secret|mcp-secret/,
  );
  if (process.platform !== 'win32') {
    assert.deepEqual(
      ['tools.json', 'mcp.json'].map((f) => statSync(join(DATA, f)).mode & 0o777),
      [0o600, 0o600],
    );
  }
});
void test('an open chat gets a change at once', async () => {
  const chat = chats.createChat('Open'),
    { root } = await chats.openChat(chat.id);
  team.editRole('lead', { prompt: 'Only listen.', tools: ['read_skill'], mcp: [] });
  await chats.refresh();
  const { tools: has } = await root.agent(BACKGROUND_CONTEXT);
  assert.deepEqual(
    has.map((t) => t.name),
    ['read_skill', 'send_message'],
  );
  team.resetRole('lead');
  await chats.refresh();
});
void test('a trigger starts its agent once, and the chat it starts sets off no other', async () => {
  const edit: TriggerEdit = {
      on: 'call',
      minutes: 0,
      tools: ['list_models'],
      message: 'Look at this',
      where: 'one',
      enabled: true,
    },
    theirs = () => chats.listChats().filter((c) => c.trigger !== undefined);
  const watcher = team.addRole({ name: 'Watcher', description: 'Watches' });
  team.editRole(watcher.id, { tools: ['list_models'] });
  triggers.addTrigger(watcher.id, edit);
  // The chat of the person calls the tool, and so does the one that the trigger starts.
  faux.setResponses([call('list_models', {}), done(), done(), done()]);
  const chat = chats.createChat('Models');
  await chats.send(chat.id, 'Models');
  await until(() => theirs().length === 1);
  const [mine] = theirs();
  assert.equal(mine.agent, watcher.id);
  const settled = async () => {
    for (let i = 0; i < 100; i++) {
      if ((await Promise.all([chat.id, mine.id].map(chats.rests))).every(Boolean)) {
        return;
      }
      await new Promise((r) => {
        setTimeout(r, 25);
      });
    }
    throw new Error('They never ended.');
  };
  await settled();
  const [it] = triggers.listTriggers(watcher.id),
    before = callsOf('list_models');
  faux.setResponses([call('list_models', {}), done()]);
  await chats.send(mine.id, 'Again');
  await settled();
  assert.equal(callsOf('list_models'), (before ?? 0) + 1);
  assert.deepEqual([theirs().length, triggers.listTriggers(watcher.id)[0].last], [1, it.last]);
  assert.deepEqual([it.chat, typeof it.last], [mine.id, 'string']);

  assert.throws(() => triggers.addTrigger(watcher.id, { ...edit, on: 'schedule', minutes: 1 }), /15 minutes/);
  triggers.editTrigger(it.id, { ...edit, on: 'schedule', minutes: 15 });
  await triggers.tick();
  assert.equal(triggers.listTriggers(watcher.id)[0].last, it.last);
  faux.setResponses([done()]);
  await triggers.tick(Date.now() + 16 * 60_000);
  assert.notEqual(triggers.listTriggers(watcher.id)[0].last, it.last);
  await settled();
  team.resetRole(watcher.id);
  triggers.forget(watcher.id);
  assert.throws(() => triggers.listTriggers(watcher.id), /no agent/);
});
