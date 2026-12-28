import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { arr, compile, obj, str } from '@earendil-works/pi-schema';
import { ROOT, readJson } from './files.ts';
import { open, read } from './shapes.ts';
import type { Run, Settings } from './shapes.ts';

/** Training at Fireworks, Tinker and Together. The work is done by hosted.py in a process of its own, which goes on when the server stops. */
export type Host = Exclude<Run['where'], 'mac' | 'prime'>;
export const HOSTS: Readonly<Record<Host, { name: string; env: string }>> = {
  fireworks: { name: 'Fireworks', env: 'FIREWORKS_API_KEY' }, tinker: { name: 'Tinker', env: 'TINKER_API_KEY' }, together: { name: 'Together AI', env: 'TOGETHER_API_KEY' },
};
export const isHost = (where: string): where is Host => where in HOSTS;

/** Dollars per million tokens. `least` is what a job costs at least. `id`: how the provider calls it, when that differs. */
interface Model { model: string; id?: string; train: number; prefill: number; sample: number; least?: number }
const fireworks = (model: string, id: string, prefill: number, sample: number, train: number): Model => ({ model, id: `accounts/fireworks/models/${id}`, prefill, sample, train });
const together = (model: string, train: number): Model => ({ model, train, prefill: 0, sample: 0, least: 4 });
/** Read on their pages on 28 December 2026. The two free ones run on spare capacity, one training at a time. */
const LISTS: Readonly<Record<Exclude<Host, 'tinker'>, ReadonlyArray<Model>>> = {
  fireworks: [
    fireworks('thinkingmachines/Inkling-2-Small', 'inkling-2-small', 0, 0, 0), fireworks('zai-org/GLM-5.3-Flash', 'glm-5p3-flash', 0, 0, 0),
    fireworks('Qwen/Qwen4-35B-A3B', 'qwen4-35b-a3b', 0.12, 0.96, 0.65), fireworks('Qwen/Qwen3.6-35B-A3B', 'qwen3p6-35b-a3b', 0.45, 1.335, 2.14), fireworks('Qwen/Qwen3.8-27B', 'qwen3p8-27b', 1.86, 5.595, 4.103),
  ],
  together: [
    together('Qwen/Qwen3.5-4B', 0.34), together('Qwen/Qwen3.5-9B', 0.34), together('Qwen/Qwen3.5-27B', 1.05), together('Qwen/Qwen3.5-35B-A3B', 1.05), together('Qwen/Qwen3.6-27B', 1.05),
    together('Qwen/Qwen3.6-35B-A3B', 1.05), together('Qwen/Qwen3.8-27B', 1.05), together('google/gemma-4-26B-A4B-it', 1.05), together('google/gemma-4-31B-it', 1.05),
  ],
};
const tinkerList = compile(arr(obj({ tinker_id: str(), type: str(), prefill: str(), sample: str(), train: str() }, open)));
const dollars = (text: string): number => { const n = Number(text.replace('$', '')); if (!text.startsWith('$') || Number.isNaN(n)) { throw new Error(`Tinker names a price that cannot be read: ${text}`); } return n; };
/** The models that can be trained from here. Tinker changes its list often, so that one is read anew. */
export async function modelsAt(where: Host): Promise<ReadonlyArray<Model>> {
  if (where !== 'tinker') { return LISTS[where]; }
  const response = await fetch('https://tinker-docs.thinkingmachines.ai/tinker/models.json', { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) { throw new Error(`The price list of Tinker answered with ${response.status}.`); }
  return read(tinkerList, await response.json(), 'The price list of Tinker').filter((m) => m.type !== 'Base').map((m) => ({ model: m.tinker_id, train: dollars(m.train), prefill: dollars(m.prefill), sample: dollars(m.sample) }));
}

/** The longest answer to a test row, in tokens. */
const ANSWER = 1000;
export interface Size { examples: number; characters: number; tests: number; testCharacters: number; settings: Settings }
/** What hosted.py gets, with the most it may cost. It counts the tokens exactly and does not start above that. */
export async function plan(where: Host, name: string, base: string, { examples, characters, tests, testCharacters, settings }: Size) {
  const all = await modelsAt(where), it = all.find((m) => m.model === base);
  if (!it) { throw new Error(`${HOSTS[where].name} cannot train "${base}" from here. It can train: ${all.map((m) => m.model).join(', ')}.`); }
  const { max_steps, batch_size, seq_len } = settings, epochs = Math.max(1, Math.round((max_steps * batch_size) / examples));
  // Together counts every row as long as the longest allowed. Elsewhere 3 characters per token, and room for what a chat adds, is on the safe side.
  const tokens = where === 'together' ? examples * epochs * seq_len : (characters / 3 / examples + 60) * (Math.ceil((max_steps * batch_size) / examples) * examples);
  const asked = 2 * ((testCharacters / 3 + 60 * tests) * it.prefill + tests * ANSWER * it.sample);
  const most = Math.max(it.least ?? 0, Math.ceil((tokens * it.train + asked) / 10_000) / 100);
  return { where, name, model: it.id ?? it.model, chat: base, epochs, answer: ANSWER, price: { train: it.train, prefill: it.prefill, sample: it.sample }, free: it.train === 0, most, ...settings };
}
export function question(where: Host, { most, free, epochs, max_steps, model }: Awaited<ReturnType<typeof plan>>): string {
  const long = where === 'together' ? `${epochs} ${epochs === 1 ? 'pass' : 'passes'}` : `${max_steps} steps`;
  return `trains ${model} for ${long} and costs ${free ? 'nothing: this model is free there' : `at most $${most.toFixed(2)}`}.${where === 'together' ? '' : ' This computer has to stay awake until it is done.'}`;
}

export const missing = (): string | null => ((process.env.PATH ?? '').split(delimiter).some((p) => existsSync(join(p, 'uv'))) ? null : 'Training there needs uv: docs.astral.sh/uv');
const NEEDS: Readonly<Record<Host, ReadonlyArray<string>>> = {
  fireworks: ['fireworks-ai[training]==1.2.49', 'tinker-cookbook==0.8.5', 'tinker==0.43.0'], tinker: ['tinker-cookbook==0.8.5', 'tinker==0.43.0'], together: ['together==3.7.0'],
};
export function start(where: Host, folder: string, key: string): number {
  const { PATH = '', HOME = '' } = process.env, log = openSync(join(folder, 'log.txt'), 'w');
  const child = spawn('uv', ['run', '--no-project', '--python', '3.12', ...NEEDS[where].flatMap((n) => ['--with', n]), 'python', join(ROOT, 'server/hosted.py'), folder], {
    env: { PATH, HOME, HF_HUB_DISABLE_TELEMETRY: '1', [HOSTS[where].env]: key }, detached: true, stdio: ['ignore', log, log],
  });
  child.on('error', () => undefined);
  closeSync(log);
  child.unref();
  if (!child.pid) { throw new Error('uv is not installed. It runs the training: https://docs.astral.sh/uv'); }
  return child.pid;
}
const made = compile(obj({ model: str() }, open));
/** The name of the trained model there, once it is done. */
export const modelOf = (folder: string): string | null => readJson(join(folder, 'model.json'), made)?.model ?? null;
/** A job at Together goes on when our process ends. */
export const goesOn = (folder: string): boolean => existsSync(join(folder, 'job.json'));
