import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

/** A stand-in for uv: the last argument is the folder of the run. "slow" trains until it is stopped, "bad" breaks. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
writeFileSync(
  join(DATA, 'uv'),
  `#!/bin/bash
folder="\${@: -1}"
if [[ "$*" == *"mac.py score"* ]]; then cat > "$folder/asked.json"; echo '[{"said":"hello","seconds":1}]'; exit; fi
if [[ "$*" == *"mac.py ask"* ]]; then
  echo x >> "$folder/loads"
  while read -r line; do if [[ "$line" == *break* ]]; then echo "No memory" >&2; exit 1; fi; echo "{\\"before\\":$line,\\"after\\":\\"b\\"}"; done; exit
fi
case "$folder" in
  *slow*) sleep 30;;
  *bad*) echo "Row 3 is too long" >&2; exit 1;;
  *) sleep 0.3; echo '[{"prompt":"q","right":"a","before":"b","after":"a"}]' > "$folder/tests.json";;
esac
`,
);
chmodSync(join(DATA, 'uv'), 0o755);
// A model from before it was kept what it takes to use one.
mkdirSync(join(DATA, 'runs/early/adapters'), { recursive: true });
writeFileSync(
  join(DATA, 'runs/early/run.json'),
  JSON.stringify({
    id: 'early',
    where: 'mac',
    dataset: 'gone',
    base_model: 'a/b',
    examples: 1,
    settings: { max_steps: 1, learning_rate: 1, batch_size: 1, seq_len: 1 },
    created: '2026-12-28T00:00:00.000Z',
    status: 'trained',
    provider_run: '1',
    finished: '2026-12-28T00:00:00.000Z',
    error: null,
  }),
);
writeFileSync(join(DATA, 'runs/early/settings.json'), JSON.stringify({ model: 'a/b', revision: 'c1' }));
writeFileSync(
  join(DATA, 'runs/early/adapters/adapter_config.json'),
  JSON.stringify({ num_layers: 16, lora_parameters: { rank: 8, dropout: 0, scale: 20 } }),
);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const sets = await import('../server/datasets.ts'),
  training = await import('../server/training.ts'),
  { MODELS } = await import('../server/mac.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
async function until(look: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (look()) {
      return;
    }
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  throw new Error('It never happened.');
}

sets.createDataset('rows', 'table', 'Rows');
await sets.addRows('rows', [
  { data: { q: 'one', a: '1', split: 'train' }, sources: [] },
  { data: { q: 'two', a: '2', split: 'test' }, sources: [] },
]);
sets.createDataset('sorted', 'table', 'Sorted');
await sets.addRows(
  'sorted',
  ['one', 'two', 'three', 'four', 'five', 'six'].map((q, n) => ({ data: { q, a: n % 2 ? 'No' : 'Yes' }, sources: [] })),
);
sets.createDataset('free', 'table', 'Free text');
await sets.addRows(
  'free',
  ['one', 'two'].map((q) => ({ data: { q, a: `${q} ${'and more '.repeat(10)}` }, sources: [] })),
);
const prepare = (name: string) =>
  training.prepare({
    name,
    where: 'mac',
    dataset: 'rows',
    base_model: MODELS[1].id,
    prompt_column: 'q',
    answer_column: 'a',
    settings: { max_steps: 5, learning_rate: 5e-5, batch_size: 4, seq_len: 512 },
  });

void test('a training on this Mac ends as a model, with the test rows kept out of it', async () => {
  prepare('good');
  assert.match(await training.question('good'), /costs nothing and no record leaves this computer/);
  assert.doesNotMatch(readFileSync(join(DATA, 'runs/good/dataset/train.jsonl'), 'utf8'), /two/);
  assert.match(readFileSync(join(DATA, 'runs/good/test.jsonl'), 'utf8'), /two/);
  assert.equal((await training.start('good')).status, 'running');
  await until(() => training.getRun('good').status === 'trained');
  assert.equal(training.detailsOf('good').tests?.length, 1);
});
void test('a model tells what it takes to use it, also one from before that was kept', () => {
  assert.deepEqual(JSON.parse(readFileSync(join(DATA, 'runs/early/run.json'), 'utf8')).made, {
    folder: join(DATA, 'runs/early/adapters'),
    base: 'a/b',
    revision: 'c1',
    lora: { rank: 8, dropout: 0, scale: 20, layers: 16 },
    trainings: [
      {
        run: 'early',
        where: 'mac',
        dataset: 'gone',
        examples: 1,
        settings: { max_steps: 1, learning_rate: 1, batch_size: 1, seq_len: 1 },
        finished: '2026-12-28T00:00:00.000Z',
      },
    ],
  });
  const { made } = training.getRun('good');
  assert.deepEqual(
    [made?.folder, made?.revision, made?.trainings[0]?.version?.number, made?.trainings[0]?.programs],
    [join(DATA, 'runs/good/adapters'), MODELS[1].revision, 2, ['mlx-lm==0.32.2', 'mlx==0.33.0']],
  );
});
void test('a trained model goes on with a conversation, but not with one it learned from', async () => {
  const talk = [
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello' },
    { role: 'user', content: 'And now?' },
  ] as const;
  assert.equal((await training.answersOf('good', [talk]))[0].said, 'hello');
  assert.deepEqual(JSON.parse(readFileSync(join(DATA, 'runs/good/asked.json'), 'utf8')), [talk]);
  await assert.rejects(training.answersOf('good', [[{ role: 'user', content: 'one' }]]), /trained on 1 of the 1/);
  await assert.rejects(training.answersOf('good', [talk.slice(0, 2)]), /end with a message of the user/);
  prepare('unready');
  await assert.rejects(training.answersOf('unready', [talk]), /Only a model that was trained/);
});
void test('a decision model learns to choose from the answers of the dataset, and free text is refused', () => {
  const kev = MODELS.find((m) => m.on)!,
    order = {
      where: 'mac' as const,
      base_model: kev.id,
      prompt_column: 'q',
      answer_column: 'a',
      settings: { max_steps: 5, learning_rate: 1e-4, batch_size: 8, seq_len: 512 },
    };
  training.prepare({ ...order, name: 'sorts', dataset: 'sorted' });
  const { model, revision, on, answers } = JSON.parse(readFileSync(join(DATA, 'runs/sorts/settings.json'), 'utf8'));
  assert.deepEqual(
    { model, revision, on, answers },
    { model: kev.id, revision: kev.revision, on: kev.on, answers: ['No', 'Yes'] },
  );
  assert.throws(
    () => training.prepare({ ...order, name: 'writes', dataset: 'free' }),
    /short list of answers.*Take an LLM/,
  );
});
const line = (n: number, q: string) => JSON.stringify({ url: `https://example.com/${n}`, q, a: 'x' });
const loads = () => readFileSync(join(DATA, 'runs/good/loads'), 'utf8').length / 2;
void test('a model that is tried is loaded once, and again after it broke or something else was asked of it', async () => {
  training.ready('good');
  assert.deepEqual(await Promise.all([training.ask('good', 'one\nline'), training.ask('good', 'two')]), [
    { before: 'one\nline', after: 'b' },
    { before: 'two', after: 'b' },
  ]);
  assert.equal(loads(), 1);
  await assert.rejects(training.ask('good', 'break'), /No memory/);
  assert.equal((await training.ask('good', 'three')).before, 'three');
  assert.equal(loads(), 2);
  await training.answersOf('good', [[{ role: 'user', content: 'Hi' }]]);
  assert.equal((await training.ask('good', 'four')).before, 'four');
  assert.equal(loads(), 3);
});
void test('the benchmark is the test, and nothing in it is trained on', async () => {
  const order = {
    where: 'mac' as const,
    base_model: MODELS[1].id,
    prompt_column: 'q',
    answer_column: 'a',
    settings: { max_steps: 5, learning_rate: 5e-5, batch_size: 4, seq_len: 512 },
  };
  for (const name of ['bench', 'learn', 'copied']) {
    sets.createDataset(name, 'table', name);
  }
  const lines = [line(1, 'first'), line(2, 'second'), line(3, 'third')].join('\n'),
    columns = { q: '{q}', a: '{a}' };
  sets.importLines('bench', lines, columns, '{url}', 1);
  assert.deepEqual(
    sets.importLines('learn', lines, columns, '{url}', 10, 'bench').added.map((r) => r['q']),
    ['second', 'third'],
  );
  training.prepare({ ...order, name: 'apart', dataset: 'learn', benchmark: 'bench' });
  assert.match(readFileSync(join(DATA, 'runs/apart/test.jsonl'), 'utf8'), /first/);
  sets.importLines(
    'copied',
    [line(1, 'other words'), line(8, 'first'), line(9, 'new')].join('\n'),
    columns,
    '{url}',
    10,
  );
  assert.throws(
    () => training.prepare({ ...order, name: 'mixed', dataset: 'copied', benchmark: 'bench' }),
    /2 rows of copied are also in the benchmark bench: r1, r2/,
  );
});
void test('the page gets every step, the right answers of each test, and other models on the same rows', async () => {
  const words = ['one', 'two', 'three', 'four', 'five', 'six'],
    order = {
      where: 'mac' as const,
      base_model: MODELS[1].id,
      prompt_column: 'q',
      answer_column: 'a',
      settings: { max_steps: 10, learning_rate: 5e-5, batch_size: 4, seq_len: 512 },
    };
  sets.createDataset('short', 'table', 'Short answers');
  const added = await sets.addRows(
    'short',
    words.map((q, n) => ({ data: { q, a: n % 2 ? 'No' : 'Yes', split: n < 3 ? 'test' : 'train' }, sources: [] })),
  );
  training.prepare({ ...order, name: 'curve', dataset: 'short' });
  assert.match(await training.question('curve'), /It answers the test rows before, 4 times on the way, and after\./);
  const home = join(DATA, 'runs/curve'),
    ids = added.slice(0, 3).map((r) => r.id),
    version = sets.datasetVersions('short')[0].id;
  assert.deepEqual(JSON.parse(readFileSync(join(home, 'settings.json'), 'utf8')).test_at, [2, 4, 6, 8]);
  writeFileSync(join(home, 'metrics.jsonl'), '{"step":1,"at":1,"loss":2}\n{"step":2,"at":2,"loss":null}\n{"step":3');
  writeFileSync(
    join(home, 'rounds.json'),
    JSON.stringify([
      { step: 0, said: ['yes.', 'maybe', 'Yes'] },
      { step: 2, said: ['yes', 'no'] },
    ]),
  );
  const cases = (...said: Array<string>) =>
      said.map((text, n) => ({
        id: ids[n],
        said: text,
        score: text === ['Yes', 'No', 'Yes'][n] ? 1 : 0,
        cost: 0,
        seconds: 1,
      })),
    score = (name: string, more: object) => ({
      model: name,
      name,
      at: '',
      version,
      cases: cases('Yes', 'Yes', 'Yes'),
      ...more,
    });
  writeFileSync(
    sets.scoresFile('short'),
    JSON.stringify([
      score('whole', {}),
      score('older', { version: 'x' }),
      score('partly', { cases: cases('Yes', 'No') }),
      score('judged', { graders: [{ name: 'g', model: 'j', mark: 'x' }] }),
      score('other column', { cases: cases('Yes', 'No', 'Yes').map((c) => ({ ...c, score: 0 })) }),
    ]),
  );
  const { points, rounds, notes, lines } = training.detailsOf('curve');
  assert.deepEqual(
    { points, rounds, notes, lines },
    {
      points: [
        { step: 1, loss: 2 },
        { step: 2, loss: null },
      ],
      rounds: [
        { step: 0, right: 2, of: 3, done: 3 },
        { step: 2, right: 2, of: 3, done: 2 },
      ],
      notes: [],
      lines: [{ name: 'whole', right: 2, of: 3 }],
    },
  );
  prepare('wordy');
  assert.equal(
    'test_at' in JSON.parse(readFileSync(join(DATA, 'runs/wordy/settings.json'), 'utf8')),
    false,
    'free text is not counted',
  );
  assert.deepEqual(
    [training.detailsOf('good').points, training.detailsOf('good').rounds, training.detailsOf('good').lines],
    [[], [], []],
  );
});
void test('a broken training says why, one runs at a time, and it can be stopped', async () => {
  for (const name of ['bad', 'slow', 'next']) {
    prepare(name);
  }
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
