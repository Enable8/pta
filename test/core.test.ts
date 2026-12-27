import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
process.env.DATA_DIR = DATA;
delete process.env.PRIME_API_KEY;
after(() => rmSync(DATA, { recursive: true }));
const sets = await import('../server/datasets.ts'), { connectors, find, listConnectors, records, search, setAdded } = await import('../server/connectors.ts');
const training = await import('../server/training.ts');
const { setup } = await import('../server/tools.ts'), { roles } = await import('../server/team.ts');

void test('every connector has records and a logo', () => {
  for (const { id } of connectors) {
    assert.ok(records(id).length > 0, id);
    assert.equal(new Set(records(id).map((r) => r.id)).size, records(id).length, `${id} has an id twice`);
    assert.match(readFileSync(join(import.meta.dirname, '../connectors/logos', `${id}.svg`), 'utf8'), /<svg/);
  }
});
void test('every agent names tools that exist', () => { for (const role of roles) { assert.equal(setup(role).tools.length, role.tools.length); } });

void test('import copies records exactly, skips empty fields and never takes a record twice', () => {
  sets.createDataset('cases', 'table', 'Cases');
  const query = { where: { status: 'Closed' } }, columns = { prompt: '{text}', answer: '{reason}' };
  const { added } = sets.importRecords('cases', 'salesforce', query, columns, 40);
  assert.equal(added.length, 40);
  for (const row of added) { const record = find(row.sources[0])!; assert.equal(row['prompt'], record['text']); assert.equal(row['answer'], record['reason']); }
  sets.importRecords('cases', 'salesforce', query, columns, 1000);
  const rows = sets.readRows('cases');
  assert.equal(new Set(rows.flatMap((r) => r.sources)).size, rows.length);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.equal(rows.length, search('salesforce', query).filter((r) => r['text'] && r['reason']).length);
});
void test('rows need sources that exist', () => { assert.throws(() => sets.addRows('cases', [{ data: { a: 1 }, sources: ['gmail:none'] }]), /do not exist/); });
void test('the split keeps groups together and is the same each time', () => {
  sets.createDataset('groups', 'table', 'Groups');
  sets.addRows('groups', Array.from({ length: 100 }, (_, i) => ({ data: { who: `p${i % 25}`, n: i }, sources: [] })));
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
void test('files of a task stay in its folder', () => {
  sets.createDataset('tasks', 'harbor', 'Tasks');
  const write = (path: string) => () => sets.writeTask('tasks', 'one', [{ path, content: 'x' }], []);
  assert.throws(write('../../../out'), /outside/); assert.throws(write('/etc/x'), /outside/); assert.throws(write('environment/docker-compose.yaml'), /Compose/);
  assert.throws(() => sets.getDataset('../x'), /not a valid name/);
  sets.writeTask('tasks', 'one', [{ path: 'README.md', content: '# A title\n\nText' }], ['gmail:m-0001']);
  assert.equal(sets.listTasks('tasks')[0].title, 'A title');
  assert.match(sets.readTaskFile('tasks', 'one', 'README.md'), /A title/); assert.throws(() => sets.readTaskFile('tasks', 'one', '../../dataset.json'), /outside/);
  assert.ok(sets.missingFiles('tasks', 'one').includes('instruction.md'));
});

void test('a removed connector is closed to the agents until it is added again', () => {
  setAdded('slack', false);
  assert.deepEqual(listConnectors().filter((c) => !c.added).map((c) => c.id), ['slack']);
  assert.throws(() => search('slack', {}), /has not added slack/);
  assert.ok(search('gmail', {}).length > 0);
  setAdded('slack', true);
  assert.ok(search('slack', {}).length > 0);
});
