import { execFile, spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, rmSync, statfsSync } from 'node:fs';
import { join, sep } from 'node:path';
import { promisify } from 'node:util';
import { compile, num, obj, str } from '@earendil-works/pi-schema';
import { HOME, MODELS, answering, downloaded, env, hubFolder, load, missing, onGpu, release, withPackages } from './mac.ts';
import { read } from './shapes.ts';
import type { OpenModel, OpenModels } from './shapes.ts';
import { listRuns, trainsHere } from './training.ts';
import { everyone } from './who.ts';

/** The open models of this Mac: which ones lie here, which fit on its graphics chip, and which one is there now. */
const nameOf = (id: string) => id.split('/')[1], HUB = join(HOME, 'hub');
function openModel(name: string) { const it = MODELS.find((m) => nameOf(m.id) === name); if (!it) { throw new Error(`There is no local model "${name}".`); } return it; }

const filesIn = (folder: string): Array<string> => (existsSync(folder) ? readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((f) => join(folder, f)) : []);
/** What the files take on the disk, in GB. A file that is still coming can be announced longer than it is. */
const sizeOf = (folder: string) => filesIn(folder).reduce((sum, f) => { const it = lstatSync(f, { throwIfNoEntry: false }); return sum + (it?.isFile() ? it.blocks * 512 : 0); }, 0) / 1e9;

let coming: { id: string; child: ChildProcess; /** GB in the hub that are not of this download. */ before: number; stopped: boolean } | null = null;
const errors = new Map<string, string>();
function halt(): void { if (coming?.child.pid) { coming.stopped = true; try { process.kill(-coming.child.pid); } catch { /* It has just ended. */ } } }
// What has come stays, and the next download goes on from there.
process.once('exit', halt);

const freeOf = () => { mkdirSync(HOME, { recursive: true }); const { bavail, bsize } = statfsSync(HOME); return (bavail * bsize) / 1e9; };
function download({ id, name, revision, gb }: typeof MODELS[number]): void {
  if (coming) { throw new Error('Another model is downloading. One at a time.'); }
  if (downloaded(id, revision)) { return; }
  const here = sizeOf(hubFolder(id)), free = freeOf();
  if (gb - here > free) { throw new Error(`${name} needs ${gb} GB, and ${free.toFixed(1)} GB are free on the disk.`); }
  errors.delete(id);
  const child = spawn('uv', withPackages('hf', 'download', id, '--revision', revision), { env, detached: true, stdio: ['ignore', 'ignore', 'pipe'] }), it = { id, child, before: sizeOf(HUB) - here, stopped: false };
  let said = '';
  child.stderr.on('data', (d) => { said = (said + d).slice(-4000); });
  const end = (problem: string | null) => { if (coming === it) { coming = null; } if (problem !== null && !it.stopped) { errors.set(id, problem); } };
  child.on('error', (error) => end(error.message));
  child.on('close', () => end(downloaded(id, revision) ? null : said.trim().split('\n').at(-1)?.slice(0, 300) || 'The download did not finish.'));
  coming = it;
}

const behind = (folder: string) => new Set(filesIn(folder).flatMap((f) => (lstatSync(f).isSymbolicLink() && existsSync(f) ? [realpathSync(f)] : [])));
/** Large files can lie in a folder that all models share, so each one is followed to where it is. */
export function remove(name: string): void {
  const { id } = openModel(name), folder = hubFolder(id), home = existsSync(HUB) ? realpathSync(HUB) + sep : '';
  if (coming?.id === id) { throw new Error('It is downloading. Stop that first.'); }
  if (trainsHere() || answering()) { throw new Error('This Mac is working with a model now. Delete it when that is over.'); }
  if (onGpu()?.model === id) { release(); }
  const before = sizeOf(HUB), others = new Set(MODELS.filter((m) => m.id !== id).flatMap((m) => [...behind(hubFolder(m.id))]));
  for (const file of behind(folder)) { if (file.startsWith(home) && !others.has(file)) { for (const beside of ['', '.refs', '.lock']) { rmSync(file + beside, { force: true }); } } }
  rmSync(folder, { recursive: true, force: true });
  // What another model has downloaded so far is counted by how much the folder grew.
  if (coming) { coming.before -= before - sizeOf(HUB); }
  errors.delete(id);
}

const chipShape = compile(obj({ name: str(), gb: num() })), ASK = 'import json, mlx.core as mx; i = mx.device_info(); print(json.dumps({"name": i["device_name"], "gb": i["max_recommended_working_set_size"] / 1e9}))';
let chip: OpenModels['chip'] = null, looking: Promise<void> | null = null;
/** macOS says how much of the memory the graphics chip may use. The first time, uv may have to fetch the packages, and the page does not wait for that. */
function look(): void {
  if (chip || looking || missing() !== null) { return; }
  looking = promisify(execFile)('uv', withPackages('python', '-c', ASK), { env }).then(({ stdout }) => { chip = read(chipShape, JSON.parse(stdout.trim().split('\n').at(-1) ?? ''), 'The graphics chip'); }, () => undefined).finally(() => { looking = null; });
}

export async function act(name: string, what: string): Promise<void> {
  const it = openModel(name), lacks = missing();
  if (lacks !== null) { throw new Error(lacks); }
  if (what === 'download') { download(it); return; }
  if (what === 'stop') { if (coming?.id === it.id) { halt(); } return; }
  if (what === 'unload') { if (onGpu()?.model === it.id) { release(); } return; }
  if (what !== 'load') { throw new Error('This cannot be done with a model.'); }
  if (!downloaded(it.id, it.revision)) { throw new Error('Download it first.'); }
  if (chip && it.run > chip.gb) { throw new Error(`It needs ${it.run} GB, and the GPU of this Mac can use ${chip.gb.toFixed(0)} GB.`); }
  if (trainsHere() || answering()) { throw new Error('This Mac is working with a model now. Try again when that is over.'); }
  await load(it.id);
}

export async function listOpen(): Promise<OpenModels> {
  look();
  await Promise.race([looking, new Promise((done) => { setTimeout(done, 2000).unref(); })]);
  const runs = everyone(listRuns).flat().filter((r) => r.where === 'mac'), now = onGpu();
  return { missing: missing(), chip, free: freeOf(), models: MODELS.map(({ id, name, revision, gb, run, memory }): OpenModel => {
    const mine = runs.filter((r) => r.base_model === id), comes = coming?.id === id ? coming : null, whole = downloaded(id, revision);
    return {
      id, name, gb, run, train: memory, loaded: now?.model === id && now.gpu !== null ? now.gpu / 1e9 : null, children: mine.filter((r) => r.status === 'trained').length, error: errors.get(id) ?? null,
      state: comes ? 'downloading' : mine.some((r) => r.status === 'running') ? 'training' : whole ? 'here' : 'absent',
      came: whole ? gb : Math.min(gb, Math.max(0, comes ? sizeOf(HUB) - comes.before : sizeOf(hubFolder(id)))),
    };
  }) };
}
