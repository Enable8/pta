import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
delete process.env.PRIME_API_KEY;
after(() => rmSync(DATA, { recursive: true }));
const sets = await import('../server/datasets.ts'),
  { connectors } = await import('../server/mcp.ts');
const training = await import('../server/training.ts'),
  { holdData } = await import('../server/files.ts');
const { setup } = await import('../server/tools.ts'),
  { roles } = await import('../server/team.ts');

void test('every connector has a logo, and an address or a question for it', () => {
  for (const { id, url, asks, nango } of connectors) {
    assert.equal(url === undefined && !nango, asks.includes('address'), id);
    // What changes something over there may never get on the list.
    for (const name of nango?.tools ?? []) {
      assert.match(
        name,
        /^(get|list|search|query|describe|retrieve-query-more|parameterized-search|execute-wql-query)/,
        `${id}: ${name}`,
      );
    }
    assert.match(readFileSync(join(import.meta.dirname, '../connectors/logos', `${id}.svg`), 'utf8'), /<svg/);
  }
});
void test('one server at a time works on the data', () => {
  const lock = holdData();
  assert.throws(() => holdData(), /already runs on the data/);
  lock.close();
  holdData().close();
});
void test('every agent names tools that exist', () => {
  for (const role of roles) {
    // Besides them it can send messages, which the page Agents decides.
    assert.deepEqual(
      setup(role).tools.map((t) => t.name),
      [...role.tools, 'send_message'],
    );
  }
});

const records = new Map([['gmail:m-0001', { id: 'm-0001', type: 'thread' }]]);
void test('only records that are here can be named', async () => {
  sets.createDataset('cases', 'table', 'Cases');
  await assert.rejects(sets.addRows('cases', [{ data: { a: 1 }, sources: ['gmail:none'] }]), /not here: gmail:none/);
  assert.equal((await sets.addRows('cases', [{ data: { a: 1 }, sources: ['gmail:m-0001'] }], records)).length, 1);
  assert.equal(
    (await sets.addRows('cases', [{ data: { a: 2 }, sources: ['gmail:m-0001'] }])).length,
    1,
    'the dataset has the record now',
  );
});
void test('a dataset says where its rows came from', async () => {
  sets.createDataset('came', 'table', 'Came');
  assert.deepEqual(sets.originsOf(sets.getDataset('came')), []);
  await sets.addRows('came', [{ data: { a: 'one' }, sources: ['gmail:m-0001'] }], records);
  sets.importLines(
    'came',
    ['https://example.com/a', 'https://github.com/a/b/commit/1', 'https://github.com/a/b/commit/2']
      .map((url) => JSON.stringify({ url, text: 'two' }))
      .join('\n'),
    { a: '{text}' },
    '{url}',
    10,
  );
  assert.deepEqual(sets.originsOf(sets.getDataset('came')), ['github', 'gmail', 'web'], 'most rows first');
});
void test('the split keeps groups together and is the same each time', async () => {
  sets.createDataset('groups', 'table', 'Groups');
  await sets.addRows(
    'groups',
    Array.from({ length: 100 }, (_, i) => ({ data: { who: `p${i % 25}`, n: i }, sources: [] })),
  );
  const { train, test: held } = sets.split('groups', 0.2, 'who');
  assert.equal(train + held, 100);
  assert.ok(held >= 16 && held <= 20, String(held));
  const rows = sets.readRows('groups'),
    sides = Map.groupBy(rows, (r) => r['who']);
  for (const members of sides.values()) {
    assert.equal(new Set(members.map((r) => r['split'])).size, 1);
  }
  sets.split('groups', 0.2, 'who');
  assert.deepEqual(sets.readRows('groups'), rows);
});
void test('training leaves the test rows out and does not start without a key', async () => {
  const run = training.prepare({
    where: 'prime',
    name: 'first',
    dataset: 'groups',
    base_model: 'Qwen/Qwen3-4B',
    prompt_column: 'who',
    answer_column: 'n',
    settings: { max_steps: 10, learning_rate: 2e-5, batch_size: 8, seq_len: 512 },
  });
  assert.equal(run.examples, sets.readRows('groups').filter((r) => r['split'] === 'train').length);
  assert.deepEqual(training.trainedModels(), []);
  assert.equal(training.connected('prime'), false);
  assert.throws(
    () =>
      training.prepare({
        where: 'prime',
        name: 'first',
        dataset: 'groups',
        base_model: 'a/b',
        prompt_column: 'who',
        answer_column: 'n',
        settings: run.settings,
      }),
    /exists already/,
  );
});
void test('a file outside of its dataset cannot be read', () => {
  sets.createDataset('tasks', 'harbor', 'Tasks');
  assert.throws(() => sets.getDataset('../x'), /not a valid name/);
  sets
    .draftOf(
      'tasks',
      new Map([
        ['tasks/one/README.md', Buffer.from('# A title\n\nText')],
        ['sources.json', Buffer.from('{}')],
      ]),
    )
    .save(records, sets.toMount('tasks').version, 'One');
  assert.equal(sets.listTasks('tasks')[0].title, 'A title');
  assert.match(sets.readTaskFile('tasks', 'one', 'README.md'), /A title/);
  assert.throws(() => sets.readTaskFile('tasks', 'one', '../../dataset.json'), /outside/);
  assert.ok(sets.missingFiles('tasks', 'one').includes('instruction.md'));
});
