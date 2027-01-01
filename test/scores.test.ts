import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { ClassifierApi, ClassifierContext, ClassifierModel, Context } from '@earendil-works/pi-ai';
import { fauxAssistantMessage, fauxProvider, fauxText } from '@earendil-works/pi-ai/providers/faux';
import type { RunCode } from '../server/graders.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
after(() => rmSync(DATA, { recursive: true }));
const { LEAD } = await import('../server/team.ts'),
  { models } = await import('../server/models.ts');
const sets = await import('../server/datasets.ts'),
  scores = await import('../server/scores.ts'),
  graders = await import('../server/graders.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.models = ['faux/faux-1'];

/** Commits the rows or files as an agent does. */
const commit = (name: string, files: Record<string, string>, what: string) =>
  sets
    .draftOf(name, new Map(Object.entries(files).map(([path, text]) => [path, Buffer.from(text)])))
    .save(new Map(), sets.toMount(name).version, what);
const without = (name: string, id: string) => ({
  'rows.jsonl': sets
    .readRows(name)
    .filter((r) => r.id !== id)
    .map((r) => JSON.stringify(r))
    .join('\n'),
});
void test('every change to a table is a version that says what changed', async () => {
  sets.createDataset('kept', 'table', 'Kept');
  await sets.addRows('kept', [
    { data: { q: 'one', a: 'x' }, sources: [] },
    { data: { q: 'two', a: 'y' }, sources: [] },
  ]);
  const changed = {
    'rows.jsonl': '{"id":"r1","q":"one","a":"z","sources":[]}\n{"id":"r2","q":"two","a":"y","sources":[]}',
  };
  commit('kept', changed, 'Changed 1 row');
  commit('kept', changed, 'Changed 1 row');
  commit('kept', without('kept', 'r2'), 'Removed 1 row');
  const versions = sets.datasetVersions('kept'),
    changes = versions.map((v) => sets.datasetChanges('kept', v.id));
  assert.deepEqual(
    versions.map((v) => [v.number, v.what]),
    [
      [4, 'Removed 1 row'],
      [3, 'Changed 1 row'],
      [2, 'Added 2 rows'],
      [1, 'Created'],
    ],
  );
  assert.ok(changes[0].kind === 'table' && changes[1].kind === 'table' && changes[2].kind === 'table');
  assert.deepEqual(
    changes[0].removed.first.map((r) => r.id),
    ['r2'],
  );
  assert.deepEqual(changes[1].changed.first, [{ id: 'r1', columns: [{ column: 'a', before: 'x', after: 'z' }] }]);
  assert.equal(changes[2].added.total, 2);
  assert.throws(() => sets.datasetChanges('kept', '--output=x'), /no such version/);
});
void test('a change to a task shows its files', () => {
  sets.createDataset('jobs', 'harbor', 'Jobs');
  for (const text of ['old\n', 'new\n']) {
    commit('jobs', { 'tasks/one/README.md': text, 'sources.json': '{}' }, 'Wrote one');
  }
  const changes = sets.datasetChanges('jobs', sets.datasetVersions('jobs')[0].id);
  assert.ok(changes.kind === 'harbor');
  assert.deepEqual(changes.files, [{ path: 'tasks/one/README.md', patch: '@@ -1 +1 @@\n-old\n+new' }]);
});
const rows = (answer: (n: number) => string | Array<string>) =>
  Array.from({ length: 30 }, (_, n) => ({ id: `r${n}`, sources: [], q: `question ${n}`, answer: answer(n) }));
void test('only datasets with one right answer can be scored', () => {
  assert.deepEqual(sets.answerColumns(rows((n) => (n % 2 ? 'yes' : 'no'))), ['answer']);
  assert.deepEqual(sets.answerColumns(rows((n) => `A long reply, number ${n}`)), []);
  assert.deepEqual(sets.answerColumns(rows((n) => [n % 2 ? 'yes' : 'no'])), []);
});
void test('a score counts only the test rows, belongs to a version, and is not a change', async () => {
  sets.createDataset('asked', 'table', 'Asked');
  await sets.addRows(
    'asked',
    Array.from({ length: 8 }, (_, n) => ({
      data: { q: `q${n}`, a: n % 2 ? 'Yes' : 'No', split: n < 4 ? 'test' : 'train' },
      sources: [],
    })),
  );
  const order = { dataset: 'asked', models: ['faux/faux-1'], prompt_column: 'q', answer_column: 'a' },
    plan = scores.prepareScores(order);
  assert.match(plan.question, /on 4 test rows of asked\? It costs at most about \$/);
  assert.throws(() => scores.prepareScores({ ...order, answer_column: 'q' }), /has to be one of: a/);
  assert.throws(() => scores.prepareScores({ ...order, models: ['faux/other'] }), /cannot be measured/);
  assert.ok(!existsSync(sets.scoresFile('asked')));
  faux.setResponses(Array.from({ length: 4 }, () => fauxAssistantMessage([fauxText('"yes."')])));
  await scores.score(plan, runCode);
  const before = sets.datasetVersions('asked').length;
  commit('asked', without('asked', 'r8'), 'Removed 1 row');
  const { newest, versions } = scores.scoreboard('asked');
  assert.equal(newest, before + 1);
  assert.deepEqual(
    versions.map((v) => [v.number, v.places[0].cases, v.places[0].success]),
    [[before, 4, 0.5]],
  );
});
void test('a model that breaks leaves no score', async () => {
  const plan = scores.prepareScores({
    dataset: 'asked',
    models: ['faux/faux-1'],
    prompt_column: 'q',
    answer_column: 'a',
  });
  faux.setResponses([]);
  const [result] = await scores.score(plan, runCode);
  assert.ok('failed' in result);
  assert.equal(scores.scoreboard('asked').versions.length, 1);
});
void test('a decision model picks one of the answers, and is told what they mean', async () => {
  const usage = {
      input: 10,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 10,
      cost: { input: 0.001, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.001 },
    },
    asked: Array<ClassifierContext> = [];
  const picker: ClassifierModel<ClassifierApi> = {
    type: 'classifier',
    id: 'picker',
    name: 'Picker',
    api: 'pi-decision',
    provider: 'faux',
    baseUrl: '',
    input: ['text'],
    cost: { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 1000,
  };
  models.setProvider({
    ...faux.provider,
    getAllModels: () => [...faux.provider.getModels(), picker],
    classify: async (_, context) => {
      asked.push(context);
      return {
        api: 'pi-decision',
        provider: 'faux',
        model: 'picker',
        answers: { answer: { type: 'choice', choice: 'Yes', probabilities: { Yes: 0.9, No: 0.1 }, confidence: 0.9 } },
        usage,
        stopReason: 'stop',
        timestamp: 0,
      };
    },
  });
  assert.equal(scores.candidates().find((c) => c.id === 'faux/picker')?.type, 'decision');
  const [result] = await scores.score(
    scores.prepareScores({
      dataset: 'asked',
      models: ['faux/picker'],
      instructions: 'Is it odd?',
      prompt_column: 'q',
      answer_column: 'a',
    }),
    runCode,
  );
  assert.ok('success' in result, JSON.stringify(result));
  assert.deepEqual([result.name, result.success, result.cost], ['Picker', 0.5, 0.001]);
  assert.deepEqual(asked[0].questions, {
    answer: { type: 'choice', instructions: 'Is it odd?', criteria: { No: 'No', Yes: 'Yes' } },
  });
  sets.createDataset('work', 'harbor', 'Work');
  assert.throws(
    () => scores.prepareScores({ dataset: 'work', models: ['faux/picker'] }),
    /cannot work on Harbor tasks/,
  );
  models.setProvider(faux.provider);
});
/** In the app this runs at Daytona. */
const runCode: RunCode = async (script, texts) => {
  const at = join(DATA, 'code');
  writeFileSync(`${at}.py`, script);
  writeFileSync(`${at}.json`, JSON.stringify(texts));
  execFileSync('python3', ['-', `${at}.py`, `${at}.json`, `${at}.out`], {
    input: graders.RUNNER,
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  return readFileSync(`${at}.out`, 'utf8');
};
const decision = (id: string): ClassifierModel<ClassifierApi> => ({
  type: 'classifier',
  id,
  name: id,
  api: 'pi-decision',
  provider: 'faux',
  baseUrl: '',
  input: ['text'],
  cost: { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 },
  contextWindow: 1000,
});
const fair = {
  name: 'fair',
  description: 'Is it like them?',
  model: 'faux/jev',
  prompt: 'They wrote: Hey!\n\nThe task: {prompt}\n\nThe answer: {generated}',
  questions: {
    style: { type: 'noul', instructions: 'Did the same person write the answer?' },
    length: {
      type: 'score',
      instructions: 'How well does the length of the answer fit?',
      criteria: ['Far too long', 'A little long', 'Right'],
    },
    language: {
      type: 'choice',
      instructions: 'Which language is the answer in?',
      criteria: { en: 'English', he: 'Hebrew' },
      right: 'en',
    },
  },
};
void test('a grader says how good a free text is, and is made, changed and removed', async () => {
  const usage = {
      input: 10,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 10,
      cost: { input: 9, output: 0, cacheRead: 0, cacheWrite: 0, total: 9 },
    },
    asked: Array<ClassifierContext> = [];
  models.setProvider({
    ...faux.provider,
    getAllModels: () => [...faux.provider.getModels(), decision('jev'), decision('clef')],
    classify: async (_, context) => {
      asked.push(context);
      const short = String(context.state['text']).endsWith('Short. {prompt} $&');
      return {
        api: 'pi-decision',
        provider: 'faux',
        model: 'jev',
        answers: {
          style: { type: 'bool', probability: 0.9 },
          length: { type: 'score', score: short ? 2 : 1, confidence: 1 },
          language: { type: 'choice', choice: short ? 'en' : 'he', probabilities: {}, confidence: 1 },
        },
        usage,
        stopReason: 'stop',
        timestamp: 0,
      };
    },
  });
  const { style, length, language } = fair.questions,
    bad = (edit: object) => () => graders.saveGrader('fair', { ...fair, ...edit });
  assert.throws(bad({ name: 'other' }), /keeps its name/);
  assert.throws(bad({ model: 'faux/none' }), /cannot grade/);
  assert.throws(bad({ prompt: 'Is it good?' }), /\{generated\}/);
  assert.throws(bad({ questions: {} }), /1 to 10 questions/);
  assert.throws(bad({ questions: { style: { ...style, instructions: ' ' } } }), /"style" asks nothing/);
  assert.throws(bad({ questions: { length: { ...length, criteria: ['Right'] } } }), /2 to 10 levels/);
  assert.throws(bad({ questions: { language: { ...language, right: 'nl' } } }), /`right` has to be one of them/);
  assert.deepEqual(graders.listGraders(), []);
  graders.saveGrader('fair', fair);
  sets.createDataset('mails', 'table', 'Mails');
  await sets.addRows(
    'mails',
    [1, 2].map((n) => ({
      data: {
        q: `Mail ${n}`,
        a: `A long and friendly answer to the mail with the number ${n}, as it was sent back then`,
      },
      sources: [],
    })),
  );
  const order = {
    dataset: 'mails',
    models: ['faux/faux-1'],
    instructions: 'Write as they do.',
    given: '2 of your emails',
    prompt_column: 'q',
    graders: ['fair'],
  };
  assert.throws(() => scores.prepareScores({ ...order, graders: [] }), /Free text needs a grader/);
  assert.throws(() => scores.prepareScores({ ...order, graders: ['none'] }), /no grader "none"/);
  assert.throws(() => scores.prepareScores({ ...order, models: ['faux/jev'] }), /write no text/);
  const plan = scores.prepareScores(order);
  assert.match(plan.question, /on 2 rows of mails\? Graded by fair \(jev\)\..*what the models write.* to faux\./);
  const write = () => {
    faux.setResponses(
      ['Short. {prompt} $&', 'Quite a long one.'].map((said) => fauxAssistantMessage([fauxText(said)])),
    );
  };
  write();
  const [result] = await scores.score(plan, runCode);
  assert.ok('success' in result, JSON.stringify(result));
  assert.deepEqual(
    [result.success, result.answers, result.examples?.length],
    [(0.9 + 0.75 + 0.5) / 3, { fair: { style: 0.9, length: 0.75, language: 0.5 } }, 2],
  );
  assert.ok(!('instructions' in result), 'who asked knows the prompt already');
  assert.deepEqual(
    scores.scoreboard('mails').versions[0].places.map((p) => [p.instructions, p.given]),
    [['Write as they do.', '2 of your emails']],
  );
  const mounted = sets.toMount('mails').files;
  assert.match(
    mounted.get('scores.json')?.toString() ?? '',
    /"said": ?"Quite a long one\."/,
    'agents can read what was written',
  );
  assert.match(
    sets
      .draftOf('mails', new Map([...mounted, ['scores.json', Buffer.from('[]')]]))
      .save(new Map(), sets.toMount('mails').version, 'Nothing'),
    /nothing was saved/,
  );
  assert.equal(scores.scoreboard('mails').versions[0].places.length, 1, 'and cannot change it');
  assert.ok(result.cost < 9, 'what the grader costs is not the cost of the model');
  assert.ok(
    asked.some((a) => a.state['text'] === 'They wrote: Hey!\n\nThe task: Mail 1\n\nThe answer: Short. {prompt} $&'),
    'what is filled in stays as it is',
  );
  assert.deepEqual(asked[0].questions['style'], {
    type: 'bool',
    instructions: style.instructions,
    criteria: { true: 'Yes', false: 'No' },
  });
  assert.ok(!('right' in asked[0].questions['language']), 'it is not told what is right');
  assert.ok(!JSON.stringify(asked).includes('faux-1'), 'it is not told who wrote');
  // Grades of a changed grader cannot be compared with the old ones. Another description changes no grade.
  graders.saveGrader('fair', { ...fair, description: 'Other words' });
  write();
  await scores.score(scores.prepareScores(order), runCode);
  assert.deepEqual(
    scores.scoreboard('mails').versions.map((v) => [v.places.length, v.graders.map((g) => [g.name, g.model])]),
    [[1, [['fair', 'jev']]]],
  );
  const { style: _, ...fewer } = fair.questions;
  graders.saveGrader('fair', { ...fair, questions: fewer });
  write();
  await scores.score(scores.prepareScores(order), runCode);
  assert.deepEqual(
    scores.scoreboard('mails').versions.map((v) => [v.places.length, Object.keys(v.places[0].answers?.['fair'] ?? {})]),
    [[1, ['length', 'language']]],
  );
  graders.removeGrader('fair');
  assert.equal(scores.scoreboard('mails').versions.length, 1, 'the scores stay');
  models.setProvider(faux.provider);
});
const says = (style: string, length: number | string, language: string) =>
  `Here: ${JSON.stringify({ style: { why: 'It says hey', answer: style }, length: { why: '', answer: length }, language: { why: '', answer: language } })}`;
void test('code and an LLM grade too, together, and a broken script costs nothing', async () => {
  const script =
      'def grade(prompt, generated, row):\n    return {"short": len(generated) < 10, "row": row["q"] == prompt}\n',
    order = { dataset: 'mails', models: ['faux/faux-1'], prompt_column: 'q', graders: ['code', 'claude'] };
  assert.throws(
    () => graders.saveGrader('code', { name: 'code', description: '', script: 'print(1)' }),
    /function grade/,
  );
  graders.saveGrader('code', { name: 'code', description: '', script });
  graders.saveGrader('claude', { ...fair, name: 'claude', model: 'faux/faux-1' });
  const plan = scores.prepareScores(order);
  assert.match(plan.question, /Graded by code \(code\), claude \(.*\)\..* to faux, Daytona\./);
  // Two texts, then the grades. The first grade comes in a wrong form, so it is asked again.
  let asks = 0;
  faux.setResponses(
    Array.from({ length: 5 }, () => (context: Context) => {
      const { content = '' } = context.messages.at(-1) ?? {},
        asked = typeof content === 'string' ? content : JSON.stringify(content);
      if (!asked.includes('<material>')) {
        return fauxAssistantMessage([fauxText(asked.includes('Mail 1') ? 'Short.' : 'Quite a long one.')]);
      }
      return fauxAssistantMessage([
        fauxText(
          asks++ === 0
            ? says('maybe', 2, 'en')
            : asked.includes('answer: Short.')
              ? says('yes', 2, 'en')
              : says('no', '1', 'he'),
        ),
      ]);
    }),
  );
  const [result] = await scores.score(plan, runCode);
  assert.ok('success' in result, JSON.stringify(result));
  assert.deepEqual(result.answers, {
    code: { short: 0.5, row: 1 },
    claude: { style: 0.5, length: 0.75, language: 0.5 },
  });
  assert.ok(Math.abs(result.success - (0.75 + 1.75) / 4) < 1e-9, String(result.success));
  assert.equal(result.examples?.[0].why?.['claude']['style'], 'It says hey');
  // Another weight changes the success of what was measured, and nothing is asked again.
  const { questions } = fair,
    heavier = (weight: number) => ({
      ...fair,
      name: 'claude',
      model: 'faux/faux-1',
      questions: { ...questions, style: { ...questions.style, weight } },
    }),
    successNow = () => scores.scoreboard('mails').versions[0].places[0].success;
  assert.throws(() => graders.saveGrader('claude', heavier(0)), /weight above 0/);
  graders.saveGrader('claude', heavier(5));
  graders.saveGrader('code', { name: 'code', description: '', script, weight: 2 });
  assert.ok(Math.abs(successNow() - (2 * 0.75 + 5 * 0.5 + 0.75 + 0.5) / 9) < 1e-9, String(successNow()));
  assert.deepEqual(
    scores.scoreboard('mails').versions[0].graders.map((g) => g.weight ?? g.weights),
    [2, { style: 5, length: 1, language: 1 }],
  );
  assert.deepEqual([scores.gradedBy('mails'), scores.gradedBy('work')], [['code', 'claude'], null]);
  assert.match(scores.prepareScores({ ...order, graders: ['code'] }).question, /to faux, Daytona/);
  for (const [broken, says_] of [
    ['raise ValueError("no")', /row r1/],
    ['return 7', /from 0 to 1/],
    ['return {}', /from 0 to 1/],
  ] as const) {
    graders.saveGrader('code', {
      name: 'code',
      description: '',
      script: `def grade(prompt, generated, row):\n    ${broken}\n`,
    });
    faux.setResponses([]);
    await assert.rejects(scores.score(scores.prepareScores(order), runCode), says_);
  }
});
void test('a grader is tried on texts whose quality is known', async () => {
  graders.saveGrader('code', {
    name: 'code',
    description: '',
    script: 'def grade(prompt, generated, row):\n    return row["a"] == generated\n',
  });
  const order = {
    graders: ['code'],
    dataset: 'mails',
    prompt_column: 'q',
    text_column: 'a',
    texts: [{ row: 'r1' }, { row: 'r1', text_of: 'r2' }, { row: 'r2', text: 'Mine' }],
  };
  const trial = scores.prepareTrial(order);
  assert.equal(trial.question, null, 'code costs nothing');
  assert.deepEqual(
    trial.texts.map((t) => [t.prompt, /number (\d)/.exec(t.generated)?.[1] ?? t.generated]),
    [
      ['Mail 1', '1'],
      ['Mail 1', '2'],
      ['Mail 2', 'Mine'],
    ],
  );
  assert.deepEqual(
    (await scores.tryGraders(trial, runCode)).map((by) => by['code'][0].answers),
    [{ points: 1 }, { points: 0 }, { points: 0 }],
  );
  assert.match(
    scores.prepareTrial({ ...order, graders: ['code', 'claude'], times: 2 }).question ?? '',
    /^Try claude \(.*\) on 3 texts of mails, 2 times\? It costs at most .* to faux\./,
  );
  let asks = 0;
  faux.setResponses(
    Array.from(
      { length: 6 },
      () => () =>
        fauxAssistantMessage([
          fauxText(
            JSON.stringify({
              style: { why: '', answer: asks++ < 3 ? 'yes' : 'no' },
              length: { why: '', answer: 2 },
              language: { why: '', answer: 'en' },
            }),
          ),
        ]),
    ),
  );
  const twice = await scores.tryGraders(
    scores.prepareTrial({ ...order, graders: ['code', 'claude'], times: 2 }),
    runCode,
  );
  assert.deepEqual(
    twice.map((by) => [by['code'].length, by['claude'].map((g) => g.answers['style'])]),
    [
      [1, [1, 0]],
      [1, [1, 0]],
      [1, [1, 0]],
    ],
  );
  assert.throws(() => scores.prepareTrial({ ...order, times: 9 }), /1 to 5/);
  assert.throws(() => scores.prepareTrial({ ...order, texts: [{ row: 'r9' }] }), /no row "r9"/);
  assert.throws(() => scores.prepareTrial({ ...order, text_column: undefined }), /no text/);
  assert.equal(
    scores.prepareTrial({ ...order, texts: [{ row: 'r1', text: '' }] }).texts[0].generated,
    '',
    'a model can write nothing',
  );
  assert.throws(() => scores.prepareTrial({ ...order, texts: [] }), /1 to 60/);
});
void test('a deleted dataset is gone, and a score that comes later does not bring it back', async () => {
  const plan = scores.prepareScores({
    dataset: 'asked',
    models: ['faux/faux-1'],
    prompt_column: 'q',
    answer_column: 'a',
  });
  faux.setResponses(Array.from({ length: 4 }, () => fauxAssistantMessage([fauxText('Yes')])));
  sets.deleteDataset('asked');
  const [result] = await scores.score(plan, runCode);
  assert.ok('failed' in result);
  assert.match(result.failed, /no dataset "asked"/);
  assert.ok(!existsSync(join(DATA, 'datasets/asked')));
  assert.throws(() => sets.deleteDataset('asked'), /no dataset/);
  assert.throws(() => sets.deleteDataset('../x'), /not a valid name/);
  sets.createDataset('asked', 'table', 'Again');
});
