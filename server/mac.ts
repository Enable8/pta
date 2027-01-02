import { execFileSync, spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';
import { compile, map, num, obj, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { DATA, ROOT, readJson, writeJson } from './files.ts';
import {
  answerShape,
  messageOf,
  oddsShape,
  open,
  progressShape,
  read,
  replyShape,
  testsShape,
  timedShape,
} from './shapes.ts';
import type { Answer, Prompt, Reply } from './shapes.ts';

/** Training on this Mac. The work is done by mac.py in a process of its own, which goes on when the server stops. */
export const possible = process.platform === 'darwin' && process.arch === 'arm64';
/** What is missing before this computer can train. Null: nothing. */
export const missing = (): string | null =>
  !possible
    ? 'Needs a Mac with an Apple chip'
    : (process.env.PATH ?? '').split(delimiter).some((p) => existsSync(join(p, 'uv')))
      ? null
      : 'Needs uv: docs.astral.sh/uv';
/** The open models that can be trained here, each in the one version that was tried. `gb` is its download, `speed` the tokens a second, `run` the GB on the graphics chip while it answers a text of 4,000 tokens, and `memory` those that a training took, measured on an M4 Pro. One with `on` is a decision model: an add-on to that open model, which picks one of the answers it is given and says how likely each is. */
interface Part {
  id: string;
  revision: string;
}
export const MODELS: ReadonlyArray<
  Part & { name: string; on?: Part; gb: number; speed: number; run: number; memory: number }
> = [
  {
    name: 'Qwen3 4B',
    id: 'mlx-community/Qwen3-4B-Instruct-2507-4bit',
    revision: '50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b',
    gb: 2.3,
    speed: 250,
    run: 3.7,
    memory: 6,
  },
  {
    name: 'Qwen3.5 4B',
    id: 'mlx-community/Qwen3.5-4B-4bit',
    revision: '0e7ffd5c629ef7719d4cbc04069232580bfa9d9c',
    gb: 3,
    speed: 230,
    run: 4.6,
    memory: 13,
  },
  {
    name: 'Gemma 4 E4B',
    id: 'mlx-community/gemma-4-e4b-it-4bit',
    revision: '475b9088d29754a3379866cf5aeb6b41acd313c2',
    gb: 5.2,
    speed: 170,
    run: 5.2,
    memory: 12,
  },
  {
    name: 'Gemma 4 E2B',
    id: 'mlx-community/gemma-4-e2b-it-4bit',
    revision: '238767527555cb75a05732a84dff5d6ba0dd6809',
    gb: 3.6,
    speed: 360,
    run: 3.6,
    memory: 10,
  },
  {
    name: 'Ministral 3 3B',
    id: 'mlx-community/Ministral-3-3B-Instruct-2512-4bit',
    revision: 'a962dcb09eee4169c890e544c9eb938f1113fdee',
    gb: 2.8,
    speed: 255,
    run: 3.2,
    memory: 6,
  },
  {
    name: 'Granite 4.1 3B',
    id: 'mlx-community/granite-4.1-3b-4bit',
    revision: 'b1b476b5a17c46b7d6cd663b4a8ed44b66720aef',
    gb: 2.1,
    speed: 310,
    run: 3.4,
    memory: 6,
  },
  {
    name: 'Kev 4B',
    id: 'jaredpalmer/kev-4b',
    revision: '6cfce5c2fa4b4bd64026336ab649c5ca78857d52',
    on: { id: 'Xylolabs/Qwen3.5-4B-Base-MLX-4bit', revision: '38a4a877f01ea3969619a4ad39eeee045729602d' },
    gb: 2.7,
    speed: 150,
    run: 3.7,
    memory: 14,
  },
  {
    name: 'Kev 0.8B',
    id: 'jaredpalmer/kev-0.8b',
    revision: 'bf75a6a8848ea6960ff2ed108d9ed44c2941174f',
    on: { id: 'Qwen/Qwen3.5-0.8B-Base', revision: 'dc7cdfe2ee4154fa7e30f5b51ca41bfa40174e68' },
    gb: 1.8,
    speed: 700,
    run: 2.6,
    memory: 8,
  },
];
/** What has to be downloaded for a model, the small part first. */
export const partsOf = ({ id, revision, on }: Part & { on?: Part }): Array<Part> => [
  { id, revision },
  ...(on ? [on] : []),
];
/** What the settings of mac.py say about a model. `answers`: what a decision model chooses from. */
const named = ({ id, revision, on }: Part & { on?: Part }, answers?: ReadonlyArray<string>) => ({
  model: id,
  revision,
  ...(on ? { on, answers: answers ?? [] } : null),
});
export const settingsOf = (model: string, answers?: ReadonlyArray<string>) => named(modelHere(model), answers);
export function modelHere(id: string) {
  const it = MODELS.find((m) => m.id === id);
  if (!it) {
    throw new Error(`This Mac cannot train "${id}". It trains ${MODELS.map((m) => m.id).join(', ')}.`);
  }
  return it;
}
export const MOST_TESTS = 50,
  NEEDS = ['mlx-lm==0.32.2', 'mlx==0.33.0'];

export const HOME = join(DATA, 'models'),
  hubFolder = (id: string): string => join(HOME, 'hub', `models--${id.replace('/', '--')}`);
const weightsShape = compile(obj({ weight_map: map(str()) }, open));
/** Whether the whole open model lies on this Mac already. Its folder is there as soon as the first small file is. */
export const downloaded = (it: Part & { on?: Part }): boolean =>
  partsOf(it).every((part) => hasPart(part, part.id !== it.on?.id && it.on !== undefined));
export function hasPart({ id, revision }: Part, addOn: boolean): boolean {
  const at = join(hubFolder(id), 'snapshots', revision);
  if (addOn) {
    return ['adapter_config.json', 'head.pt', 'adapter_model.safetensors'].every((f) => existsSync(join(at, f)));
  }
  const parts = existsSync(at)
    ? readJson(join(at, 'model.safetensors.index.json'), weightsShape)?.weight_map
    : undefined;
  return ['config.json', 'tokenizer.json', ...(parts ? new Set(Object.values(parts)) : ['model.safetensors'])].every(
    (f) => existsSync(join(at, f)),
  );
}
const { PATH = '', HOME: USER = '' } = process.env;
export const env = { PATH, HOME: USER, HF_HOME: HOME, HF_HUB_DISABLE_TELEMETRY: '1' };
/** What uv is told to run a program with the packages that are needed here. */
export const withPackages = (...program: Array<string>) => [
  'run',
  '--no-project',
  '--python',
  '3.12',
  ...NEEDS.flatMap((n) => ['--with', n]),
  ...program,
];
const args = (...rest: Array<string>) => withPackages('python', join(ROOT, 'server/mac.py'), ...rest);

export const progressOf = (folder: string) => readJson(join(folder, 'progress.json'), progressShape);
export const testsOf = (folder: string) => readJson(join(folder, 'tests.json'), testsShape);
export const logOf = (folder: string): string => {
  try {
    return readFileSync(join(folder, 'log.txt'), 'utf8').trim().split('\n').at(-1)?.slice(0, 500) ?? '';
  } catch {
    return '';
  }
};
/** The number of a process can be given to another one later, so its command has to name this folder. */
export function alive(folder: string, pid: number): boolean {
  try {
    return execFileSync('ps', ['-p', String(pid), '-o', 'command='], { encoding: 'utf8' }).includes(folder);
  } catch {
    return false;
  }
}
/** Tokens a second while a model writes several answers at once. Measured with Qwen3 4B. */
const WRITES = 200;
/** `writes`: the tokens it writes itself before it learns. `away`: graders elsewhere read them, and what that costs and sends is said apart. */
export const question = (model: string, characters: number, passes: number, writes = 0, away = false): string => {
  const it = modelHere(model),
    { gb, speed, memory } = it,
    minutes = Math.max(2, Math.ceil((characters / 4 / speed / 60) * passes + writes / WRITES / 60));
  return `${away ? 'The training itself costs nothing and runs on this computer.' : 'It costs nothing and no record leaves this computer.'} It takes very roughly ${minutes < 90 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`} and about ${memory} GB of memory, so the Mac will be slower.${downloaded(it) ? '' : ` First it downloads the open model, ${gb} GB.`}`;
};
/** `practice`: rl or agent_rl. That is the loop of hosted.py, which asks this Mac through mackit.py. */
export function start(folder: string, practice = false): number {
  release();
  const log = openSync(join(folder, 'log.txt'), 'w');
  const child = spawn(
    'uv',
    practice ? withPackages('python', join(ROOT, 'server/hosted.py'), 'train', folder) : args('train', folder),
    { env, detached: true, stdio: ['ignore', log, log] },
  );
  child.on('error', () => undefined);
  closeSync(log);
  child.unref();
  if (!child.pid) {
    throw new Error('uv is not installed. It runs the training: https://docs.astral.sh/uv');
  }
  return child.pid;
}
export function stop(folder: string, pid: number): void {
  if (alive(folder, pid)) {
    process.kill(-pid);
  }
}

let asking: Promise<unknown> = Promise.resolve(),
  waiting = 0;
/** One at a time. */
function next<T>(work: () => Promise<T>): Promise<T> {
  waiting++;
  const answer = asking.then(work).finally(() => {
    waiting--;
  });
  asking = answer.catch(() => undefined);
  return answer;
}
/** Whether a model on this Mac is loading or answering. */
export const answering = (): boolean => waiting > 0;
/** Loads the model anew, and gives the memory back afterwards. */
function talk<T>(what: 'score', folder: string, text: string, shape: Validator<T>, minutes: number): Promise<T> {
  return next(
    () =>
      new Promise<T>((done, fail) => {
        release();
        const child = spawn('uv', args(what, folder), {
          env,
          timeout: minutes * 60_000,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        let out = '',
          problem = '';
        child.stdout.on('data', (d) => {
          out += d;
        });
        child.stderr.on('data', (d) => {
          problem += d;
        });
        child.on('error', fail);
        child.on('close', (code) => {
          if (code !== 0) {
            fail(new Error(problem.trim().split('\n').at(-1) || 'The model did not answer.'));
            return;
          }
          let said: T;
          try {
            said = read(shape, JSON.parse(out.trim().split('\n').at(-1) ?? ''), 'The answer of the model');
          } catch (error) {
            fail(error);
            return;
          }
          done(said);
        });
        child.stdin.end(text);
      }),
  );
}

/** The model that is being tried. It stays in memory between questions, because loading takes far longer than answering. */
type Use = 'ask' | 'chat' | 'odds';
type Loaded = {
  folder: string;
  use: Use;
  child: ChildProcessWithoutNullStreams;
  problem: string;
  over: boolean;
  /** Bytes on the graphics chip, once it is there. */ gpu: number | null;
  up: Promise<void>;
  /** The person loaded it, and it stays until they unload it or the room is needed. */ stays: boolean;
  idle?: NodeJS.Timeout;
  heard?: ((line: string | null) => void) | undefined;
};
let loaded: Loaded | null = null;
const IDLE = 3 * 60_000;
/** It ends by itself when nothing more can come, after what it is answering now. */
export function release(): void {
  const it = loaded;
  loaded = null;
  if (it) {
    clearTimeout(it.idle);
    it.child.stdin.end();
  }
}
function rest(it: Loaded): void {
  clearTimeout(it.idle);
  if (it.stays) {
    return;
  }
  it.idle = setTimeout(() => {
    if (loaded === it) {
      release();
    }
  }, IDLE).unref();
}
const gpuShape = compile(obj({ gpu: num() })),
  pieceShape = compile(obj({ piece: str() }));
/** Loads the model, if it is not there already. */
export function ready(folder: string, use: Use = 'ask'): Loaded {
  if (loaded?.folder === folder && loaded.use === use && !loaded.over) {
    rest(loaded);
    return loaded;
  }
  release();
  const child = spawn('uv', args(use, folder), { env, stdio: ['pipe', 'pipe', 'pipe'] }),
    { promise: up, resolve: isUp } = Promise.withResolvers<void>(),
    it: Loaded = { folder, use, child, problem: '', over: false, gpu: null, up, stays: false };
  const end = () => {
    it.over = true;
    isUp();
    it.heard?.(null);
  };
  createInterface({ input: child.stdout }).on('line', (line) => {
    if (line.startsWith('{"gpu"')) {
      it.gpu = read(gpuShape, JSON.parse(line), 'What the model takes').gpu;
      isUp();
    } else if (line.startsWith('{')) {
      it.heard?.(line);
    }
  });
  child.stderr.on('data', (d) => {
    it.problem = (it.problem + d).slice(-4000);
  });
  child.stdin.on('error', () => undefined);
  child.on('error', (error) => {
    it.problem = messageOf(error);
    end();
  });
  child.on('close', end);
  loaded = it;
  rest(it);
  return it;
}
/** `gone`: whoever asked no longer waits. Loading the model anew is quicker than letting it write to the end. */
const turn = <T>(
  folder: string,
  use: Use,
  said: unknown,
  shape: Validator<T>,
  minutes: number,
  heard?: (piece: string) => void,
  gone?: AbortSignal,
): Promise<T> =>
  next(async () => {
    gone?.throwIfAborted();
    const it = ready(folder, use),
      kill = () => {
        it.child.kill();
      },
      late = setTimeout(kill, minutes * 60_000);
    clearTimeout(it.idle);
    gone?.addEventListener('abort', kill);
    try {
      const line = await new Promise<string | null>((done) => {
        it.heard = (text) => {
          if (heard && text?.startsWith('{"piece"')) {
            heard(read(pieceShape, JSON.parse(text), 'A piece of the answer').piece);
          } else {
            done(text);
          }
        };
        it.child.stdin.write(`${JSON.stringify(said)}\n`);
      });
      if (line === null) {
        throw new Error(it.problem.trim().split('\n').at(-1) || 'The model did not answer.');
      }
      return read(shape, JSON.parse(line), 'The answer of the model');
    } finally {
      clearTimeout(late);
      gone?.removeEventListener('abort', kill);
      it.heard = undefined;
      if (loaded === it) {
        rest(it);
      }
    }
  });
export const ask = (folder: string, text: string): Promise<Answer> => turn(folder, 'ask', text, answerShape, 3);
const openShape = compile(obj({ model: str() }, open));
/** The open model that is on the graphics chip now, also when a model trained from it is asked. */
export const onGpu = (): { model: string; gpu: number | null } | null => {
  const model = loaded && !loaded.over ? readJson(join(loaded.folder, 'settings.json'), openShape)?.model : undefined;
  return model === undefined ? null : { model, gpu: loaded?.gpu ?? null };
};
/** The folder that stands for an open model as it is. */
function openFolder(model: string): string {
  const folder = join(HOME, 'open', model.replace('/', '--'));
  mkdirSync(folder, { recursive: true });
  writeJson(join(folder, 'settings.json'), { ...settingsOf(model), system: [] });
  return folder;
}
export interface Asked {
  text: string;
  question: string;
  answers: ReadonlyArray<string>;
}
/** How likely a decision model finds each answer to a question about a text. `folder`: that of a run. */
export const oddsIn = async (folder: string, asked: Asked): Promise<Record<string, number>> =>
  (await turn(folder, 'odds', asked, oddsShape, 3)).odds;
export const odds = (model: string, asked: Asked): Promise<Record<string, number>> => oddsIn(openFolder(model), asked);
/** Takes an open model onto the graphics chip and leaves it there. */
export const load = (model: string): Promise<void> =>
  next(async () => {
    const it = ready(openFolder(model), modelHere(model).on ? 'odds' : 'chat'),
      late = setTimeout(() => {
        it.child.kill();
      }, 5 * 60_000);
    it.stays = true;
    clearTimeout(it.idle);
    await it.up;
    clearTimeout(late);
    if (it.over) {
      if (loaded === it) {
        loaded = null;
      }
      throw new Error(it.problem.trim().split('\n').at(-1) || 'The model could not be loaded.');
    }
  });
export type Conversation = ReadonlyArray<{ role: 'user' | 'assistant'; content: string }>;
/** What the model says next in each conversation, with the time it took. */
export const answers = (folder: string, conversations: ReadonlyArray<Conversation>) =>
  talk('score', folder, JSON.stringify(conversations), timedShape, 60);
const saidShape = compile(obj({ said: str() }));
/** What the model says next in one conversation. It stays loaded for the next one. Shorter than the 10 minutes that solver.py waits. */
export const goOn = async (folder: string, conversation: Conversation): Promise<string> =>
  (await turn(folder, 'chat', conversation, saidShape, 9)).said;
/** What the model answers another app, piece by piece while it writes. */
export const reply = (
  folder: string,
  asked: Prompt,
  heard: (piece: string) => void,
  gone: AbortSignal,
): Promise<Reply> => turn(folder, 'chat', asked, replyShape, 9, heard, gone);
/** A folder as that of a run, for an open model as it is before any training. `system` is said to it before each conversation. */
export async function withBase<T>(
  model: string,
  system: string,
  work: (folder: string) => Promise<T>,
  answers?: ReadonlyArray<string>,
): Promise<T> {
  const folder = mkdtempSync(join(tmpdir(), 'pta-'));
  try {
    writeJson(join(folder, 'settings.json'), {
      ...settingsOf(model, answers),
      system: system ? [{ role: 'system', content: system }] : [],
    });
    return await work(folder);
  } finally {
    if (loaded?.folder === folder) {
      release();
    }
    rmSync(folder, { recursive: true, force: true });
  }
}
