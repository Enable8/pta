import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
process.env.DATA_DIR = DATA;
delete process.env.PRIME_API_KEY; delete process.env.NANGO_API_KEY;
after(() => rmSync(DATA, { recursive: true }));
const sets = await import('../server/datasets.ts'), { connect, connectors, listConnectors } = await import('../server/connectors.ts'), { SYSTEMS } = await import('../server/nango.ts');
const training = await import('../server/training.ts');
const { setup } = await import('../server/tools.ts'), { roles } = await import('../server/team.ts');

void test('every connector reads a system and has a logo', () => {
  assert.deepEqual(connectors.map((c) => c.id).toSorted(), Object.keys(SYSTEMS).toSorted());
  for (const { id } of connectors) {
    assert.match(readFileSync(join(import.meta.dirname, '../connectors/logos', `${id}.svg`), 'utf8'), /<svg/);
  }
});
void test('every agent names tools that exist', () => { for (const role of roles) { assert.equal(setup(role).tools.length, role.tools.length); } });

void test('without a key for Nango nothing is connected, and kept records can still be named', async () => {
  assert.ok((await listConnectors()).every((c) => !c.added)); await assert.rejects(connect('slack'), /NANGO_API_KEY/);
  mkdirSync(join(DATA, 'records'), { recursive: true }); writeFileSync(join(DATA, 'records/gmail.jsonl'), '{"id":"m-0001","type":"thread"}\n');
  sets.createDataset('cases', 'table', 'Cases');
  await assert.rejects(sets.addRows('cases', [{ data: { a: 1 }, sources: ['gmail:none'] }]), /has not added gmail/);
  assert.equal((await sets.addRows('cases', [{ data: { a: 1 }, sources: ['gmail:m-0001'] }])).length, 1);
});
void test('the split keeps groups together and is the same each time', async () => {
  sets.createDataset('groups', 'table', 'Groups');
  await sets.addRows('groups', Array.from({ length: 100 }, (_, i) => ({ data: { who: `p${i % 25}`, n: i }, sources: [] })));
  const { train, test: held } = sets.split('groups', 0.2, 'who');
  assert.equal(train + held, 100);
  assert.ok(held >= 16 && held <= 20, String(held));
  const rows = sets.readRows('groups'), sides = Map.groupBy(rows, (r) => r['who']);
  for (const members of sides.values()) { assert.equal(new Set(members.map((r) => r['split'])).size, 1); }
  sets.split('groups', 0.2, 'who');
  assert.deepEqual(sets.readRows('groups'), rows);
});
void test('training leaves the test rows out and does not start without a key', async () => {
  const run = training.prepare({ where: 'prime', name: 'first', dataset: 'groups', base_model: 'Qwen/Qwen3-4B', prompt_column: 'who', answer_column: 'n', settings: { max_steps: 10, learning_rate: 2e-5, batch_size: 8, seq_len: 512 } });
  assert.equal(run.examples, sets.readRows('groups').filter((r) => r['split'] === 'train').length);
  assert.deepEqual(training.trainedModels(), []);
  assert.equal(training.connected('prime'), false);
  assert.throws(() => training.prepare({ where: 'prime', name: 'first', dataset: 'groups', base_model: 'a/b', prompt_column: 'who', answer_column: 'n', settings: run.settings }), /exists already/);
});
void test('files of a task stay in its folder', async () => {
  sets.createDataset('tasks', 'harbor', 'Tasks');
  const write = (path: string) => () => sets.writeTask('tasks', 'one', [{ path, content: 'x' }], []);
  await assert.rejects(write('../../../out'), /outside/); await assert.rejects(write('/etc/x'), /outside/); await assert.rejects(write('environment/docker-compose.yaml'), /Compose/);
  assert.throws(() => sets.getDataset('../x'), /not a valid name/);
  await sets.writeTask('tasks', 'one', [{ path: 'README.md', content: '# A title\n\nText' }], ['gmail:m-0001']);
  assert.equal(sets.listTasks('tasks')[0].title, 'A title');
  assert.match(sets.readTaskFile('tasks', 'one', 'README.md'), /A title/); assert.throws(() => sets.readTaskFile('tasks', 'one', '../../dataset.json'), /outside/);
  assert.ok(sets.missingFiles('tasks', 'one').includes('instruction.md'));
});
