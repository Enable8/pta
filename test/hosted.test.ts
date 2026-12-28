import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

/** A stand-in for uv. "job" is a job at Together that loses our process once, "bad" breaks. */
const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
writeFileSync(join(DATA, 'uv'), `#!/bin/bash
folder="\${@: -1}"
echo "$FIREWORKS_API_KEY$TOGETHER_API_KEY" > "$folder/key.txt"
case "$folder" in
  *job*) if [ -f "$folder/job.json" ]; then echo '{"model":"me/job"}' > "$folder/model.json"; else echo '{"id":"ft-1"}' > "$folder/job.json"; fi;;
  *bad*) echo "It could cost more" >&2; exit 1;;
  *) echo '[]' > "$folder/tests.json"; echo '{"model":"accounts/me/models/good"}' > "$folder/model.json";;
esac
`);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}`, FIREWORKS_API_KEY: 'key-f', TOGETHER_API_KEY: 'key-t', TINKER_API_KEY: '' });
const sets = await import('../server/datasets.ts'), training = await import('../server/training.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
async function until(look: () => boolean) { for (let i = 0; i < 200; i++) { if (look()) { return; } await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('It never happened.'); }

sets.createDataset('rows', 'table', 'Rows');
await sets.addRows('rows', [{ data: { q: 'one', a: '1', split: 'train' }, sources: [] }, { data: { q: 'two', a: '2', split: 'test' }, sources: [] }]);
const prepare = (name: string, where: 'fireworks' | 'together' | 'tinker', base_model: string) => training.prepare({ name, where, dataset: 'rows', base_model, prompt_column: 'q', answer_column: 'a', settings: { max_steps: 3, learning_rate: 1e-4, batch_size: 8, seq_len: 512 } });

void test('the question names the most it can cost, and the trained model is found', async () => {
  prepare('good', 'fireworks', 'Qwen/Qwen4-35B-A3B');
  assert.match(await training.question('good'), /at Fireworks\? It sends 1 examples.*test rows.*at most \$0\.\d\d/);
  await training.start('good');
  await until(() => training.getRun('good').status === 'trained');
  assert.equal(training.getRun('good').provider_run, 'accounts/me/models/good');
  assert.equal(readFileSync(join(DATA, 'runs/good/key.txt'), 'utf8').trim(), 'key-f');
  prepare('free', 'fireworks', 'thinkingmachines/Inkling-2-Small');
  assert.match(await training.question('free'), /costs nothing/);
});
void test('a job at Together costs at least $4, and is watched again rather than started again', async () => {
  prepare('job', 'together', 'Qwen/Qwen3.5-4B');
  assert.match(await training.question('job'), /24 passes and costs at most \$4\.00/);
  await training.start('job');
  await until(() => existsSync(join(DATA, 'runs/job/job.json')));
  await new Promise((r) => { setTimeout(r, 200); });
  assert.equal(readFileSync(join(DATA, 'runs/job/key.txt'), 'utf8').trim(), 'key-t');
  assert.equal(training.getRun('job').status, 'running');
  await training.refresh();
  await until(() => training.getRun('job').status === 'trained');
});
void test('a wrong model or a missing key is said, and a broken training says why', async () => {
  prepare('wrong', 'together', 'a/b');
  await assert.rejects(training.question('wrong'), /cannot train "a\/b" from here/);
  prepare('unconnected', 'tinker', 'Qwen/Qwen3.5-4B');
  await assert.rejects(training.start('unconnected'), /Tinker is not connected/);
  prepare('bad', 'fireworks', 'Qwen/Qwen4-35B-A3B');
  await training.question('bad');
  await training.start('bad');
  await until(() => training.getRun('bad').status === 'failed');
  assert.match(training.getRun('bad').error!, /could cost more/);
});
