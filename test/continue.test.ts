import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

/** A stand-in for uv. Each training leaves weights that name it, "bad" breaks. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
writeFileSync(
  join(DATA, 'uv'),
  `#!/bin/bash
folder="\${@: -1}"; name=$(basename "$folder")
if [[ "$*" == *" score "* ]]; then echo '[{"said":"1","seconds":1}]'; exit; fi
if [[ "$name" == bad ]]; then exit 1; fi
if [[ "$*" == *"mac.py"* ]]; then mkdir -p "$folder/adapters"; echo '{"num_layers":16,"lora_parameters":{"rank":8,"scale":20}}' > "$folder/adapters/adapter_config.json"; echo "$name" > "$folder/adapters/adapters.safetensors"; echo '[]' > "$folder/tests.json"; exit; fi
echo "{\\"model\\":\\"there/$name\\",\\"rank\\":16,\\"format\\":\\"plain\\",\\"state\\":\\"me/run-1/$name\\"}" > "$folder/model.json"
`,
);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, {
  DATA_DIR: DATA,
  PATH: `${DATA}:${process.env.PATH}`,
  FIREWORKS_API_KEY: 'key',
  TOGETHER_API_KEY: 'key',
});
const { anObject, fieldAt, read } = await import('../server/shapes.ts');
const sets = await import('../server/datasets.ts'),
  training = await import('../server/training.ts'),
  { MODELS } = await import('../server/mac.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));

const base = MODELS[0].id,
  kept = (name: string, path: string) => readFileSync(join(DATA, 'runs', name, path), 'utf8');
/** Each row has a link of its own, or the one that is given. */
function table(name: string, rows: ReadonlyArray<readonly [q: string, split: string, source?: string]>) {
  sets.createDataset(name, 'table', name);
  sets.importLines(
    name,
    rows
      .map(([q, split, source]) =>
        JSON.stringify({
          url: source ?? `https://example.com/${name}/${q}`,
          q,
          a: q.length % 2 ? 'odd' : 'even',
          split,
        }),
      )
      .join('\n'),
    { q: '{q}', a: '{a}', split: '{split}' },
    '{url}',
    rows.length,
  );
}
const order = (name: string, dataset: string, more: object = {}) => ({
  name,
  where: 'mac' as const,
  dataset,
  base_model: base,
  prompt_column: 'q',
  answer_column: 'a',
  settings: { max_steps: 5, learning_rate: 5e-5, batch_size: 4, seq_len: 512 },
  ...more,
});
async function train(...given: Parameters<typeof order>) {
  const { id } = training.prepare(order(...given)),
    says = await training.question(id);
  await training.start(id);
  for (let i = 0; i < 200 && training.getRun(id).status === 'running'; i++) {
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  return { says, it: training.getRun(id) };
}
const asks = (id: string, prompt: string) => training.answersOf(id, [[{ role: 'user', content: prompt }]]);

table('d1', [
  ['one', 'train', 'https://example.com/1'],
  ['held', 'test'],
]);
table('d2', [
  ['two', 'train'],
  ['held', 'test'],
]);
table('d3', [
  ['three', 'train'],
  ['held', 'test'],
]);
const first = await train('first', 'd1');
void test('a third training in a row still knows the rows of the first, after that model and its dataset were deleted', async () => {
  const second = await train('second', 'd2', { continue_from: 'first' });
  assert.match(first.says, /It teaches mlx-community/);
  assert.match(second.says, /It goes on from "first", which was trained from mlx-community.*costs nothing/);
  assert.equal(kept('second', 'start/adapters.safetensors').trim(), 'first');
  training.deleteModel('first');
  sets.deleteDataset('d1');
  const { it } = await train('third', 'd3', { continue_from: 'second' });
  training.deleteModel('second');
  sets.deleteDataset('d2');
  assert.deepEqual(
    [it.status, it.continues?.run, it.made?.trainings.map((t) => `${t.run} ${t.dataset}`)],
    ['trained', 'second', ['first d1', 'second d2', 'third d3']],
  );
  for (const prompt of ['one', 'two', 'three']) {
    await assert.rejects(asks('third', prompt), /trained on 1 of the 1 prompts/);
  }
  assert.equal((await asks('third', 'held'))[0].said, '1');
  // The same prompt, and other words about the same record.
  table('exam', [
    ['one', 'test'],
    ['first in other words', 'test', 'https://example.com/1'],
    ['new', 'test'],
  ]);
  table('d4', [
    ['four', 'train'],
    ['two', 'test'],
  ]);
  assert.throws(
    () => training.prepare(order('fourth', 'd4', { continue_from: 'third', benchmark: 'exam' })),
    /"third" has learned already.* from 2 of the 3 rows or tasks .*: r1, r2\./,
  );
  assert.throws(() => training.prepare(order('fourth', 'd4', { continue_from: 'third' })), /from 1 of the 1 rows/);
  assert.equal(
    training.prepare(order('fourth', 'd4', { benchmark: 'exam' })).status,
    'prepared',
    'one that starts anew may be tested with them',
  );
  assert.equal(existsSync(join(DATA, 'runs/fourth/start')), false);
});
void test('a model from before this was kept still tells what it learned from', async () => {
  table('d5', [
    ['five', 'train', 'https://example.com/5'],
    ['held', 'test'],
  ]);
  await train('older', 'd5');
  rmSync(join(DATA, 'runs/older/learned.json'));
  table('d6', [
    ['six', 'train'],
    ['five again', 'test', 'https://example.com/5'],
    ['held', 'test'],
  ]);
  assert.throws(() => training.prepare(order('newer', 'd6', { continue_from: 'older' })), /from 1 of the 2 rows/);
  await assert.rejects(asks('older', 'five'), /trained on 1 of the 1 prompts/);
});
void test('no training goes on from what cannot work', async () => {
  table('plain', [
    ['seven', 'train'],
    ['held', 'test'],
  ]);
  await train('whole', 'plain');
  await train('bad', 'plain');
  training.prepare(order('waiting', 'plain'));
  const refused = (from: string, says: RegExp, more: object = {}) => {
    assert.throws(() => training.prepare(order('next', 'plain', { continue_from: from, ...more })), says);
  };
  refused('nobody', /no training "nobody"/);
  refused('bad', /not a finished model/);
  refused('waiting', /not a finished model/);
  refused('whole', /trained from mlx-community\/.* same base model/, { base_model: MODELS[1].id });
  refused('whole', /trained on this Mac, and its weights are not moved\. A training at Tinker/, { where: 'tinker' });
  refused('whole', /Prime Intellect cannot go on/, { where: 'prime' });
  const path = join(DATA, 'runs/whole/run.json'),
    it = JSON.parse(readFileSync(path, 'utf8'));
  writeFileSync(path, JSON.stringify({ ...it, made: { ...it.made, revision: 'older' } }));
  refused('whole', /another version of/);
  assert.throws(() => training.getRun('next'), /no training/);
});
const start = (id: string) => fieldAt(read(anObject, JSON.parse(kept(id, 'settings.json')), id), 'start');
const price = (says: string) => /at most \$[\d.]+/.exec(says)?.[0];
const change = (more: object, made: object = {}) => {
  const path = join(DATA, 'runs/f1/run.json'),
    it = JSON.parse(readFileSync(path, 'utf8'));
  writeFileSync(path, JSON.stringify({ ...it, ...more, made: { ...it.made, ...made } }));
};
void test('a provider is told which weights to go on from, and the question names the model', async () => {
  const there = { where: 'fireworks', base_model: 'Qwen/Qwen4-35B-A3B' },
    job = { where: 'together', base_model: 'Qwen/Qwen3.5-4B' };
  table('far', [
    ['eight', 'train'],
    ['held', 'test'],
  ]);
  const begun = await train('f1', 'far', there),
    went = await train('f2', 'far', { ...there, continue_from: 'f1' });
  assert.match(went.says, /goes on from "f1", trains accounts\/fireworks\/models\/qwen4/);
  assert.ok(price(went.says));
  assert.equal(price(went.says), price(begun.says));
  assert.deepEqual([start('f1'), start('f2')], [undefined, { path: 'me/run-1/f1', rank: 16, format: 'plain' }]);
  await train('t1', 'far', job);
  await train('t2', 'far', { ...job, continue_from: 't1' });
  assert.partialDeepStrictEqual(start('t2'), { path: 'there/t1' });
  change({ finished: new Date(Date.now() - 31 * 86_400_000).toISOString() });
  assert.throws(
    () => training.prepare(order('f3', 'far', { ...there, continue_from: 'f1' })),
    /for 30 days, and they are over/,
  );
  change({}, { state: undefined });
  assert.throws(() => training.prepare(order('f3', 'far', { ...there, continue_from: 'f1' })), /before PTA kept/);
});
