import { execFileSync, spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { Validator } from '@earendil-works/pi-schema';
import { DATA, ROOT, readJson } from './files.ts';
import { answerShape, progressShape, read, testsShape, timedShape } from './shapes.ts';
import type { Answer } from './shapes.ts';

/** Training on this Mac. The work is done by mac.py in a process of its own, which goes on when the server stops. */
export const possible = process.platform === 'darwin' && process.arch === 'arm64';
/** What is missing before this computer can train. Null: nothing. */
export const missing = (): string | null => (!possible ? 'Needs a Mac with an Apple chip' : (process.env.PATH ?? '').split(delimiter).some((p) => existsSync(join(p, 'uv'))) ? null : 'Needs uv: docs.astral.sh/uv');
export const MODEL = 'mlx-community/Qwen3-4B-Instruct-2507-4bit', REVISION = '50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b';
export const MOST_TESTS = 50, NEEDS = ['mlx-lm==0.32.2'];

const HOME = join(DATA, 'models');
const downloaded = () => existsSync(join(HOME, 'hub', `models--${MODEL.replace('/', '--')}`, 'snapshots', REVISION));
const { PATH = '', HOME: USER = '' } = process.env, env = { PATH, HOME: USER, HF_HOME: HOME, HF_HUB_DISABLE_TELEMETRY: '1' };
const args = (...rest: Array<string>) => ['run', '--no-project', '--python', '3.12', ...NEEDS.flatMap((n) => ['--with', n]), 'python', join(ROOT, 'server/mac.py'), ...rest];

export const progressOf = (folder: string) => readJson(join(folder, 'progress.json'), progressShape);
export const testsOf = (folder: string) => readJson(join(folder, 'tests.json'), testsShape);
export const logOf = (folder: string): string => { try { return readFileSync(join(folder, 'log.txt'), 'utf8').trim().split('\n').at(-1)?.slice(0, 500) ?? ''; } catch { return ''; } };
/** The number of a process can be given to another one later, so its command has to name this folder. */
export function alive(folder: string, pid: number): boolean {
  try { return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).includes(folder); } catch { return false; }
}
/** Judged by one measurement on an M4 Pro: about 250 tokens a second. */
export const question = (characters: number, passes: number): string => {
  const minutes = Math.max(2, Math.ceil((characters / 4 / 250 / 60) * passes));
  return `It costs nothing and no record leaves this computer. It takes very roughly ${minutes < 90 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`} and about 6 GB of memory, so the Mac will be slower.${downloaded() ? '' : ' First it downloads the open model, 2.3 GB.'}`;
};
export function start(folder: string): number {
  const log = openSync(join(folder, 'log.txt'), 'w');
  const child = spawn('uv', args('train', folder), { env, detached: true, stdio: ['ignore', log, log] });
  child.on('error', () => undefined);
  closeSync(log);
  child.unref();
  if (!child.pid) { throw new Error('uv is not installed. It runs the training: https://docs.astral.sh/uv'); }
  return child.pid;
}
export function stop(folder: string, pid: number): void { if (alive(folder, pid)) { process.kill(-pid); } }

let asking: Promise<unknown> = Promise.resolve();
/** One at a time: each loads the model anew, and gives the memory back afterwards. */
function talk<T>(what: 'ask' | 'score', folder: string, text: string, shape: Validator<T>, minutes: number): Promise<T> {
  const answer = asking.then(() => new Promise<T>((done, fail) => {
    const child = spawn('uv', args(what, folder), { env, timeout: minutes * 60_000, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', problem = '';
    child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { problem += d; });
    child.on('error', fail);
    child.on('close', (code) => {
      if (code !== 0) { fail(new Error(problem.trim().split('\n').at(-1) || 'The model did not answer.')); return; }
      let said: T;
      try { said = read(shape, JSON.parse(out.trim().split('\n').at(-1) ?? ''), 'The answer of the model'); } catch (error) { fail(error); return; }
      done(said);
    });
    child.stdin.end(text);
  }));
  asking = answer.catch(() => undefined);
  return answer;
}
export const ask = (folder: string, text: string): Promise<Answer> => talk('ask', folder, text, answerShape, 3);
export type Conversation = ReadonlyArray<{ role: 'user' | 'assistant'; content: string }>;
/** What the model says next in each conversation, with the time it took. */
export const answers = (folder: string, conversations: ReadonlyArray<Conversation>) => talk('score', folder, JSON.stringify(conversations), timedShape, 60);
