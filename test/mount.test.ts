import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { JsonObject } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env['DATA_DIR'] = DATA;
after(() => rmSync(DATA, { recursive: true }));
const sets = await import('../server/datasets.ts'),
  { CLOSE, OPEN, pack, unpack } = await import('../server/mount.ts');
const NONE = new Map<string, never>(),
  lines = (rows: Array<JsonObject>) =>
    new Map([['rows.jsonl', Buffer.from(rows.map((r) => JSON.stringify(r)).join('\n'))]]);
const files = (all: Record<string, string>) =>
  new Map(Object.entries(all).map(([path, text]) => [path, Buffer.from(text)]));

void test('a folder comes back from the sandbox as it was changed there', () => {
  const folder = join(DATA, 'box/cases'),
    file = join(DATA, 'box/.cases.jsonl'),
    run = (script: string, ...more: Array<string>) =>
      execFileSync('python3', ['-', folder, file, ...more], { input: script, stdio: ['pipe', 'pipe', 'pipe'] });
  const open = (text: string) => {
    mkdirSync(join(DATA, 'box'), { recursive: true });
    writeFileSync(file, pack(files({ 'rows.jsonl': text, 'tasks/one/data.bin': '\u0000ü' })));
    run(OPEN);
  };
  open('a');
  writeFileSync(join(folder, 'rows.jsonl'), 'mine');
  writeFileSync(join(folder, 'notes.txt'), 'not part of it');
  run(CLOSE, '["rows.jsonl","tasks","gone.json"]');
  assert.deepEqual(
    [...unpack(readFileSync(file, 'utf8'))].map(([path, data]) => [path, data.toString()]),
    [
      ['rows.jsonl', 'mine'],
      ['tasks/one/data.bin', '\u0000ü'],
    ],
  );
  open('b');
  assert.deepEqual(
    [readFileSync(join(folder, 'rows.jsonl'), 'utf8'), readFileSync(join(`${folder}.old`, 'rows.jsonl'), 'utf8')],
    ['b', 'mine'],
  );
  symlinkSync('/etc/hosts', join(folder, 'tasks/one/link'));
  assert.throws(() => run(CLOSE, '["tasks"]'), /Links are not allowed: tasks\/one\/link/);
});
void test('a commit of a table is one version, gives new rows their ids and says what changed', async () => {
  sets.createDataset('cases', 'table', 'Cases');
  await sets.addRows(
    'cases',
    ['x', 'y', 'z'].map((a) => ({ data: { a }, sources: [] })),
  );
  const { version } = sets.toMount('cases'),
    before = sets.datasetVersions('cases').length;
  const draft = sets.draftOf(
    'cases',
    lines([
      { id: 'r1', a: 'changed', sources: [] },
      { id: 'r2', a: 'y', sources: [] },
      { a: 'new', sources: ['https://example.com/1'] },
      { a: 'kept', sources: ['gmail:m-1'] },
    ]),
  );
  assert.deepEqual(draft.sources, ['gmail:m-1']);
  assert.throws(() => draft.save(NONE, version, 'Fixes'), /not here: gmail:m-1/);
  assert.equal(sets.datasetVersions('cases').length, before);
  assert.equal(
    draft.save(new Map([['gmail:m-1', { id: 'm-1', type: 'mail' }]]), version, 'Fixes'),
    'Rows: 2 added (r4 to r5), 1 changed, 1 removed. 4 now.',
  );
  assert.deepEqual(
    sets.readRows('cases').map((r) => [r.id, r['a']]),
    [
      ['r1', 'changed'],
      ['r2', 'y'],
      ['r4', 'new'],
      ['r5', 'kept'],
    ],
  );
  assert.deepEqual(
    [sets.datasetVersions('cases').length, sets.datasetVersions('cases')[0]?.what],
    [before + 1, 'Fixes'],
  );
  assert.throws(() => draft.save(NONE, version, 'Again'), /was changed since you mounted it/);
  const same = sets.toMount('cases');
  assert.match(sets.draftOf('cases', same.files).save(NONE, same.version, 'Nothing'), /nothing was saved/);
});
const refusedRows = (rows: Array<JsonObject>, why: RegExp) =>
  assert.throws(() => sets.draftOf('cases', lines(rows)), why);
void test('rows that are not right are refused as a whole', () => {
  refusedRows([{ id: 'r9', a: 'x', sources: [] }], /r9.*not in the dataset/);
  refusedRows(
    [
      { id: 'r1', sources: [] },
      { id: 'r1', sources: [] },
    ],
    /second time/,
  );
  refusedRows([{ a: 'x' }], /needs "sources"/);
  assert.throws(() => sets.draftOf('cases', new Map()), /rows.jsonl is missing/);
});
const task = { 'tasks/one/README.md': '# One', 'tasks/one/instruction.md': 'Do it' };
void test('a commit of tasks writes, removes, and forgets the checks of what changed', () => {
  sets.createDataset('jobs', 'harbor', 'Jobs');
  const commit = (all: Record<string, string>) =>
    sets.draftOf('jobs', files(all)).save(NONE, sets.toMount('jobs').version, 'Tasks');
  assert.match(
    commit({ ...task, 'tasks/two/README.md': '# Two', 'sources.json': '{"one":["https://example.com/1"]}' }),
    /2 added \(one, two\).*one still needs task\.toml/,
  );
  for (const name of ['one', 'two']) {
    sets.saveCheck('jobs', name, { passed: true, report: '', at: '' });
  }
  assert.match(
    commit({
      ...task,
      'tasks/one/instruction.md': 'Do it well',
      'tasks/two/README.md': '# Two',
      'sources.json': '{"one":["https://example.com/1"]}',
    }),
    /0 added, 1 changed \(one\), 0 removed/,
  );
  assert.deepEqual(
    sets.listTasks('jobs').map((t) => [t.name, t.check?.passed]),
    [
      ['one', undefined],
      ['two', true],
    ],
  );
  assert.deepEqual(sets.readTask('jobs', 'one').sources, ['https://example.com/1']);
  assert.match(
    commit({ 'tasks/one/README.md': '# One', 'sources.json': '{}' }),
    /1 changed \(one\), 1 removed \(two\)/,
  );
  assert.ok(
    !existsSync(sets.taskHome('jobs', 'two')) && !existsSync(join(sets.taskHome('jobs', 'one'), 'instruction.md')),
  );
});
const refusedFile = (path: string, why: RegExp) =>
  assert.throws(() => sets.draftOf('jobs', files({ [path]: 'x', 'sources.json': '{}' })), why, path);
void test('files of a task stay in its folder, and none of them can run something here', () => {
  refusedFile('tasks/one/../../../out', /outside/);
  refusedFile('tasks/../x/y', /not a valid name/);
  refusedFile('out', /belongs to no task/);
  refusedFile('tasks/one/environment/docker-compose.yaml', /Compose/);
  refusedFile('tasks/one/.git/config', /git repository/);
  refusedFile('tasks/one/a/.GIT/config', /git repository/);
  assert.throws(() => sets.draftOf('jobs', files(task)), /sources.json is missing/);
  assert.throws(
    () => sets.draftOf('jobs', files({ ...task, 'sources.json': '{"three":[]}' })),
    /"three", which does not exist/,
  );
});
void test('builders who save tasks in one dataset at the same time do not undo each other', () => {
  sets.createDataset('swarm', 'harbor', 'Swarm');
  const save = (all: Record<string, string>, version: string) => {
      const at = sets.catchUp('swarm', files(all), version);
      return sets.draftOf('swarm', at.files).save(NONE, at.version, 'Tasks');
    },
    names = () => sets.listTasks('swarm').map((t) => t.name);
  const start = {
    'tasks/old/README.md': '# Old',
    'tasks/bad/README.md': '# Bad',
    'sources.json': '{"old":["https://example.com/0"]}',
  };
  save(start, sets.toMount('swarm').version);
  const { version } = sets.toMount('swarm');
  assert.match(
    save(
      {
        'tasks/old/README.md': '# Old',
        'tasks/a-1/README.md': '# A',
        'sources.json': '{"old":["https://example.com/0"],"a-1":["https://example.com/a"]}',
      },
      version,
    ),
    /1 added \(a-1\).*1 removed \(bad\)/,
  );
  assert.match(
    save(
      {
        ...start,
        'tasks/b-1/README.md': '# B',
        'sources.json': '{"old":["https://example.com/0"],"b-1":["https://example.com/b"]}',
      },
      version,
    ),
    /1 added \(b-1\), 0 changed, 0 removed/,
  );
  assert.deepEqual(names(), ['a-1', 'b-1', 'old'], 'what somebody else removed stays away');
  assert.deepEqual(
    ['a-1', 'b-1', 'old'].map((t) => sets.readTask('swarm', t).sources[0]),
    ['https://example.com/a', 'https://example.com/b', 'https://example.com/0'],
  );
  const before = sets.datasetVersions('swarm').length;
  assert.throws(
    () => save({ ...start, 'tasks/a-1/README.md': '# Mine', 'sources.json': '{}' }, version),
    /Somebody else saved a-1/,
  );
  assert.equal(sets.datasetVersions('swarm').length, before);
});
