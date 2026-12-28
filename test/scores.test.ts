import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { ClassifierApi, ClassifierContext, ClassifierModel } from '@earendil-works/pi-ai';
import { fauxAssistantMessage, fauxProvider, fauxText } from '@earendil-works/pi-ai/providers/faux';

const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
process.env.DATA_DIR = DATA;
after(() => rmSync(DATA, { recursive: true }));
const { LEAD } = await import('../server/team.ts'), { models } = await import('../server/models.ts');
const sets = await import('../server/datasets.ts'), scores = await import('../server/scores.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.models = ['faux/faux-1'];

/** Commits the rows or files as an agent does. */
const commit = (name: string, files: Record<string, string>, what: string) => sets.draftOf(name, new Map(Object.entries(files).map(([path, text]) => [path, Buffer.from(text)]))).save(new Map(), sets.toMount(name).version, what);
const without = (name: string, id: string) => ({ 'rows.jsonl': sets.readRows(name).filter((r) => r.id !== id).map((r) => JSON.stringify(r)).join('\n') });
void test('every change to a table is a version that says what changed', async () => {
  sets.createDataset('kept', 'table', 'Kept');
  await sets.addRows('kept', [{ data: { q: 'one', a: 'x' }, sources: [] }, { data: { q: 'two', a: 'y' }, sources: [] }]);
  const changed = { 'rows.jsonl': '{"id":"r1","q":"one","a":"z","sources":[]}\n{"id":"r2","q":"two","a":"y","sources":[]}' };
  commit('kept', changed, 'Changed 1 row');
  commit('kept', changed, 'Changed 1 row');
  commit('kept', without('kept', 'r2'), 'Removed 1 row');
  const versions = sets.datasetVersions('kept'), changes = versions.map((v) => sets.datasetChanges('kept', v.id));
  assert.deepEqual(versions.map((v) => [v.number, v.what]), [[4, 'Removed 1 row'], [3, 'Changed 1 row'], [2, 'Added 2 rows'], [1, 'Created']]);
  assert.ok(changes[0].kind === 'table' && changes[1].kind === 'table' && changes[2].kind === 'table');
  assert.deepEqual(changes[0].removed.first.map((r) => r.id), ['r2']);
  assert.deepEqual(changes[1].changed.first, [{ id: 'r1', columns: [{ column: 'a', before: 'x', after: 'z' }] }]);
  assert.equal(changes[2].added.total, 2);
  assert.throws(() => sets.datasetChanges('kept', '--output=x'), /no such version/);
});
void test('a change to a task shows its files', () => {
  sets.createDataset('jobs', 'harbor', 'Jobs');
  for (const text of ['old\n', 'new\n']) { commit('jobs', { 'tasks/one/README.md': text, 'sources.json': '{}' }, 'Wrote one'); }
  const changes = sets.datasetChanges('jobs', sets.datasetVersions('jobs')[0].id);
  assert.ok(changes.kind === 'harbor');
  assert.deepEqual(changes.files, [{ path: 'tasks/one/README.md', patch: '@@ -1 +1 @@\n-old\n+new' }]);
});
const rows = (answer: (n: number) => string | Array<string>) => Array.from({ length: 30 }, (_, n) => ({ id: `r${n}`, sources: [], q: `question ${n}`, answer: answer(n) }));
void test('only datasets with one right answer can be scored', () => {
  assert.deepEqual(sets.answerColumns(rows((n) => (n % 2 ? 'yes' : 'no'))), ['answer']);
  assert.deepEqual(sets.answerColumns(rows((n) => `A long reply, number ${n}`)), []);
  assert.deepEqual(sets.answerColumns(rows((n) => [n % 2 ? 'yes' : 'no'])), []);
});
void test('a score counts only the test rows, belongs to a version, and is not a change', async () => {
  sets.createDataset('asked', 'table', 'Asked');
  await sets.addRows('asked', Array.from({ length: 8 }, (_, n) => ({ data: { q: `q${n}`, a: n % 2 ? 'Yes' : 'No', split: n < 4 ? 'test' : 'train' }, sources: [] })));
  const order = { dataset: 'asked', models: ['faux/faux-1'], prompt_column: 'q', answer_column: 'a' }, plan = scores.prepareScores(order);
  assert.match(plan.question, /on 4 test rows of asked\? It costs at most about \$/);
  assert.throws(() => scores.prepareScores({ ...order, answer_column: 'q' }), /has to be one of: a/);
  assert.throws(() => scores.prepareScores({ ...order, models: ['faux/other'] }), /cannot be measured/);
  assert.ok(!existsSync(sets.scoresFile('asked')));
  faux.setResponses(Array.from({ length: 4 }, () => fauxAssistantMessage([fauxText('"yes."')])));
  await scores.score(plan);
  const before = sets.datasetVersions('asked').length;
  commit('asked', without('asked', 'r8'), 'Removed 1 row');
  const { newest, versions } = scores.scoreboard('asked');
  assert.equal(newest, before + 1);
  assert.deepEqual(versions.map((v) => [v.number, v.places[0].cases, v.places[0].success]), [[before, 4, 0.5]]);
});
void test('a model that breaks leaves no score', async () => {
  const plan = scores.prepareScores({ dataset: 'asked', models: ['faux/faux-1'], prompt_column: 'q', answer_column: 'a' });
  faux.setResponses([]);
  const [result] = await scores.score(plan);
  assert.ok('failed' in result);
  assert.equal(scores.scoreboard('asked').versions.length, 1);
});
void test('a decision model picks one of the answers, and is told what they mean', async () => {
  const usage = { input: 10, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 10, cost: { input: 0.001, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.001 } }, asked: Array<ClassifierContext> = [];
  const picker: ClassifierModel<ClassifierApi> = { type: 'classifier', id: 'picker', name: 'Picker', api: 'pi-decision', provider: 'faux', baseUrl: '', input: ['text'], cost: { input: 1, output: 0, cacheRead: 0, cacheWrite: 0 }, contextWindow: 1000 };
  models.setProvider({ ...faux.provider, getAllModels: () => [...faux.provider.getModels(), picker], classify: async (_, context) => { asked.push(context); return { api: 'pi-decision', provider: 'faux', model: 'picker', answers: { answer: { type: 'choice', choice: 'Yes', probabilities: { Yes: 0.9, No: 0.1 }, confidence: 0.9 } }, usage, stopReason: 'stop', timestamp: 0 }; } });
  assert.equal(scores.candidates().find((c) => c.id === 'faux/picker')?.type, 'decision');
  const [result] = await scores.score(scores.prepareScores({ dataset: 'asked', models: ['faux/picker'], instructions: 'Is it odd?', prompt_column: 'q', answer_column: 'a' }));
  assert.ok('success' in result, JSON.stringify(result));
  assert.deepEqual([result.name, result.success, result.cost], ['Picker', 0.5, 0.001]);
  assert.deepEqual(asked[0].questions, { answer: { type: 'choice', instructions: 'Is it odd?', criteria: { No: 'No', Yes: 'Yes' } } });
  sets.createDataset('work', 'harbor', 'Work');
  assert.throws(() => scores.prepareScores({ dataset: 'work', models: ['faux/picker'] }), /cannot work on Harbor tasks/);
  models.setProvider(faux.provider);
});
void test('a deleted dataset is gone, and a score that comes later does not bring it back', async () => {
  const plan = scores.prepareScores({ dataset: 'asked', models: ['faux/faux-1'], prompt_column: 'q', answer_column: 'a' });
  faux.setResponses(Array.from({ length: 4 }, () => fauxAssistantMessage([fauxText('Yes')])));
  sets.deleteDataset('asked');
  const [result] = await scores.score(plan);
  assert.ok('failed' in result);
  assert.match(result.failed, /no dataset "asked"/);
  assert.ok(!existsSync(join(DATA, 'datasets/asked')));
  assert.throws(() => sets.deleteDataset('asked'), /no dataset/); assert.throws(() => sets.deleteDataset('../x'), /not a valid name/);
  sets.createDataset('asked', 'table', 'Again');
});
