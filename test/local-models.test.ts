import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'groundwork-')), HUB = join(DATA, 'models/hub');
/** A stand-in for uv: says what the chip can do, downloads a model (the one of Qwen3.5 never ends, Ministral fails), and loads one. */
writeFileSync(join(DATA, 'uv'), `#!${process.execPath}
const fs = require('node:fs'), args = process.argv, at = args.indexOf('download');
if (args.includes('-c')) { console.log('{"name":"Apple M1","gb":5}'); }
else if (at > 0) {
  const folder = ${JSON.stringify(HUB)} + '/models--' + args[at + 1].replace('/', '--') + '/snapshots/' + args[at + 3];
  fs.mkdirSync(folder, { recursive: true }); fs.writeFileSync(folder + '/config.json', '{}');
  if (folder.includes('Ministral')) { console.error('No connection'); process.exit(1); }
  if (folder.includes('Qwen3.5')) { setInterval(() => {}, 1000); }
  else { fs.writeFileSync(folder + '/tokenizer.json', '{}'); fs.writeFileSync(folder + '/model.safetensors.index.json', '{"metadata":{},"weight_map":{"a":"model.safetensors"}}'); fs.writeFileSync(folder + '/model.safetensors', 'x'); }
} else { console.log('{"gpu":2000000000}'); process.stdin.resume(); }
`);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const { act, listOpen, remove } = await import('../server/local-models.ts'), { MODELS, downloaded, hubFolder } = await import('../server/mac.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
const idOf = (part: string) => MODELS.find((m) => m.id.includes(part)) ?? MODELS[0], short = (part: string) => idOf(part).id.split('/')[1];
const now = async (part: string) => { const it = (await listOpen()).models.find((m) => m.id === idOf(part).id); assert.ok(it); return it; };
async function until(part: string, state: string) { for (let i = 0; i < 200; i++) { if ((await now(part)).state === state) { return; } await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('It never happened.'); }

void test('a model is downloaded, loaded onto the GPU, taken off it and deleted', async () => {
  assert.deepEqual((await listOpen()).chip, { name: 'Apple M1', gb: 5 });
  assert.equal((await now('granite')).state, 'absent');
  await assert.rejects(act(short('granite'), 'load'), /Download it first/);
  await act(short('granite'), 'download');
  await until('granite', 'here');
  await act(short('granite'), 'load');
  assert.equal((await now('granite')).loaded, 2);
  await act(short('granite'), 'unload');
  assert.equal((await now('granite')).loaded, null);
  await act(short('granite'), 'load');
  remove(short('granite'));
  const gone = await now('granite');
  assert.deepEqual([gone.state, gone.loaded, existsSync(hubFolder(gone.id))], ['absent', null, false]);
});
void test('a download can be stopped, one runs at a time, and a failed one says why', async () => {
  await act(short('Qwen3.5'), 'download');
  assert.equal((await now('Qwen3.5')).state, 'downloading', 'its first small file does not make it whole');
  await assert.rejects(act(short('granite'), 'download'), /One at a time/);
  assert.throws(() => remove(short('Qwen3.5')), /Stop that first/);
  await act(short('Qwen3.5'), 'stop');
  await until('Qwen3.5', 'absent');
  assert.equal((await now('Qwen3.5')).error, null);
  await act(short('Ministral'), 'download');
  await until('Ministral', 'absent');
  assert.equal((await now('Ministral')).error, 'No connection');
});
void test('a model that is too large for the GPU is not loaded', async () => {
  await act(short('gemma-4-e4b'), 'download');
  await until('gemma-4-e4b', 'here');
  await assert.rejects(act(short('gemma-4-e4b'), 'load'), /needs 5\.2 GB, and the GPU of this Mac can use 5 GB/);
});
const lay = (part: string, files: Record<string, string>) => { const { id, revision } = idOf(part), at = join(hubFolder(id), 'snapshots', revision); mkdirSync(at, { recursive: true }); for (const [name, to] of Object.entries(files)) { rmSync(join(at, name), { force: true }); symlinkSync(to, join(at, name)); } return { id, revision }; };
void test('deleting takes the large file from the shared folder too, and leaves what another model uses', () => {
  mkdirSync(join(HUB, 'blobs'), { recursive: true });
  for (const name of ['own', 'own.refs', 'both']) { writeFileSync(join(HUB, 'blobs', name), 'x'); }
  writeFileSync(join(DATA, 'elsewhere'), 'x');
  const { id, revision } = lay('Qwen3-4B', { 'config.json': join(HUB, 'blobs/both'), 'tokenizer.json': join(DATA, 'elsewhere'), 'model.safetensors': join(HUB, 'blobs/own') });
  lay('gemma-4-e2b', { 'config.json': join(HUB, 'blobs/both') });
  assert.ok(downloaded(id, revision));
  remove(short('Qwen3-4B'));
  assert.deepEqual(['own', 'own.refs', 'both'].map((f) => existsSync(join(HUB, 'blobs', f))), [false, false, true]);
  assert.ok(existsSync(join(DATA, 'elsewhere')), 'nothing outside of the folder is touched');
  assert.throws(() => remove('../../runs'), /no local model/);
});
