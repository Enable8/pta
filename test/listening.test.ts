import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { numberIn } from '../server/shapes.ts';
import type { Item, JsonObject, Update } from '../server/shapes.ts';

/** A stand-in for uv, which trains until the file "end" is there. */
const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
writeFileSync(join(DATA, 'uv'), `#!/bin/bash
folder="\${@: -1}"
while [ ! -e "${DATA}/end" ]; do sleep 0.05; done
echo '[{"prompt":"two","right":"2","before":"b","after":"the new answer"}]' > "$folder/tests.json"
`);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const { LEAD, team } = await import('../server/team.ts'), chats = await import('../server/chats.ts'), { models } = await import('../server/models.ts');
const sets = await import('../server/datasets.ts'), training = await import('../server/training.ts'), { tellEnded, tellOnTheWay } = await import('../server/listening.ts');
const faux = fauxProvider(), trainer = team.find((r) => r.id === 'trainer')!;
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1'; trainer.model = 'faux/faux-1';
after(async () => { await chats.closeAll(); rmSync(DATA, { recursive: true, force: true }); });
async function until<T>(look: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 200; i++) { const found = look(); if (found) { return found; } await new Promise((r) => { setTimeout(r, 25); }); }
  throw new Error('It never happened.');
}

const says = (text: string) => fauxAssistantMessage([fauxText(text)]), items = (all: Array<Update>): Array<Item> => all.flatMap((u) => u.items);
const calls = (name: string, args: JsonObject) => fauxAssistantMessage([fauxToolCall(name, args, { id: `call-${name}` })], { stopReason: 'toolUse' });
void test('the trainer starts a training, hears when it ends, and its report comes into the chat', async () => {
  sets.createDataset('rows', 'table', 'Rows');
  await sets.addRows('rows', [{ data: { q: 'one', a: '1', split: 'train' }, sources: [] }, { data: { q: 'two', a: '2', split: 'test' }, sources: [] }]);
  faux.setResponses([
    calls('delegate', { agent: 'trainer', title: 'Train', task: 'Train on rows' }),
    calls('mcp__training__sft', { name: 'mine', where: 'mac', dataset: 'rows', base_model: '', prompt_column: 'q', answer_column: 'a', max_steps: 5, learning_rate: 5e-5, batch_size: 4, seq_len: 512 }),
    says('It runs.'), says('Ask me anything meanwhile.'), says('Halfway: step 3 of 5.'), says('Halfway, noted.'), says('The loss of step 4 is no number.'), says('Broken, noted.'), says('No step for 1000 seconds.'), says('Quiet, noted.'), says('It learned the tone.'), says('Good news.'),
  ]);
  const chat = chats.createChat('Train it'), root: Array<Update> = [], theirs: Array<Update> = [], rests = () => root.at(-1)?.live.busy === false;
  await chats.send(chat.id, 'Train it');
  const stop = await chats.follow(chat.id, null, async (u) => { root.push(u); });
  const made = await until(() => numberIn(root.at(-1)?.live.calls[0]?.details, 'conversation')), stopTheirs = await chats.follow(chat.id, made, async (u) => { theirs.push(u); });
  const question = await until(() => theirs.at(-1)?.live.calls.find((c) => c.status === 'sleeping'));
  assert.equal((await chats.chatStates()).find((c) => c.id === chat.id)?.state, 'asks', 'the menu shows the question of a teammate');
  await chats.approve(chat.id, question.task!, true);
  await until(() => rests() && JSON.stringify(items(root)).includes('Ask me anything'));
  assert.equal(training.getRun('mine').status, 'running', 'the lead is free while it trains');
  await tellEnded();
  assert.ok(existsSync(join(DATA, 'runs/mine/listener.json')), 'nothing is told before the end');

  // On the way: each reason wakes the trainer once, and what it says is a note and goes to the lead.
  const now = Date.now() / 1000, steps = (last: number, at = now) => writeFileSync(join(DATA, 'runs/mine/metrics.jsonl'), Array.from({ length: last }, (_, n) => `${JSON.stringify({ step: n + 1, at: at + n - last, loss: n === 3 ? null : 1 })}\n`).join(''));
  const wakes = () => (JSON.stringify(items(theirs)).match(/is running, at step/g) ?? []).length, notes = () => training.detailsOf('mine').notes;
  steps(2); await tellOnTheWay();
  assert.equal(wakes(), 0, 'nothing happened yet');
  steps(3); await Promise.all([tellOnTheWay(), tellOnTheWay()]); await tellOnTheWay();
  await until(() => rests() && JSON.stringify(items(root)).includes('Halfway, noted'));
  assert.deepEqual([notes(), wakes()], [[{ step: 3, text: 'Halfway: step 3 of 5.' }], 1]);
  steps(4); await tellOnTheWay(); await tellOnTheWay();
  await until(() => rests() && JSON.stringify(items(root)).includes('Broken, noted'));
  assert.deepEqual([notes()[1], wakes()], [{ step: 4, text: 'The loss of step 4 is no number.' }, 2]);
  assert.match(JSON.stringify(items(theirs)), /The loss of step 4 is not a number/);
  // Quiet for long, while the test rows are answered: nobody is woken for that.
  steps(4, now - 1000); writeFileSync(join(DATA, 'runs/mine/rounds.json'), '[{"step":4,"said":[]}]');
  await tellOnTheWay();
  assert.equal(wakes(), 2);
  rmSync(join(DATA, 'runs/mine/rounds.json'));
  await tellOnTheWay(); await tellOnTheWay();
  await until(() => rests() && JSON.stringify(items(root)).includes('Quiet, noted'));
  assert.deepEqual([notes().length, wakes()], [3, 3]);

  writeFileSync(join(DATA, 'end'), '');
  await until(() => training.getRun('mine').status === 'trained');
  await Promise.all([tellEnded(), tellEnded()]);
  await until(() => rests() && JSON.stringify(items(root)).includes('Good news'));
  assert.match(JSON.stringify(items(theirs)), /has ended: trained[\s\S]*the new answer/);
  assert.deepEqual(items(root).filter((i) => i.type === 'report').map(({ agent, text }) => ({ agent, text })), ['Halfway: step 3 of 5.', 'The loss of step 4 is no number.', 'No step for 1000 seconds.', 'It learned the tone.'].map((text) => ({ agent: 'trainer', text })));
  assert.equal(existsSync(join(DATA, 'runs/mine/listener.json')), false);
  await tellEnded();
  assert.equal(items(root).filter((i) => i.type === 'report').length, 4, 'it is told once');
  await stop(); await stopTheirs();
});
