import assert from 'node:assert/strict';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  LOG = join(DATA, 'log');
/** A stand-in for harbor that notes when it starts and ends. */
writeFileSync(join(DATA, 'harbor'), `#!/bin/bash\necho + >> '${LOG}'\nsleep 0.1\necho - >> '${LOG}'\nexit 1\n`);
chmodSync(join(DATA, 'harbor'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
after(() => rmSync(DATA, { recursive: true }));
const sets = await import('../server/datasets.ts'),
  { checkTask } = await import('../server/run.ts');

void test('a swarm of builders checks four tasks at a time, and all get their turn', async () => {
  sets.createDataset('jobs', 'harbor', 'Jobs');
  const names = Array.from({ length: 10 }, (_, n) => `t${n}`),
    files = new Map<string, Buffer>(
      names.flatMap((name) => sets.TASK_FILES.map((file) => [`tasks/${name}/${file}`, Buffer.from('x')] as const)),
    );
  sets
    .draftOf('jobs', files.set('sources.json', Buffer.from('{}')))
    .save(new Map(), sets.toMount('jobs').version, 'Tasks');
  const checks = await Promise.all(names.map((name) => checkTask('jobs', name)));
  assert.ok(checks.every((c) => c.report.startsWith('harbor lint')));
  let now = 0,
    most = 0;
  for (const mark of readFileSync(LOG, 'utf8').trim().split('\n')) {
    now += mark === '+' ? 1 : -1;
    most = Math.max(most, now);
  }
  assert.deepEqual([now, most], [0, 4]);
});
