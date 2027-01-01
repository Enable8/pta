import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { parquetWriteBuffer } from 'hyparquet-writer';

/** A stand-in for harbor: a catalogue of two, and a download with a good task, one with a compose file and one with a link. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
writeFileSync(
  join(DATA, 'harbor'),
  `#!/bin/bash
if [ "$1" = dataset ]; then echo '[{"name":"org/set","version":"a","description":"Good tasks","task_count":3},{"name":"org/huge","version":"b","description":"Many","task_count":46391}]'; exit; fi
if [ "$1" = version ]; then case "$3" in org/set) n=3;; org/huge) n=46391;; *) exit 1;; esac; echo "{\\"content_hash\\":\\"sha256:feed\\",\\"task_count\\":$n,\\"description\\":null,\\"readme\\":\\"# About phishing in $3\\"}"; exit; fi
[ "$2" = org/set@sha256:feed ] || exit 1
cd "$4"
for t in Fix__one-1 mounts links; do mkdir -p "set/$t/environment"; printf '[task]\\ndescription = "Fix \\\\"one\\\\" bug" # why\\n' > "set/$t/task.toml"; echo Do it > "set/$t/instruction.md"; done
mkdir -p set/Fix__one-1/steps/{a,z}; for s in z a; do printf '[[steps]]\\nname = "%s"\\n' $s >> set/Fix__one-1/task.toml; echo "Do $s" > set/Fix__one-1/steps/$s/instruction.md; done
printf '[[steps]]\\nname = "../../../x"\\n' >> set/Fix__one-1/task.toml
touch set/mounts/environment/docker-compose.yaml; ln -s /etc/hosts set/links/hosts; printf 'a\\0b' > set/Fix__one-1/video.mp4
`,
);
chmodSync(join(DATA, 'harbor'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const hubs = await import('../server/hubs.ts'),
  sets = await import('../server/datasets.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));

/** What Hugging Face answers for one dataset with these splits, each in one file. The first question gets a busy server. */
function face(splits: Array<{ config: string; split: string; num_rows: number }>) {
  const version = 'abc1234def',
    features = { label: { _type: 'ClassLabel', names: ['no', 'yes'] }, photo: { _type: 'Image' } };
  const files = new Map(
    splits.map(({ config, split, num_rows: total }) => {
      const numbers = Array.from({ length: total }, (_, n) => n);
      return [
        `${config}/${split}/0000.parquet`,
        parquetWriteBuffer({
          rowGroupSize: 100,
          kvMetadata: [{ key: 'huggingface', value: JSON.stringify({ info: { features } }) }],
          columnData: [
            { name: 'id', data: numbers.map(() => 'x'), type: 'STRING' },
            { name: 'text', data: numbers.map((n) => `${split} ${n}`), type: 'STRING' },
            { name: 'label', data: numbers.map((n) => BigInt(n % 2)), type: 'INT64' },
            { name: 'photo', data: numbers.map(() => 'bytes'), type: 'STRING' },
          ],
        }),
      ];
    }),
  );
  let busy = true;
  const asked: Array<string> = [];
  return {
    asked,
    fetch: async (url: string | URL | Request) => {
      const { pathname } = new URL(String(url));
      asked.push(pathname);
      if (busy) {
        busy = false;
        return new Response('', { status: 503 });
      }
      if (pathname === '/size') {
        return Response.json({ size: { splits } });
      }
      if (pathname.endsWith('/refs')) {
        return Response.json({ converts: [{ ref: 'refs/convert/parquet', targetCommit: version }] });
      }
      const [, under] = pathname.split(`/tree/${version}/`),
        [, path] = pathname.split(`/resolve/${version}/`);
      if (under) {
        return Response.json(
          [...files].flatMap(([p, body]) =>
            p.startsWith(`${under}/`) ? [{ type: 'file', path: p, size: body.byteLength }] : [],
          ),
        );
      }
      return path ? new Response(files.get(path)) : Response.json({ error: 'Invalid rev id' }, { status: 404 });
    },
  };
}

void test('a table from Hugging Face is only a pointer, and reads the same from its version each time', async (t) => {
  const hub = face([
    { config: 'default', split: 'test', num_rows: 10 },
    { config: 'default', split: 'train', num_rows: 250 },
  ]);
  t.mock.method(globalThis, 'fetch', hub.fetch);
  const { name, description, from } = await sets.importDataset(
    'harbor',
    'https://huggingface.co/datasets/Some/Set_1/viewer',
  );
  assert.equal(name, 'some-set-1');
  assert.match(description, /^All 260 rows.*not text: photo/);
  assert.deepEqual(from, { hub: 'huggingface', id: 'Some/Set_1', version: 'abc1234def', part: 'default', size: 260 });
  assert.deepEqual(readdirSync(join(DATA, 'datasets', name)).sort(), ['.git', 'dataset.json']);
  const rows = sets.readRows(name);
  assert.deepEqual(rows[0], {
    id: 'r1',
    original_id: 'x',
    text: 'train 0',
    label: 'no',
    split: 'train',
    sources: ['huggingface:Some/Set_1/default/train/0000.parquet#0'],
  });
  assert.equal(rows.at(-1)?.['text'], 'test 9');
  assert.equal(rows.at(-1)?.['split'], 'test');
  const before = hub.asked.length;
  await sets.ready(name);
  assert.equal(hub.asked.length, before, 'it was read twice');
  assert.throws(() => sets.draftOf(name, new Map()), /only points to/);
  await assert.rejects(sets.addRows(name, []), /only points to/);
  const { test: held } = sets.split(name, 0.5);
  assert.equal(held, 130);
  assert.equal(sets.readRows(name).filter((r) => r['split'] === 'test').length, 130);
  assert.equal(sets.listDatasets()[0].size, 260);
  assert.deepEqual(readdirSync(join(DATA, 'datasets', name)).sort(), ['.git', 'dataset.json']);
  await assert.rejects(sets.importDataset('huggingface', 'Some/Set_1'), /exists already/);
  await assert.rejects(
    hubs.load({ hub: 'huggingface', id: 'Some/Set_1', version: 'gone', part: 'default' }),
    /Version gone of "Some\/Set_1" cannot be read.*Invalid rev id/,
  );
});
void test('a large table is read evenly, and one with several parts asks which', async (t) => {
  t.mock.method(
    globalThis,
    'fetch',
    face([
      { config: 'a', split: 'train', num_rows: 40_000 },
      { config: 'b', split: 'train', num_rows: 5 },
    ]).fetch,
  );
  await assert.rejects(sets.importDataset('huggingface', 'some/large'), /Choose one: a, b/);
  const { name, description } = await sets.importDataset('huggingface', 'some/large', 'a'),
    rows = sets.readRows(name);
  assert.match(description, /^10,000 of 40,000 rows.*evenly/);
  assert.equal(rows.length, 10_000);
  assert.equal(rows[0]['text'], 'train 3');
  assert.equal(rows.at(-1)?.['text'], 'train 39999');
  assert.ok(!('split' in rows[0]));
});
void test('tasks from Harbor Hub come without those that could reach this computer', async () => {
  const { name, description } = await sets.importDataset(
    'huggingface',
    'https://hub.harborframework.com/orgs/org/datasets/set',
  );
  assert.match(description, /^1 of 3 tasks/);
  assert.deepEqual(
    sets.listTasks(name).map((x) => [x.name, x.description]),
    [['fix-one-1', 'Fix "one" bug']],
  );
  assert.deepEqual(sets.readTask(name, 'fix-one-1').sources, ['harbor:org/set/Fix__one-1']);
  assert.ok(sets.isImported(name, 'fix-one-1'));
  assert.deepEqual(sets.readTask(name, 'fix-one-1').instructions, [
    { step: 'z', text: 'Do z\n' },
    { step: 'a', text: 'Do a\n' },
    { step: '../../../x', text: '' },
  ]);
  assert.ok(!sets.taskHome(name, 'fix-one-1').startsWith(DATA));
  assert.deepEqual(readdirSync(join(DATA, 'datasets', name)).sort(), ['.git', 'dataset.json']);
  assert.match(sets.readTaskFile(name, 'fix-one-1', 'video.mp4'), /Not a text file/);
  await assert.rejects(sets.importDataset('harbor', 'org/huge'), /46,391 tasks/);
  await assert.rejects(sets.importDataset('harbor', '--help'), /owner\/name/);
  await assert.rejects(sets.importDataset('kaggle', 'rare/chess-games'), /cannot be imported/);
  assert.ok(!existsSync(join(DATA, 'datasets/org-huge')));
});
