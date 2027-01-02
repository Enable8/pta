import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  LOG = join(DATA, 'asked.txt');
/** A stand-in for docker, which notes what it was asked. */
const docker = (version: string) => {
  writeFileSync(
    join(DATA, 'docker'),
    `#!/bin/bash
printf '%s\\n' "$*" | head -1 >> ${LOG}
case "$1 $2" in
  "version "*) ${version};;
  "image inspect") [ -e ${DATA}/image ];;
  "build "*) cat > ${DATA}/image;;
  "run "*) echo box1;;
  "volume create") echo "\${@: -1}";;
  "inspect "*) echo 'Error: No such container: box1' >&2; exit 1;;
  "exec --interactive") cat; exit 3;;
esac
`,
  );
  chmodSync(join(DATA, 'docker'), 0o755);
};
docker('exit 1');
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
delete process.env['DAYTONA_API_KEY'];
after(() => rmSync(DATA, { recursive: true }));
const sandboxes = await import('../server/sandbox.ts'),
  { forgetRecords, openWithRecords } = await import('../server/records.ts');
const asked = () => (existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n') : []);

void test('Docker is added without a key when it runs, and new projects use what the person picked', async () => {
  await assert.rejects(sandboxes.openSandbox(), /No sandbox is connected/);
  await assert.rejects(sandboxes.connectSandbox('docker', ''), /Docker does not run/);
  assert.ok(sandboxes.listSandboxes().every((s) => s.connected === null));
  docker('echo 29.1.0');
  await sandboxes.connectSandbox('docker', '');
  assert.equal(sandboxes.listSandboxes().find((s) => s.id === 'docker')?.connected, 'key');
  const used = () => sandboxes.listSandboxes().flatMap((s) => (s.used ? [s.id] : []));
  assert.deepEqual(used(), ['docker'], 'the only one');
  assert.throws(() => sandboxes.pickSandbox('daytona'), /Daytona is not connected/);
  process.env['DAYTONA_API_KEY'] = 'key';
  assert.deepEqual([used(), sandboxes.awayAt()?.name], [['docker'], 'Daytona'], 'a second one changes nothing');
  sandboxes.pickSandbox('daytona');
  assert.deepEqual([used(), sandboxes.nextPlace()], [['daytona'], 'daytona']);
  sandboxes.disconnectSandbox('docker');
  await sandboxes.connectSandbox('docker', '');
  assert.deepEqual(used(), ['daytona'], 'also when Docker is added after Daytona');
  sandboxes.pickSandbox('docker');
  assert.deepEqual(used(), ['docker']);
  delete process.env['DAYTONA_API_KEY'];
  assert.equal(sandboxes.awayAt(), null);
});
void test('a container is closed off, has the records, and goes with the project', async () => {
  const box = await openWithRecords('trip');
  assert.deepEqual(box, { id: 'box1', url: '', at: 'docker' });
  const opened = asked().find((line) => line.startsWith('run ')) ?? '';
  assert.match(
    opened,
    /--cap-drop=ALL --security-opt=no-new-privileges .*--memory=2g .*source=pta-trip,target=\/project/,
  );
  assert.doesNotMatch(opened, /type=bind|--volume|-v |--env|-e |--network|--privileged/);
  assert.match(asked().at(-1) ?? '', /^exec --privileged --user 0 box1 sh -ec iptables/);
  assert.equal(asked().filter((line) => line.startsWith('build ')).length, 1, 'the image is made once');
  assert.equal(await sandboxes.runIn(box, 'echo hi'), 'Exit code 3\necho hi');
  assert.equal(await sandboxes.isOpen(box), false);
  // Taken off the page: no agent can use it any more, and a project can still be deleted.
  sandboxes.disconnectSandbox('docker');
  await assert.rejects(sandboxes.runIn(box, 'echo hi'), /Docker is not connected/);
  await forgetRecords('trip');
  assert.deepEqual(
    asked().filter((line) => /^rm|^volume rm/.test(line)),
    ['rm --force box1', 'volume rm --force pta-trip'],
  );
});
