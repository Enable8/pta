import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

/** A stand-in for uv: the last argument is the folder of the run. "slow" trains until it is stopped, "bad" breaks. */
const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
writeFileSync(join(DATA, 'uv'), `#!/bin/bash
folder="\${@: -1}"
case "$folder" in
  *slow*) sleep 30;;
  *bad*) echo "Row 3 is too long" >&2; exit 1;;
  *) sleep 0.3; echo '[{"prompt":"q","right":"a","before":"b","after":"a"}]' > "$folder/tests.json";;
esac
`);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const sets = await import('../server/datasets.ts'), training = await import('../server/training.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
async function until(look: () => boolean) { for (let i = 0; i < 200; i++) { if (look()) { return; } await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('It never happened.'); }

sets.createDataset('rows', 'table', 'Rows');
await sets.addRows('rows', [{ data: { q: 'one', a: '1', split: 'train' }, sources: [] }, { data: { q: 'two', a: '2', split: 'test' }, sources: [] }]);
const prepare = (name: string) => training.prepare({ name, where: 'mac', dataset: 'rows', base_model: '', prompt_column: 'q', answer_column: 'a', settings: { max_steps: 5, learning_rate: 5e-5, batch_size: 4, seq_len: 512 } });

void test('a training on this Mac ends as a model, with the test rows kept out of it', async () => {
  prepare('good');
  assert.match(await training.question('good'), /costs nothing and no record leaves this computer/);
  assert.doesNotMatch(readFileSync(join(DATA, 'runs/good/dataset/train.jsonl'), 'utf8'), /two/);
  assert.match(readFileSync(join(DATA, 'runs/good/test.jsonl'), 'utf8'), /two/);
  assert.equal((await training.start('good')).status, 'running');
  await until(() => training.getRun('good').status === 'trained');
  assert.equal(training.detailsOf('good').tests?.length, 1);
});
const line = (n: number, q: string) => JSON.stringify({ url: `https://example.com/${n}`, q, a: 'x' });
void test('the benchmark is the test, and nothing in it is trained on', async () => {
  const order = { where: 'mac' as const, base_model: '', prompt_column: 'q', answer_column: 'a', settings: { max_steps: 5, learning_rate: 5e-5, batch_size: 4, seq_len: 512 } };
  for (const name of ['bench', 'learn', 'copied']) { sets.createDataset(name, 'table', name); }
  const lines = [line(1, 'first'), line(2, 'second'), line(3, 'third')].join('\n'), columns = { q: '{q}', a: '{a}' };
  sets.importLines('bench', lines, columns, '{url}', 1);
  assert.deepEqual(sets.importLines('learn', lines, columns, '{url}', 10, 'bench').added.map((r) => r['q']), ['second', 'third']);
  training.prepare({ ...order, name: 'apart', dataset: 'learn', benchmark: 'bench' });
  assert.match(readFileSync(join(DATA, 'runs/apart/test.jsonl'), 'utf8'), /first/);
  sets.importLines('copied', [line(1, 'other words'), line(8, 'first'), line(9, 'new')].join('\n'), columns, '{url}', 10);
  assert.throws(() => training.prepare({ ...order, name: 'mixed', dataset: 'copied', benchmark: 'bench' }), /2 rows of copied are also in the benchmark bench: r1, r2/);
});
void test('a broken training says why, one runs at a time, and it can be stopped', async () => {
  for (const name of ['bad', 'slow', 'next']) { prepare(name); }
  await training.start('bad');
  await until(() => training.getRun('bad').status === 'failed');
  assert.match(training.getRun('bad').error!, /Row 3 is too long/);
  await training.start('slow');
  await assert.rejects(training.start('next'), /One at a time/);
  await until(() => training.getRun('slow').status === 'running');
  training.stop('slow');
  assert.equal(training.getRun('slow').error, 'You stopped it.');
  await training.start('next');
});
void test('only a trained model can be deleted, and its folder goes with it', async () => {
  prepare('gone');
  assert.throws(() => training.deleteModel('gone'), /not a trained model/);
  await until(() => training.listRuns().every((r) => r.status !== 'running'));
  await training.start('gone');
  assert.throws(() => training.deleteModel('gone'), /not a trained model/);
  await until(() => training.getRun('gone').status === 'trained');
  training.deleteModel('gone');
  assert.equal(existsSync(join(DATA, 'runs/gone')), false);
  assert.ok(!training.trainedModels().some((m) => m.id === 'gone'));
  assert.ok(training.trainedModels().some((m) => m.id === 'good'));
});
