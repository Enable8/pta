import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { BACKGROUND_CONTEXT } from '@earendil-works/chord/context';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { stringIn } from '../server/shapes.ts';
import type { Update } from '../server/shapes.ts';

/** A stand-in for the CLI of Prime Intellect. It notes what it was asked and answers in the forms its help describes. */
const DATA = mkdtempSync(join(tmpdir(), 'groundwork-')), LOG = join(DATA, 'asked.txt');
writeFileSync(join(DATA, 'uvx'), `#!/bin/bash
shift 4
echo "$*" >> "${LOG}"
case "$*" in
  "train gpus"*) echo '{"onDemand":[{"gpuType":"H200_141GB","pricePerGpuHour":2.5,"atCapacity":false}]}';;
  "train get"*) echo '{"run":{"id":"run-1","status":"COMPLETED"}}';;
  "train validate"*) echo ok;;
  "train "*) echo '{"runId":"run-1"}';;
esac
`);
chmodSync(join(DATA, 'uvx'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PRIME_API_KEY: 'test', PATH: `${DATA}:${process.env.PATH}` });

const { LEAD } = await import('../server/team.ts'), chats = await import('../server/chats.ts'), { models } = await import('../server/models.ts');
const sets = await import('../server/datasets.ts'), training = await import('../server/training.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
after(async () => { await chats.closeAll(); rmSync(DATA, { recursive: true }); });

const asked = () => (existsSync(LOG) ? readFileSync(LOG, 'utf8') : '');
async function until<T>(look: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 200; i++) { const found = look(); if (found) { return found; } await new Promise((r) => { setTimeout(r, 25); }); }
  throw new Error('It never happened.');
}
async function ask(name: string) {
  training.prepare({ name, where: 'prime', dataset: 'rows', base_model: 'Qwen/Qwen3-4B', prompt_column: 'q', answer_column: 'a', settings: { max_steps: 5, learning_rate: 2e-5, batch_size: 8, seq_len: 512 } });
  faux.setResponses([fauxAssistantMessage([fauxToolCall('start_training', { training: name }, { id: 'call-1' })], { stopReason: 'toolUse' }), fauxAssistantMessage([fauxText('Done.')])]);
  const chat = chats.createChat('Start it'), seen: Array<Update> = [];
  await chats.send(chat.id, 'Start it');
  const stop = await chats.follow(chat.id, null, async (u) => { seen.push(u); });
  const call = await until(() => seen.at(-1)?.live.calls.find((c) => c.status === 'sleeping'));
  return { chat, call, seen, stop };
}

void test('nothing is sent before a yes, and the question names price and size', async () => {
  sets.createDataset('rows', 'table', 'Rows');
  sets.addRows('rows', [{ data: { q: 'one', a: '1' }, sources: [] }]);
  const { chat, call, seen, stop } = await ask('yes');
  assert.match(stringIn(call.details, 'question') ?? '', /1 examples.*\$2\.50 per GPU hour/);
  assert.doesNotMatch(asked(), /volumes|--volume/);
  assert.equal(await chats.approve(chat.id, call.task!, true), 'delivered');
  await until(() => seen.at(-1)?.live.busy === false);
  assert.match(asked(), /volumes create groundwork-yes[\s\S]*volumes put groundwork-yes[\s\S]*train validate[\s\S]*--volume groundwork-yes --yes/);
  assert.equal(training.getRun('yes').status, 'running');
  assert.deepEqual(training.trainedModels(), []);
  await training.refresh();
  assert.deepEqual(training.trainedModels().map((m) => m.id), ['yes']);
  await assert.rejects(training.start('yes'), /started already/);
  await stop();
});
void test('a chat keeps the model chosen for it, and only listed models can be chosen', async () => {
  const { id } = chats.choices().at(-1)!, chat = chats.createChat('Hello', id), { root } = await chats.openChat(chat.id);
  assert.notEqual(id, LEAD.model);
  assert.equal(chats.listChats().find((c) => c.id === chat.id)?.model, id);
  const { model } = await root.agent(BACKGROUND_CONTEXT);
  assert.equal(`${model?.provider}/${model?.modelId}`, id);
  assert.throws(() => chats.createChat('Hello', 'azure/none'), /no such model/);
});
void test('a no starts nothing', async () => {
  const { chat, call, seen, stop } = await ask('no');
  await chats.approve(chat.id, call.task!, false);
  await until(() => seen.at(-1)?.live.busy === false);
  assert.doesNotMatch(asked(), /groundwork-no/);
  assert.equal(training.getRun('no').status, 'prepared');
  await stop();
});
