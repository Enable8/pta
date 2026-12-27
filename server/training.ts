import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { arr, bool, compile, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { readRows } from './datasets.ts';
import { DATA, folders, readJson, readJsonl, safeName, toJsonl, write, writeJson } from './files.ts';
import { keyOf } from './providers.ts';
import { MODEL, MOST_TESTS, REVISION, alive, answers, ask as askMac, logOf, missing, progressOf, question as macQuestion, start as startMac, stop as stopMac, testsOf } from './mac.ts';
import { run } from './run.ts';
import { anObject, open, read, runShape, stringIn } from './shapes.ts';
import type { Answer, Row, Run, RunDetails, Settings } from './shapes.ts';

/** On this Mac (mac.ts), or at Prime Intellect. */
export type Where = Run['where'];
/*
 * Training at Prime Intellect through its own CLI. The commands follow its documentation and the help of version 0.36.1.
 * They were never run against a real account.
 */
const HOME = join(DATA, 'runs');
const file = (id: string, name: string) => join(HOME, safeName(id), name);
const key = () => keyOf('prime');
export const connected = (where: Where): boolean => (where === 'mac' ? missing() === null : key() !== null);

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
  if (!found) { throw new Error(`There is no prepared training "${id}".`); }
  if (found.where !== 'mac' || found.status !== 'running') { return found; }
  // Whether it lives is asked first: a run that ends in between has written its last file by then.
  const lives = alive(file(id, ''), Number(found.provider_run)), finished = new Date().toISOString();
  if (lives) { return found; }
  return save(testsOf(file(id, '')) ? { ...found, status: 'trained', finished } : { ...found, status: 'failed', finished, error: logOf(file(id, '')) || 'It ended without a word.' });
};
/** For the page: how far a run is, and what came out. */
export const detailsOf = (id: string): RunDetails => { const it = getRun(id); return { ...it, ...(it.where === 'mac' ? { progress: progressOf(file(id, '')), tests: testsOf(file(id, '')) } : { progress: null, tests: null }) }; };
export function stop(id: string): void {
  const it = getRun(id);
  if (it.where !== 'mac' || it.status !== 'running') { throw new Error('Only a training that runs on this Mac can be stopped here.'); }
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
export const listRuns = (): Array<Run> => folders(HOME).filter((id) => existsSync(file(id, 'run.json'))).map(getRun);
export const trainedModels = (): Array<Run> => listRuns().filter((r) => r.status === 'trained').sort((a, b) => (b.finished ?? '').localeCompare(a.finished ?? ''));
const save = (next: Run): Run => { writeJson(file(next.id, 'run.json'), next); return next; };

const textIn = (row: Row, column: string): string => {
  const value = row[column];
  if (value === undefined || value === null || value === '') { throw new Error(`Row ${row.id} has no "${column}".`); }
  return typeof value === 'string' ? value : JSON.stringify(value);
};
export interface Order { name: string; where: Where; dataset: string; base_model: string; prompt_column: string; answer_column: string; system_prompt?: string | undefined; settings: Settings }
export function prepare({ name, where, dataset, base_model: wished, prompt_column, answer_column, system_prompt, settings }: Order): Run {
  if (existsSync(file(name, 'run.json'))) { throw new Error(`A training "${name}" exists already. Choose another name.`); }
  const base_model = where === 'mac' ? MODEL : wished;
  if (!/^[\w.-]+\/[\w.-]+$/.test(base_model)) { throw new Error('Name the base model as on Hugging Face: owner/model.'); }
  const rows = readRows(dataset);
  const train = rows.filter((row) => row['split'] !== 'test');
  if (!train.length) { throw new Error('There is no row to train on.'); }
  const system = system_prompt ? [{ role: 'system', content: system_prompt }] : [];
  const exampleOf = (row: Row) => ({ messages: [...system, { role: 'user', content: textIn(row, prompt_column) }, { role: 'assistant', content: textIn(row, answer_column) }] });
  const examples = train.map(exampleOf);
  write(file(name, 'dataset/train.jsonl'), toJsonl(examples));
  if (where === 'mac') {
    write(file(name, 'test.jsonl'), toJsonl(rows.filter((row) => row['split'] === 'test').slice(0, MOST_TESTS).map(exampleOf)));
    writeJson(file(name, 'settings.json'), { model: MODEL, revision: REVISION, system, ...settings });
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
  return `Start training "${id}" at Prime Intellect? It uploads ${it.examples} examples from ${it.dataset}, trains ${it.base_model} for ${it.settings.max_steps} steps and costs ${await price()}.`;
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
    const other = listRuns().find((r) => r.where === 'mac' && r.status === 'running');
    if (other) { throw new Error(`"${other.id}" is training on this Mac now. One at a time.`); }
    return save({ ...it, status: 'running', provider_run: String(startMac(file(id, ''))) });
  }
  const volume = `groundwork-${id}`;
  await must('volumes', 'create', volume, '--size', '100Gi', '--no-warm');
  await must('volumes', 'put', volume, file(id, 'dataset'), `datasets/${id}`);
  await must('train', 'validate', file(id, 'config.toml'));
  const answer = answerOf(anObject, await must('train', file(id, 'config.toml'), '--volume', volume, '--yes', '-o', 'json'));
  const provider_run = stringIn(answer, 'runId') ?? stringIn(answer, 'id') ?? stringIn(answer['run'], 'id');
  if (provider_run === undefined) { throw new Error('Prime Intellect named no run. Look at its dashboard before you try again: a run may be going.'); }
  return save({ ...it, status: 'running', provider_run });
}
export async function refresh(): Promise<void> {
  if (!connected('prime')) { return; }
  for (const it of listRuns().filter((r) => r.where === 'prime' && r.status === 'running')) {
    const { status } = answerOf(state, await must('train', 'get', it.provider_run ?? '', '-o', 'json')).run;
    if (status === 'COMPLETED') { save({ ...it, status: 'trained', finished: new Date().toISOString() }); }
    else if (status === 'FAILED' || status === 'STOPPED') { save({ ...it, status: 'failed', finished: new Date().toISOString(), error: `Prime Intellect says ${status.toLowerCase()}.` }); }
  }
}
