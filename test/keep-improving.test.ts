import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { stringIn } from '../server/shapes.ts';
import type { JsonObject, Update } from '../server/shapes.ts';

/** A stand-in for uv. A training ends at once, and one with "slow" in its name goes on until it is stopped. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
writeFileSync(
  join(DATA, 'uv'),
  `#!/bin/bash
folder="\${@: -1}"
case "$folder" in *slow*) sleep 30;; esac
echo '[{"prompt":"two","right":"2","before":"b","after":"2"}]' > "$folder/tests.json"
`,
);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const { LEAD, team } = await import('../server/team.ts'),
  chats = await import('../server/chats.ts'),
  { models } = await import('../server/models.ts'),
  sets = await import('../server/datasets.ts'),
  training = await import('../server/training.ts'),
  { loopOver } = await import('../server/tools.ts'),
  { tellEnded } = await import('../server/listening.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
// The trainer does this. Here the lead does, so that the questions are in its chat.
LEAD.tools.push('mcp__training__sft', 'keep_improving');
team.find((r) => r.id === 'trainer')!.model = 'faux/faux-1';
after(async () => {
  await chats.closeAll();
  rmSync(DATA, { recursive: true, force: true });
});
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
const base_model = 'mlx-community/Qwen3-4B-Instruct-2507-4bit',
  says = (text: string) => fauxAssistantMessage([fauxText(text)]),
  calls = (name: string, args: JsonObject) =>
    fauxAssistantMessage([fauxToolCall(name, args, { id: `call-${String(args['name'] ?? name)}` })], {
      stopReason: 'toolUse',
    }),
  sft = (name: string, other: JsonObject = {}) =>
    calls('mcp__training__sft', {
      name,
      where: 'mac',
      dataset: 'rows',
      benchmark: 'bench',
      base_model,
      prompt_column: 'q',
      answer_column: 'a',
      max_steps: 5,
      learning_rate: 5e-5,
      batch_size: 4,
      seq_len: 512,
      ...other,
    }),
  write = (to: string, message: string, id: string) =>
    fauxAssistantMessage([fauxToolCall('send_message', { to, message }, { id })], { stopReason: 'toolUse' }),
  loop = (trainings: number) =>
    calls('keep_improving', { dataset: 'rows', benchmark: 'bench', base_model, trainings, hours: 2 });
for (const [name, q] of [
  ['rows', 'one'],
  ['bench', 'two'],
  ['other', 'three'],
]) {
  sets.createDataset(name, 'table', name);
  await sets.addRows(name, [{ data: { q, a: '1' }, sources: [] }]);
}
async function open() {
  const chat = chats.createChat('Improve it'),
    seen: Array<Update> = [],
    theirs: Array<Update> = [],
    stop = await chats.followAll(chat.id, async (u) => {
      (u.conversation === null ? seen : theirs).push(u);
    });
  return {
    id: chat.id,
    stop,
    theirs: () => theirs.at(-1),
    asks: (name: string) =>
      seen.at(-1)?.live.calls.some((c) => (stringIn(c.details, 'question') ?? '').includes(name)) ?? false,
    text: () => JSON.stringify(seen.flatMap((u) => u.items)),
    rests: () => seen.at(-1)?.live.busy === false,
    question: () => until(() => seen.at(-1)?.live.calls.find((c) => c.status === 'sleeping')),
  };
}
const statusOf = (id: string) => (existsSync(join(DATA, 'runs', id, 'run.json')) ? training.getRun(id).status : null);

void test('one yes covers so many trainings on this Mac, and the next one asks again', async () => {
  const chat = await open();
  faux.setResponses([loop(2), sft('first'), says('The first runs.')]);
  await chats.send(chat.id, 'Improve it');
  const asked = await chat.question();
  assert.match(
    stringIn(asked.details, 'question') ?? '',
    /Qwen3 4B.*Up to 2 trainings.*from rows.*tested on bench.*cost nothing.*after 2 hours/,
  );
  assert.equal(statusOf('first'), null, 'nothing starts before the yes');
  await chats.approve(chat.id, asked.task!, true);
  await until(() => chat.rests() && chat.text().includes('The first runs.') && statusOf('first') === 'trained');

  faux.setResponses([sft('second'), says('The second runs.')]);
  await tellEnded();
  await until(() => chat.rests() && chat.text().includes('The second runs.') && statusOf('second') === 'trained');
  assert.match(chat.text(), /yes to 2 trainings in a row, and 1 can still start/);

  faux.setResponses([sft('third'), says('No third.')]);
  await tellEnded();
  const again = await chat.question();
  assert.match(chat.text(), /the last of the trainings in a row, because all trainings are used.*first, second/);
  assert.match(stringIn(again.details, 'question') ?? '', /Train \\?"third/);
  assert.equal(statusOf('third'), 'prepared');
  await chats.approve(chat.id, again.task!, false);
  await until(() => chat.rests() && chat.text().includes('No third.'));
  await chat.stop();
});

void test('what the question did not name asks on its own, and a mistake uses up nothing', async () => {
  const chat = await open();
  faux.setResponses([
    loop(2),
    sft('broken', { prompt_column: 'missing' }),
    sft('elsewhere', { dataset: 'other' }),
    says('Asked.'),
  ]);
  await chats.send(chat.id, 'Improve it');
  await chats.approve(chat.id, (await chat.question()).task!, true);
  await until(() => statusOf('elsewhere') === 'prepared');
  const own = await until(() => chat.text().includes('The person said yes')).then(() => chat.question());
  assert.match(stringIn(own.details, 'question') ?? '', /elsewhere/);
  assert.notEqual(statusOf('broken'), 'running');
  await chats.approve(chat.id, own.task!, false);
  await until(() => chat.rests() && chat.text().includes('Asked.'));
  await chat.stop();
});

void test('after a no every training asks', async () => {
  const chat = await open();
  faux.setResponses([loop(2), sft('single'), says('Fine.')]);
  await chats.send(chat.id, 'Improve it');
  const first = await chat.question();
  await chats.approve(chat.id, first.task!, false);
  await until(() => statusOf('single') === 'prepared');
  const own = await until(() => chat.text().includes('asks on its own')).then(() => chat.question());
  await chats.approve(chat.id, own.task!, false);
  await until(() => chat.rests() && chat.text().includes('Fine.'));
  assert.equal(statusOf('single'), 'prepared');
  await chat.stop();
});

void test('the button that stops a training ends the whole row', async () => {
  const chat = await open();
  faux.setResponses([loop(5), sft('slow'), says('It runs.')]);
  await chats.send(chat.id, 'Improve it');
  await chats.approve(chat.id, (await chat.question()).task!, true);
  await until(() => chat.rests() && statusOf('slow') === 'running');
  training.stop('slow');
  faux.setResponses([sft('after'), says('Stopped.')]);
  await tellEnded();
  const own = await chat.question();
  assert.match(chat.text(), /because the person stopped a training\. Start no other/);
  assert.equal(statusOf('after'), 'prepared');
  await chats.approve(chat.id, own.task!, false);
  await until(() => chat.rests() && chat.text().includes('Stopped.'));
  await chat.stop();
});

void test('a later no takes the yes back', async () => {
  const chat = await open();
  faux.setResponses([loop(5), sft('before-no'), says('It runs.')]);
  await chats.send(chat.id, 'Improve it');
  await chats.approve(chat.id, (await chat.question()).task!, true);
  await until(() => chat.rests() && statusOf('before-no') === 'trained');
  faux.setResponses([
    fauxAssistantMessage(
      [
        fauxToolCall(
          'keep_improving',
          { dataset: 'rows', benchmark: 'bench', base_model, trainings: 3, hours: 1 },
          { id: 'later' },
        ),
      ],
      { stopReason: 'toolUse' },
    ),
    sft('after-no'),
    says('Fine.'),
  ]);
  await tellEnded();
  await chats.approve(chat.id, (await chat.question()).task!, false);
  await until(() => statusOf('after-no') === 'prepared' && chat.text().includes('asks on its own'));
  await until(() => chat.asks('after-no'));
  await chats.stop(chat.id);
  assert.equal(statusOf('after-no'), 'prepared');
  await chat.stop();
});

void test('a training that could not start is not counted', async () => {
  const other = training.prepare({
    name: 'slow-other',
    where: 'mac',
    dataset: 'rows',
    base_model,
    prompt_column: 'q',
    answer_column: 'a',
    settings: { max_steps: 1, learning_rate: 1e-5, batch_size: 1, seq_len: 512 },
  });
  await training.start(other.id);
  const chat = await open();
  faux.setResponses([loop(2), sft('busy'), says('The Mac is busy.')]);
  await chats.send(chat.id, 'Improve it');
  await chats.approve(chat.id, (await chat.question()).task!, true);
  await until(() => chat.rests() && chat.text().includes('The Mac is busy.'));
  assert.match(chat.text(), /Another model is training/);
  assert.equal(existsSync(join(DATA, 'runs/busy/listener.json')), false);
  training.stop(other.id);
  for (const name of ['count-one', 'count-two']) {
    faux.setResponses([sft(name), says(`Runs ${name}.`)]);
    await chats.send(chat.id, 'Go on');
    await until(() => chat.rests() && chat.text().includes(`Runs ${name}.`) && statusOf(name) === 'trained');
    // Nobody is told, so that no later test hears of it.
    rmSync(join(DATA, 'runs', name, 'listener.json'));
  }
  faux.setResponses([sft('count-three'), says('Asked.')]);
  await chats.send(chat.id, 'Go on');
  await until(() => chat.asks('count-three'));
  await chats.stop(chat.id);
  await chat.stop();
});

void test('the Stop of the chat ends the row and the training that runs, and wakes nobody', async () => {
  const chat = await open();
  faux.setResponses([loop(5), sft('slow-row'), says('It runs.')]);
  await chats.send(chat.id, 'Improve it');
  await chats.approve(chat.id, (await chat.question()).task!, true);
  await until(() => chat.rests() && statusOf('slow-row') === 'running');
  await chats.stop(chat.id);
  assert.equal(statusOf('slow-row'), 'failed');
  assert.equal(existsSync(join(DATA, 'runs/slow-row/listener.json')), false);
  faux.setResponses([sft('next-row'), says('Asked.')]);
  await chats.send(chat.id, 'Train again');
  await until(() => chat.asks('next-row'));
  assert.equal(statusOf('next-row'), 'prepared');
  await chats.stop(chat.id);
  await chat.stop();
});

void test('the trainer asks the lead during a row and goes on with its yes, which ends with its last report', async () => {
  const chat = await open(),
    hand = calls('delegate', { agent: 'trainer', title: 'Improve', task: 'Improve alone' }),
    { promise: read, resolve } = Promise.withResolvers<void>(),
    state = async () => (await chats.chatStates()).find((c) => c.id === chat.id)?.state;
  const lead = [
      hand,
      says('It has begun.'),
      says('Running, noted.'),
      write('trainer', 'The rows are there.', 'w1'),
      says('I told it.'),
      says('More, noted.'),
      says('All done, noted.'),
      write('trainer', 'Train once more.', 'w2'),
      says('I asked again.'),
    ],
    theirs = [
      loop(5),
      sft('row-one'),
      says('The first runs.'),
      write('lead', 'Rows are missing.', 'w3'),
      sft('row-two'),
      says('The second runs.'),
      read.then(() => says('The goal is met.')),
      sft('row-three'),
      says('Asked.'),
    ];
  faux.setResponses(
    Array.from(
      { length: 18 },
      () =>
        ({ messages }: { messages: ReadonlyArray<{ role: string; content: unknown }> }) =>
          (JSON.stringify(messages.find((m) => m.role === 'user')?.content).includes('Improve alone')
            ? theirs
            : lead
          ).shift()!,
    ),
  );
  await chats.send(chat.id, 'Improve it');
  const ask = await until(() => chat.theirs()?.live.calls.find((c) => c.status === 'sleeping'));
  await chats.approve(chat.id, ask.task!, true);
  await until(() => chat.rests() && chat.text().includes('Running, noted.') && statusOf('row-one') === 'trained');
  const ended = tellEnded();
  await until(() => chat.text().includes('I told it.'));
  await ended;
  await until(() => chat.rests() && chat.text().includes('More, noted.') && statusOf('row-two') === 'trained');
  assert.equal(await state(), 'rests');
  const last = tellEnded();
  await until(() => theirs.length === 2);
  assert.equal(await state(), 'working', 'the trainer reads the result');
  resolve();
  await last;
  await until(() => chat.rests() && chat.text().includes('All done, noted.'));
  await chats.send(chat.id, 'Once more');
  await until(() =>
    chat.theirs()?.live.calls.some((c) => (stringIn(c.details, 'question') ?? '').includes('row-three')),
  );
  assert.equal(statusOf('row-three'), 'prepared', 'the yes ended with the last report');
  assert.equal(await state(), 'asks');
  await chats.stop(chat.id);
  await chat.stop();
});

void test('no new training starts when the time is up', () => {
  const it = { dataset: 'rows', benchmark: 'bench', base_model, trainings: 3, runs: [] };
  assert.equal(loopOver({ ...it, until: Date.now() + 1000 }), null);
  assert.match(loopOver({ ...it, until: Date.now() - 1 }) ?? '', /time is up/);
  assert.match(readFileSync(new URL('../agents/trainer.md', import.meta.url), 'utf8'), /tools: keep_improving/);
});
