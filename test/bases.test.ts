import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

/** A stand-in for uv. Of the 20 questions each model gets as many right as it says here, and needs so many seconds for one. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  KNOWS = {
    'Qwen3-4B': [15, 3],
    'gemma-4-e4b': [16, 2],
    'gemma-4-e2b': [15, 1],
    granite: [4, 0.1],
    'kev-4b': [12, 0.3],
  };
writeFileSync(
  join(DATA, 'uv'),
  `#!${process.execPath}
const { readFileSync, writeFileSync } = require('node:fs'), folder = process.argv.at(-1), { model, system, on, answers } = JSON.parse(readFileSync(folder + '/settings.json', 'utf8'));
writeFileSync(${JSON.stringify(join(DATA, 'told.json'))}, JSON.stringify({ folder, system, on, answers }));
if (process.argv.at(-2) === 'chat') {
  require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => console.log(JSON.stringify({ said: JSON.parse(line).length === 1 ? '\`\`\`bash\\necho hi\\n\`\`\`' : 'Done by ' + model })));
  return;
}
const [right, seconds] = Object.entries(${JSON.stringify(KNOWS)}).find(([name]) => model.includes(name))[1];
console.log(JSON.stringify(JSON.parse(readFileSync(0, 'utf8')).map((_, n) => ({ said: n < right ? 'Yes' : 'No', seconds }))));
`,
);
// A stand-in for Harbor. Like solver.py it asks twice, and the task is solved when the model says that it is done.
writeFileSync(
  join(DATA, 'harbor'),
  `#!${process.execPath}
const { mkdirSync, writeFileSync } = require('node:fs'), at = (flag) => process.argv[process.argv.indexOf(flag) + 1], trial = at('-o') + '/' + at('--job-name') + '/trial';
const ask = async (messages) => (await fetch(process.env.MODEL_URL, { method: 'POST', headers: { authorization: 'Bearer ' + process.env.MODEL_KEY }, body: JSON.stringify(messages) })).json();
(async () => {
  const talk = [{ role: 'user', content: 'Do it' }], first = await ask(talk), last = await ask([...talk, { role: 'assistant', content: first }, { role: 'user', content: 'hi' }]);
  mkdirSync(trial, { recursive: true });
  writeFileSync(trial + '/result.json', JSON.stringify({ agent_execution: { started_at: '2027-01-01T00:00:00Z', finished_at: '2027-01-01T00:00:30Z' }, verifier_result: { rewards: { reward: first.includes('echo hi') && last.startsWith('Done') ? 1 : 0 } } }));
})();
`,
);
for (const program of ['uv', 'harbor']) {
  chmodSync(join(DATA, program), 0o755);
}
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const sets = await import('../server/datasets.ts'),
  scores = await import('../server/scores.ts'),
  { MODELS } = await import('../server/mac.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
const idOf = (name: string) => MODELS.find((m) => m.id.includes(name))?.id ?? '',
  order = { dataset: 'cases', prompt_column: 'q', answer_column: 'a', instructions: 'Is it so?' };
const never = () => Promise.reject(new Error('No code runs here.'));
sets.createDataset('cases', 'table', 'Cases');
await sets.addRows('cases', [
  ...Array.from({ length: 20 }, (_, n) => ({ data: { q: `question ${n}`, a: 'Yes', split: 'test' }, sources: [] })),
  { data: { q: 'learn', a: 'No', split: 'train' }, sources: [] },
]);

void test('the open models of this Mac are measured before any training, for free and with the instructions of the others', async () => {
  assert.deepEqual(
    ['base model on this Mac', 'decision model on this Mac'].map(
      (type) => scores.candidates().filter((c) => c.type === type).length,
    ),
    [MODELS.filter((m) => !m.on).length, MODELS.filter((m) => m.on).length],
  );
  const plan = scores.prepareScores({ ...order, models: [idOf('gemma-4-e4b')] });
  assert.match(
    plan.question,
    /^Measure Gemma 4 E4B on 20 test rows of cases\? It costs nothing and no record leaves this computer\. The base model answers on this Mac.*downloads 5\.2 GB\.$/,
  );
  const [result] = await scores.score(plan, never);
  assert.ok('success' in result, JSON.stringify(result));
  assert.deepEqual([result.name, result.success, result.cost, result.seconds], ['Gemma 4 E4B', 0.8, 0, 2]);
  const { folder, system } = JSON.parse(readFileSync(join(DATA, 'told.json'), 'utf8'));
  assert.match(system[0].content, /^Is it so\?\n\nAnswer with exactly one of these lines.*\n\nNo\nYes$/s);
  assert.throws(() => readFileSync(folder), /ENOENT/, 'nothing stays behind');
  assert.equal(scores.scoreboard('cases').versions[0].recommended, undefined, 'one alone is no choice');
});
void test('the fastest of the models that are too close to the best one to tell apart is recommended', async () => {
  await scores.score(
    scores.prepareScores({ ...order, models: ['Qwen3-4B', 'gemma-4-e2b', 'granite'].map(idOf) }),
    never,
  );
  const [{ bases, recommended, places }] = scores.scoreboard('cases').versions;
  assert.deepEqual([bases.length, places[0].name, recommended], [4, 'Gemma 4 E4B', idOf('gemma-4-e2b')]);
});
void test('a decision model of this Mac gets the question and the answers apart, and no work that has to be written', async () => {
  const kev = idOf('kev-4b'),
    [result] = await scores.score(scores.prepareScores({ ...order, models: [kev] }), never);
  assert.ok('success' in result, JSON.stringify(result));
  const { answers, on, system } = JSON.parse(readFileSync(join(DATA, 'told.json'), 'utf8'));
  assert.deepEqual(
    { answers, on, system },
    {
      answers: ['No', 'Yes'],
      on: MODELS.find((m) => m.id === kev)?.on,
      system: [{ role: 'system', content: 'Is it so?' }],
    },
  );
  sets.createDataset('tasks', 'harbor', 'Tasks');
  assert.throws(() => scores.prepareScores({ dataset: 'tasks', models: [kev] }), /only pick an answer/);
});
void test('the open models work on Harbor tasks too', async () => {
  sets.createDataset('jobs', 'harbor', 'Jobs');
  sets
    .draftOf(
      'jobs',
      new Map<string, Buffer>([
        ...['one', 'two'].flatMap((name) =>
          sets.TASK_FILES.map((path) => [`tasks/${name}/${path}`, Buffer.from('x')] as const),
        ),
        ['sources.json', Buffer.from('{}')],
      ]),
    )
    .save(new Map(), sets.toMount('jobs').version, 'Tasks');
  for (const name of ['one', 'two']) {
    sets.saveCheck('jobs', name, { passed: true, report: '', at: '2027-01-01T00:00:00.000Z' });
  }
  const plan = scores.prepareScores({ dataset: 'jobs', models: ['granite', 'gemma-4-e2b'].map(idOf) });
  assert.match(
    plan.question,
    /^Measure Granite 4\.1 3B, Gemma 4 E2B on 2 tasks of jobs\? It costs nothing\. On this Mac a model works on one task after the other/,
  );
  const results = await scores.score(plan, never);
  assert.deepEqual(
    results.map((r) => ('success' in r ? [r.success, r.cost, r.seconds, r.cases] : r)),
    [
      [1, 0, 30, 2],
      [1, 0, 30, 2],
    ],
  );
  assert.equal(scores.scoreboard('jobs').versions[0].bases.length, 2);
});
void test('a base model is not measured while this Mac trains', () => {
  mkdirSync(join(DATA, 'runs/now'), { recursive: true });
  writeFileSync(
    join(DATA, 'runs/now/run.json'),
    JSON.stringify({
      id: 'now',
      where: 'mac',
      dataset: 'cases',
      base_model: idOf('granite'),
      examples: 1,
      settings: { max_steps: 1, learning_rate: 1, batch_size: 1, seq_len: 1 },
      created: '2027-01-01T00:00:00.000Z',
      status: 'running',
      provider_run: String(process.pid),
      finished: null,
      error: null,
    }),
  );
  // The stand-in for a training is this process, which has to name the folder of the run.
  process.title = join(DATA, 'runs/now');
  assert.throws(() => scores.prepareScores({ ...order, models: [idOf('granite')] }), /is training on this Mac now/);
});
