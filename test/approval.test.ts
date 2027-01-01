import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { stringIn } from '../server/shapes.ts';
import type { JsonObject, Update } from '../server/shapes.ts';

/** A stand-in for the CLI of Prime Intellect. It notes what it was asked and answers in the forms its help describes. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  LOG = join(DATA, 'asked.txt');
writeFileSync(
  join(DATA, 'uvx'),
  `#!/bin/bash
shift 4
echo "$*" >> "${LOG}"
case "$*" in
  "train gpus"*) echo '{"onDemand":[{"gpuType":"H200_141GB","pricePerGpuHour":2.5,"atCapacity":false}]}';;
  "train get"*) echo '{"run":{"id":"run-1","status":"COMPLETED"}}';;
  "train validate"*) echo ok;;
  "train "*) echo '{"runId":"run-1"}';;
esac
`,
);
chmodSync(join(DATA, 'uvx'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PRIME_API_KEY: 'test', PATH: `${DATA}:${process.env.PATH}` });

const team = await import('../server/team.ts'),
  { LEAD } = team,
  chats = await import('../server/chats.ts'),
  { models } = await import('../server/models.ts'),
  { logOf } = await import('../server/calls.ts');
const sets = await import('../server/datasets.ts'),
  training = await import('../server/training.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
// The trainer starts trainings. Here the lead does, so that the question is in its chat.
LEAD.tools.push('mcp__training__sft');
after(async () => {
  await chats.closeAll();
  rmSync(DATA, { recursive: true });
});

const asked = () => (existsSync(LOG) ? readFileSync(LOG, 'utf8') : '');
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
async function ask(name: string) {
  faux.setResponses([
    fauxAssistantMessage(
      [
        fauxToolCall(
          'mcp__training__sft',
          {
            name,
            where: 'prime',
            dataset: 'rows',
            base_model: 'Qwen/Qwen3-4B',
            prompt_column: 'q',
            answer_column: 'a',
            max_steps: 5,
            learning_rate: 2e-5,
            batch_size: 8,
            seq_len: 512,
          },
          { id: 'call-1' },
        ),
      ],
      { stopReason: 'toolUse' },
    ),
    fauxAssistantMessage([fauxText('Done.')]),
  ]);
  const chat = chats.createChat('Start it'),
    seen: Array<Update> = [];
  await chats.send(chat.id, 'Start it');
  const stop = await chats.follow(chat.id, null, async (u) => {
    seen.push(u);
  });
  const call = await until(() => seen.at(-1)?.live.calls.find((c) => c.status === 'sleeping'));
  return { chat, call, seen, stop };
}

void test('nothing is sent before a yes, and the question names price and size', async () => {
  sets.createDataset('rows', 'table', 'Rows');
  await sets.addRows('rows', [{ data: { q: 'one', a: '1' }, sources: [] }]);
  const { chat, call, seen, stop } = await ask('yes');
  assert.match(stringIn(call.details, 'question') ?? '', /1 examples.*\$2\.50 per GPU hour/);
  assert.doesNotMatch(asked(), /volumes|--volume/);
  assert.equal(training.getRun('yes').status, 'prepared');
  assert.equal(await chats.approve(chat.id, call.task!, true), 'delivered');
  await until(() => seen.at(-1)?.live.busy === false);
  assert.match(
    JSON.stringify(seen),
    /Started \\"yes\\" at Prime Intellect, which calls the run run-1\..*under the step Training/,
  );
  assert.match(
    asked(),
    /volumes create pta-yes[\s\S]*volumes put pta-yes[\s\S]*train validate[\s\S]*--volume pta-yes --yes/,
  );
  assert.equal(training.getRun('yes').status, 'running');
  assert.deepEqual(training.trainedModels(), []);
  await training.refresh();
  assert.deepEqual(
    training.trainedModels().map((m) => m.id),
    ['yes'],
  );
  await assert.rejects(training.start('yes'), /started already/);
  await stop();
});
void test('a chat keeps the model chosen for it, and only listed models can be chosen', async () => {
  const { id } = chats.choices().at(-1)!,
    chat = chats.createChat('Hello', id),
    { root } = await chats.openChat(chat.id);
  assert.notEqual(id, LEAD.model);
  assert.equal(chats.listChats().find((c) => c.id === chat.id)?.model, id);
  const { model } = await root.agent(BACKGROUND_CONTEXT);
  assert.equal(`${model?.provider}/${model?.modelId}`, id);
  assert.throws(() => chats.createChat('Hello', 'azure/none'), /no such model/);
});
void test('an effort goes with the model it was chosen for', async () => {
  const levelOf = async (chat: { id: string }) =>
      (await (await chats.openChat(chat.id)).root.agent(BACKGROUND_CONTEXT)).thinkingLevel,
    glm = 'openrouter/z-ai/glm-5.4',
    opus = 'anthropic/claude-opus-5-6';
  assert.deepEqual(chats.choices().find((c) => c.id === glm)?.efforts, ['low', 'high', 'max']);
  assert.equal(await levelOf(chats.createChat('Hello', glm, undefined, 'max')), 'max');
  assert.equal(await levelOf(chats.createChat('Hello', glm)), 'off');
  assert.throws(() => chats.createChat('Hello', glm, undefined, 'medium'), /no such effort/);
  assert.equal(team.editRole('builder', { model: opus, effort: 'medium' }).effort, 'medium');
  assert.equal(team.roleOf('builder').effort, 'medium');
  assert.equal(team.editRole('builder', { turns: 9 }).effort, 'medium');
  assert.equal(team.editRole('builder', { model: glm }).effort, undefined);
  assert.equal(team.editRole('builder', { effort: 'low' }).effort, 'low');
  assert.equal(team.editRole('builder', { effort: null }).effort, undefined);
  team.resetRole('builder');
});
async function finish(args: JsonObject) {
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall('finish_step', { result: 'Done', ...args }, { id: 'call-1' })], {
      stopReason: 'toolUse',
    }),
    fauxAssistantMessage([fauxText('Done.')]),
  ]);
  const chat = chats.createChat('Finish it'),
    seen: Array<Update> = [];
  const stop = await chats.follow(chat.id, null, async (u) => {
    seen.push(u);
  });
  await chats.send(chat.id, 'Finish it');
  const result = await until(() => seen.flatMap((u) => u.items).find((i) => i.type === 'result'));
  await until(() => seen.at(-1)?.live.busy === false);
  await stop();
  return result.text;
}
void test('a goal names its kind of model, and a benchmark is finished only when a model was measured on it', async () => {
  sets.createDataset('bench', 'table', 'Bench');
  await sets.addRows('bench', [{ data: { q: 'one', a: '1' }, sources: [] }]);
  assert.match(await finish({ step: 'goal' }), /which kind of model/);
  assert.match(await finish({ step: 'dataset', name: 'bench', reopen: 'benchmark' }), /after dataset/);
  assert.match(await finish({ step: 'goal', model: 'decision' }), /Recorded/);
  assert.match(await finish({ step: 'benchmark', name: 'bench' }), /No model was measured/);
  sets.deleteDataset('bench');
});
void test('a no starts nothing', async () => {
  const { chat, call, seen, stop } = await ask('no');
  await chats.approve(chat.id, call.task!, false);
  await until(() => seen.at(-1)?.live.busy === false);
  assert.doesNotMatch(asked(), /pta-no/);
  assert.match(JSON.stringify(seen), /The person said no\. Nothing was started\./);
  assert.equal(training.getRun('no').status, 'prepared');
  await stop();
});
void test('the web is searched only after a yes, and the question names the queries and the price', async (t) => {
  process.env.EXA_API_KEY = 'test';
  const real = globalThis.fetch,
    sent: Array<string> = [];
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    const [it] = args;
    if (typeof it === 'object' && 'url' in it && it.url.startsWith('https://api.exa.ai')) {
      sent.push(await it.text());
      return Response.json({ results: [] });
    }
    return real(...args);
  });
  for (const yes of [false, true]) {
    faux.setResponses([
      fauxAssistantMessage(
        [fauxToolCall('web_search', { queries: ['sourdough', 'rye'], provider: 'exa' }, { id: 'call-1' })],
        { stopReason: 'toolUse' },
      ),
      fauxAssistantMessage([fauxText('Done.')]),
    ]);
    const chat = chats.createChat('Look it up'),
      seen: Array<Update> = [];
    await chats.send(chat.id, 'Look it up');
    const stop = await chats.follow(chat.id, null, async (u) => {
        seen.push(u);
      }),
      call = await until(() => seen.at(-1)?.live.calls.find((c) => c.status === 'sleeping'));
    assert.match(stringIn(call.details, 'question') ?? '', /Exa.*“sourdough”, “rye”.*\$0\.008/);
    assert.equal(sent.length, 0);
    await chats.approve(chat.id, call.task!, yes);
    await until(() => seen.at(-1)?.live.busy === false);
    assert.equal(sent.length, yes ? 2 : 0);
    assert.deepEqual(
      logOf('search/exa', 0).rows.map((r) => [r.agent, r.text, r.got, r.ok]),
      yes
        ? [
            ['lead', 'rye', '0 pages', true],
            ['lead', 'sourdough', '0 pages', true],
          ]
        : [],
      'the log has what was searched, and nothing after a no',
    );
    await stop();
  }
});
const turn = (...commands: Array<string>) =>
  faux.setResponses([
    fauxAssistantMessage(
      commands.map((command) => fauxToolCall('shell', { command }, { id: `call-${command}` })),
      { stopReason: 'toolUse' },
    ),
    fauxAssistantMessage([fauxText('Done.')]),
  ]);
void test('a sandbox opens without a question, runs the next commands too, and a new one opens when it is gone', async (t) => {
  process.env.DAYTONA_API_KEY = 'secret-key';
  const real = globalThis.fetch,
    sent: Array<string> = [];
  let status = 'running';
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    const [to, init] = args,
      url = String(to);
    if (!url.includes('daytona.test') && !url.startsWith('https://api.daytona.com')) {
      return real(...args);
    }
    sent.push(`${init?.method} ${url} ${typeof init?.body === 'string' ? init.body : ''}`);
    if (url.includes('/processes')) {
      return Response.json(
        { state: 'terminal', exitCode: 0, logs: { frames: [{ data: 'hel' }, { data: 'lo' }] } },
        { status: 201 },
      );
    }
    return init?.method === 'POST'
      ? Response.json(
          { id: 'box', toolbox_proxy_url: 'https://daytona.test/toolbox', status: 'pending' },
          { status: 202 },
        )
      : Response.json({ status });
  });
  const opened = () => sent.filter((s) => s.startsWith('POST https://api.daytona.com/sandboxes')).length,
    ran = () => sent.filter((s) => s.includes('/processes')).length;
  const chat = chats.createChat('Look'),
    seen: Array<Update> = [];
  turn('one');
  await chats.send(chat.id, 'Look');
  const stop = await chats.follow(chat.id, null, async (u) => {
    seen.push(u);
  });
  await until(() => ran() === 1 && seen.at(-1)?.live.busy === false);
  assert.match(
    sent.find((s) => s.includes('/sandboxes')) ?? '',
    /"cores_max":1.*"memory_max_mib":2048.*"timeout_seconds":3600,"on_timeout":"delete"/,
  );
  assert.match(JSON.stringify(seen), /Exit code 0\\nhello/);
  assert.ok(!sent.join('').includes('secret-key'));
  turn('two', 'too');
  await chats.send(chat.id, 'Again');
  await until(() => ran() === 3 && seen.at(-1)?.live.busy === false);
  assert.equal(opened(), 1);
  status = 'deleted';
  turn('three');
  await chats.send(chat.id, 'Again');
  await until(() => opened() === 2 && seen.at(-1)?.live.busy === false);
  assert.ok(!seen.some((u) => u.live.calls.some((c) => c.status === 'sleeping')), 'nobody is asked');
  // The last one never ran: here the new sandbox is gone as well.
  assert.deepEqual(Object.fromEntries(logOf('sandboxes/daytona', 0).rows.map((r) => [r.text, [r.tool, r.ok, r.got]])), {
    one: ['shell', true, 'Exit code 0'],
    two: ['shell', true, 'Exit code 0'],
    too: ['shell', true, 'Exit code 0'],
    three: ['shell', false, undefined],
  });
  await stop();
});
const line = (n: number) =>
  JSON.stringify({ url: `https://github.com/a/b/commit/${n}`, diff: `+ "${n}"\n`, label: 'harmless' });
const call = (name: string, args: JsonObject) =>
  fauxAssistantMessage([fauxToolCall(name, args, { id: `call-${name}` })], { stopReason: 'toolUse' });
/** The lead and a teammate ask the model at the same time, so each has its own answers. The teammate is known by its task. */
const answers = (task: string, lead: Array<AssistantMessage>, theirs: Array<AssistantMessage>) =>
  faux.setResponses(
    Array.from(
      { length: lead.length + theirs.length },
      () =>
        ({ messages }: { messages: ReadonlyArray<{ role: string; content: unknown }> }) =>
          (JSON.stringify(messages.find((m) => m.role === 'user')?.content).includes(task) ? theirs : lead).shift()!,
    ),
  );
void test('a teammate opens its own sandbox, and a file from there becomes rows', async (t) => {
  process.env.DAYTONA_API_KEY = 'secret-key';
  sets.createDataset('commits', 'table', 'Commits');
  const real = globalThis.fetch,
    builder = team.team.find((r) => r.id === 'builder')!,
    was = builder.model;
  const read: Array<string> = [];
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    const [to, init] = args,
      url = String(to);
    if (!url.includes('daytona.test') && !url.startsWith('https://api.daytona.com')) {
      return real(...args);
    }
    if (url.includes('/files/download')) {
      read.push(url);
      return new Response(`${line(1)}\n${line(2)}\n${line(2)}\n`);
    }
    if (url.includes('/processes')) {
      return Response.json({ state: 'terminal', exitCode: 0 }, { status: 201 });
    }
    return init?.method === 'POST'
      ? Response.json({ id: 'theirs', toolbox_proxy_url: 'https://daytona.test/toolbox' }, { status: 202 })
      : Response.json({ status: 'running' });
  });
  builder.model = 'faux/faux-1';
  t.after(() => {
    builder.model = was;
  });
  answers(
    'Collect commits',
    [
      call('delegate', { agent: 'builder', title: 'Collect', task: 'Collect commits' }),
      fauxAssistantMessage([fauxText('It has started.')]),
      fauxAssistantMessage([fauxText('Done.')]),
    ],
    [
      call('shell', { command: 'collect' }),
      call('import_file', {
        dataset: 'commits',
        file: '/tmp/c.jsonl',
        columns: { prompt: '{diff}', answer: '{label}' },
        source: '{url}',
        limit: 100,
      }),
      fauxAssistantMessage([fauxText('Two rows.')]),
    ],
  );
  const chat = chats.createChat('Commits'),
    seen: Array<Update & { conversation: number | null }> = [];
  await chats.send(chat.id, 'Commits');
  const stop = await chats.followAll(chat.id, async (u) => {
    seen.push(u);
  });
  await until(
    () => seen.findLast((u) => u.conversation === null)?.live.busy === false && sets.readRows('commits').length === 2,
  );
  assert.deepEqual(read, ['https://daytona.test/toolbox/theirs/files/download?path=%2Ftmp%2Fc.jsonl']);
  assert.deepEqual(
    sets.readRows('commits').map(({ prompt, sources }) => [prompt, sources]),
    [1, 2].map((n) => [`+ "${n}"\n`, [`https://github.com/a/b/commit/${n}`]]),
  );
  const again = (text: string, limit = 100) => sets.importLines('commits', text, { prompt: '{diff}' }, '{url}', limit);
  assert.deepEqual([again(line(1)).skipped, again(`${line(3)}\n${line(4)}`, 1).more], [1, true]);
  assert.throws(() => again(`${line(5)}\nnot json`), /Line 2 is not a JSON object/);
  assert.throws(() => again(JSON.stringify({ url: 'made up', diff: 'x' })), /no https link/);
  assert.equal(sets.readRows('commits').length, 3);
  await stop();
});
