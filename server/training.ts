import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { arr, bool, compile, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { happened } from './calls.ts';
import { getDataset, readRows, sourcesBehind } from './datasets.ts';
import { folders, readJson, readJsonl, safeName, toJsonl, write, writeJson } from './files.ts';
import { HOSTS, goesOn, isHost, missing as missingThere, modelOf as modelThere, plan, question as hostedQuestion, start as startThere } from './hosted.ts';
import type { Host } from './hosted.ts';
import { keyOf } from './providers.ts';
import { MODEL, MOST_TESTS, REVISION, alive, answers, ask as askMac, logOf, missing, progressOf, question as macQuestion, start as startMac, stop as stopMac, testsOf } from './mac.ts';
import { run } from './run.ts';
import { anObject, open, read, runShape, stringIn } from './shapes.ts';
import type { Answer, Row, Run, RunDetails, Settings } from './shapes.ts';
import { everyone, mine } from './who.ts';

/** On this Mac (mac.ts), at Prime Intellect, or at one of the others (hosted.ts). */
export type Where = Run['where'];
/*
 * Training at Prime Intellect through its own CLI. The commands follow its documentation and the help of version 0.36.1.
 * They were never run against a real account.
 */
const HOME = () => mine('runs');
const file = (id: string, name: string) => join(HOME(), safeName(id), name);
const key = () => keyOf('prime');
export const connected = (where: Where): boolean => (where === 'mac' ? missing() === null : keyOf(where) !== null);
export const nameOf = (where: Where): string => (where === 'mac' ? 'this Mac' : where === 'prime' ? 'Prime Intellect' : HOSTS[where].name);

async function must(...args: Array<string>): Promise<string> {
  const PRIME_API_KEY = key();
  if (PRIME_API_KEY === null) { throw new Error('Prime Intellect is not connected.'); }
  const { code, out } = await run('uvx', ['--from', 'prime==0.36.1', 'prime', '--plain', ...args], { env: { PRIME_API_KEY, PRIME_DISABLE_VERSION_CHECK: '1' }, minutes: 30 });
  if (code !== 0) { throw new Error(`prime ${args.slice(0, 2).join(' ')}: ${out.slice(-1500)}`); }
  return out;
}
const answerOf = <T>(shape: Validator<T>, out: string): T => read(shape, JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)), 'The answer of Prime Intellect');
const exampleShape = compile(obj({ messages: arr(obj({ role: str(), content: str() }, open)) }, open));
const gpus = compile(obj({ onDemand: opt(arr(obj({ gpuType: str(), pricePerGpuHour: num(), atCapacity: opt(nullable(bool())) }, open))) }, open));
const state = compile(obj({ run: obj({ status: str() }, open) }, open));

export const getRun = (id: string): Run => {
  const found = readJson(file(id, 'run.json'), runShape);
  if (!found) { throw new Error(`There is no training "${id}".`); }
  if (found.where === 'prime' || found.status !== 'running') { return found; }
  // Whether it lives is asked first: a run that ends in between has written its last file by then.
  const lives = alive(file(id, ''), Number(found.provider_run)), finished = new Date().toISOString();
  if (lives) { return found; }
  if (found.where !== 'mac') {
    const provider_run = modelThere(file(id, ''));
    if (provider_run !== null) { return save({ ...found, status: 'trained', finished, provider_run }); }
    return goesOn(file(id, '')) ? found : save({ ...found, status: 'failed', finished, error: logOf(file(id, '')) || 'It ended without a word.' });
  }
  return save(testsOf(file(id, '')) ? { ...found, status: 'trained', finished } : { ...found, status: 'failed', finished, error: logOf(file(id, '')) || 'It ended without a word.' });
};
/** For the page: how far a run is, and what came out. */
export const detailsOf = (id: string): RunDetails => { const it = getRun(id); return { ...it, ...(it.where !== 'prime' ? { progress: progressOf(file(id, '')), tests: testsOf(file(id, '')) } : { progress: null, tests: null }) }; };
export function stop(id: string): void {
  const it = getRun(id);
  if (it.where === 'prime' || it.status !== 'running') { throw new Error('This training cannot be stopped from here.'); }
  if (it.where !== 'mac' && !alive(file(id, ''), Number(it.provider_run))) { throw new Error('The connection to this training is being restored. Try again in a minute.'); }
  stopMac(file(id, ''), Number(it.provider_run));
  save({ ...it, status: 'failed', finished: new Date().toISOString(), error: 'You stopped it.' });
}
export async function ask(id: string, text: string): Promise<Answer> {
  const it = getRun(id);
  if (it.where !== 'mac' || it.status !== 'trained') { throw new Error('Only a model that was trained on this Mac can be asked here.'); }
  if (!text.trim()) { throw new Error('Write something first.'); }
  return askMac(file(id, ''), text);
}
/** The model of a run that was trained on this Mac answers many prompts. It must not have learned from any of them. */
export async function answersOf(id: string, prompts: ReadonlyArray<string>) {
  const seen = new Set(readJsonl(file(id, 'dataset/train.jsonl'), exampleShape).map((e) => e.messages.findLast((m) => m.role === 'user')?.content)), known = prompts.filter((p) => seen.has(p)).length;
  if (known) { throw new Error(`It was trained on ${known} of the ${prompts.length} rows it would be tested with.`); }
  return answers(file(id, ''), prompts);
}
export const listRuns = (): Array<Run> => folders(HOME()).filter((id) => existsSync(file(id, 'run.json'))).map(getRun);
export const trainedModels = (): Array<Run> => listRuns().filter((r) => r.status === 'trained').sort((a, b) => (b.finished ?? '').localeCompare(a.finished ?? ''));
/** Takes away the folder of the run. What a provider keeps stays there. */
export function deleteModel(id: string): void {
  if (getRun(id).status !== 'trained') { throw new Error(`"${id}" is not a trained model.`); }
  rmSync(file(id, ''), { recursive: true });
}
const save = (next: Run): Run => {
  writeJson(file(next.id, 'run.json'), next);
  if (next.status === 'trained' || next.status === 'failed') { happened({ on: 'training', note: `The training ${next.id} on the dataset ${next.dataset} ${next.status === 'trained' ? 'is finished' : `failed: ${next.error}`}.` }); }
  return next;
};

const textIn = (row: Row, column: string): string => {
  const value = row[column];
  if (value === undefined || value === null || value === '') { throw new Error(`Row ${row.id} has no "${column}".`); }
  return typeof value === 'string' ? value : JSON.stringify(value);
};
/** The rows of a table that models are tested with: those marked as test, or all of them. */
export function testRows(dataset: string): Array<Row> { const rows = readRows(dataset), held = rows.filter((row) => row['split'] === 'test'); return held.length ? held : rows; }
export interface Order { name: string; where: Where; dataset: string; benchmark?: string | undefined; base_model: string; prompt_column: string; answer_column: string; system_prompt?: string | undefined; settings: Settings }
export function prepare({ name, where, dataset, benchmark, base_model: wished, prompt_column, answer_column, system_prompt, settings }: Order): Run {
  if (existsSync(file(name, 'run.json'))) { throw new Error(`A training "${name}" exists already. Choose another name.`); }
  const base_model = where === 'mac' ? MODEL : wished;
  if (!/^[\w.-]+\/[\w.:-]+$/.test(base_model)) { throw new Error('Name the base model as on Hugging Face: owner/model.'); }
  const rows = readRows(dataset);
  const train = rows.filter((row) => row['split'] !== 'test');
  if (!train.length) { throw new Error('There is no row to train on.'); }
  // A public dataset can be both, when it is split.
  const other = benchmark === dataset ? undefined : benchmark;
  const tests = other === undefined || getDataset(other).kind === 'harbor' ? rows.filter((row) => row['split'] === 'test') : testRows(other);
  if (other !== undefined) {
    // A model that learned from the benchmark would look better on it than it is.
    const sources = new Set(sourcesBehind(other)), prompts = new Set(tests.map((row) => textIn(row, prompt_column)));
    const both = train.filter((row) => row.sources.some((s) => sources.has(s)) || prompts.has(textIn(row, prompt_column)));
    if (both.length) { throw new Error(`${both.length} rows of ${dataset} are also in the benchmark ${other}: ${both.slice(0, 20).map((row) => row.id).join(', ')}. Remove them first.`); }
  }
  const system = system_prompt ? [{ role: 'system', content: system_prompt }] : [];
  const exampleOf = (row: Row) => ({ messages: [...system, { role: 'user', content: textIn(row, prompt_column) }, { role: 'assistant', content: textIn(row, answer_column) }] });
  const examples = train.map(exampleOf);
  write(file(name, 'dataset/train.jsonl'), toJsonl(examples));
  if (where !== 'prime') {
    write(file(name, 'test.jsonl'), toJsonl(tests.slice(0, MOST_TESTS).map(exampleOf)));
    if (where === 'mac') { writeJson(file(name, 'settings.json'), { model: MODEL, revision: REVISION, system, ...settings }); }
  } else {
    write(file(name, 'config.toml'), `mode = "sft"
max_steps = ${settings.max_steps}
[ckpt]
interval = ${settings.max_steps}
keep_last = 1
[model]
name = ${JSON.stringify(base_model)}
[data]
seq_len = ${settings.seq_len}
batch_size = ${settings.batch_size}
[[data.source]]
name = ${JSON.stringify(dataset)}
dataset = ${JSON.stringify(`datasets/${name}`)}
[optim]
lr = ${settings.learning_rate}
[deployment]
type = "single_node"
num_train_gpus = 1
gpus_per_node = 1
`);
  }
  return save({ id: name, where, dataset, base_model, examples: examples.length, settings, created: new Date().toISOString(), status: 'prepared', provider_run: null, finished: null, error: null });
}

/** The question to the person before anything starts. */
export async function question(id: string): Promise<string> {
  const it = getRun(id);
  if (it.where === 'mac') { return `Train "${id}" on this Mac? It learns from ${it.examples} examples from ${it.dataset}. ${macQuestion(readFileSync(file(id, 'dataset/train.jsonl'), 'utf8').length, (it.settings.max_steps * it.settings.batch_size) / it.examples)}`; }
  if (it.where !== 'prime') {
    const todo = await planOf(it);
    writeJson(file(id, 'settings.json'), todo);
    return `Start training "${id}" at ${nameOf(it.where)}? It sends ${it.examples} examples from ${it.dataset}${it.where === 'together' ? '' : ' and its test rows'}, ${hostedQuestion(it.where, todo)}`;
  }
  return `Start training "${id}" at Prime Intellect? It uploads ${it.examples} examples from ${it.dataset}, trains ${it.base_model} for ${it.settings.max_steps} steps and costs ${await price()}.`;
}
async function planOf(it: Run) {
  if (!isHost(it.where)) { throw new Error('This training needs no such plan.'); }
  const gone = missingThere();
  if (gone !== null) { throw new Error(gone); }
  const text = (name: string) => readJsonl(file(it.id, name), exampleShape), length = (all: ReturnType<typeof text>) => all.reduce((sum, e) => sum + e.messages.reduce((n, m) => n + m.content.length, 0), 0);
  const train = text('dataset/train.jsonl'), tests = text('test.jsonl');
  return plan(it.where, it.id, it.base_model, { examples: train.length, characters: length(train), tests: tests.length, testCharacters: length(tests), settings: it.settings });
}
async function price(): Promise<string> {
  const { onDemand = [] } = answerOf(gpus, await must('train', 'gpus', '-o', 'json'));
  const best = onDemand.filter((g) => !g.atCapacity).sort((a, b) => a.pricePerGpuHour - b.pricePerGpuHour)[0];
  return best ? `from $${best.pricePerGpuHour.toFixed(2)} per GPU hour (${best.gpuType})` : 'no price available now';
}
export async function start(id: string): Promise<Run> {
  const it = getRun(id);
  if (it.status !== 'prepared') { throw new Error(`"${id}" was started already.`); }
  if (it.where === 'mac') {
    if (everyone(listRuns).flat().some((r) => r.where === 'mac' && r.status === 'running')) { throw new Error('Another model is training on this Mac now. One at a time.'); }
    return save({ ...it, status: 'running', provider_run: String(startMac(file(id, ''))) });
  }
  if (it.where !== 'prime') { return save({ ...it, status: 'running', provider_run: String(startThere(it.where, file(id, ''), hostKey(it.where))) }); }
  const volume = `groundwork-${id}`;
  await must('volumes', 'create', volume, '--size', '100Gi', '--no-warm');
  await must('volumes', 'put', volume, file(id, 'dataset'), `datasets/${id}`);
  await must('train', 'validate', file(id, 'config.toml'));
  const answer = answerOf(anObject, await must('train', file(id, 'config.toml'), '--volume', volume, '--yes', '-o', 'json'));
  const provider_run = stringIn(answer, 'runId') ?? stringIn(answer, 'id') ?? stringIn(answer['run'], 'id');
  if (provider_run === undefined) { throw new Error('Prime Intellect named no run. Look at its dashboard before you try again: a run may be going.'); }
  return save({ ...it, status: 'running', provider_run });
}
const hostKey = (where: Host): string => {
  const found = keyOf(where);
  if (found === null) { throw new Error(`${nameOf(where)} is not connected.`); }
  return found;
};
export async function refresh(): Promise<void> {
  // A job that lost our process is watched again. It is not started anew: hosted.py finds its number.
  for (const it of listRuns()) { if (it.where === 'together' && it.status === 'running' && connected('together') && !alive(file(it.id, ''), Number(it.provider_run))) { save({ ...it, provider_run: String(startThere('together', file(it.id, ''), hostKey('together'))) }); } }
  if (!connected('prime')) { return; }
  for (const it of listRuns().filter((r) => r.where === 'prime' && r.status === 'running')) {
    const { status } = answerOf(state, await must('train', 'get', it.provider_run ?? '', '-o', 'json')).run;
    if (status === 'COMPLETED') { save({ ...it, status: 'trained', finished: new Date().toISOString() }); }
    else if (status === 'FAILED' || status === 'STOPPED') { save({ ...it, status: 'failed', finished: new Date().toISOString(), error: `Prime Intellect says ${status.toLowerCase()}.` }); }
  }
}
