import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compile, map, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import { isImported, missingFiles, saveCheck, taskHome } from './datasets.ts';
import { open, read } from './shapes.ts';
import type { Check } from './shapes.ts';

/** Runs a program with only the environment it needs: these programs work on files that a model wrote. */
export function run(
  program: string,
  args: ReadonlyArray<string>,
  {
    env = {},
    minutes = 10,
    signal,
  }: { env?: Record<string, string>; minutes?: number; signal?: AbortSignal | undefined } = {},
): Promise<{ code: number; out: string }> {
  const { PATH = '', HOME = '' } = process.env;
  return new Promise((done) => {
    execFile(
      program,
      [...args],
      {
        env: { PATH, HOME, ...env },
        timeout: minutes * 60_000,
        maxBuffer: 20_000_000,
        ...(signal ? { signal } : null),
      },
      (error, stdout, stderr) =>
        done({
          code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          out: `${stdout}${stderr}${error && typeof error.code !== 'number' ? `\n${error.message}` : ''}`.trim(),
        }),
    );
  });
}

const trialResult = compile(
  obj(
    {
      agent_execution: opt(
        nullable(obj({ started_at: opt(nullable(str())), finished_at: opt(nullable(str())) }, open)),
      ),
      exception_info: opt(nullable(obj({ exception_type: opt(str()), exception_message: opt(nullable(str())) }, open))),
      verifier_result: opt(nullable(obj({ rewards: opt(nullable(map(num()))) }, open))),
    },
    open,
  ),
);
/** The class in solver.py. */
const SOLVER = 'solver:Solver';
interface Trial {
  reward: number | null;
  seconds: number;
  note: string;
}
/** Harbor ends with 0 for a broken task too, so the result file is what counts. */
async function trial(
  task: string,
  agent: string,
  jobs: string,
  signal?: AbortSignal,
  env: Record<string, string> = {},
): Promise<Trial> {
  const name = agent.replace(':', '-'),
    { out } = await run('harbor', ['run', '-p', task, '-a', agent, '--job-name', name, '-o', jobs], {
      env: { HARBOR_TELEMETRY: '0', ...env },
      minutes: 60,
      signal,
    });
  try {
    const job = join(jobs, name),
      folder = readdirSync(job, { withFileTypes: true }).find((e) => e.isDirectory())?.name;
    if (folder === undefined) {
      return { reward: null, seconds: 0, note: out.slice(-3000) };
    }
    const result = read(
      trialResult,
      JSON.parse(readFileSync(join(job, folder, 'result.json'), 'utf8')),
      'The result of Harbor',
    );
    let printed = '';
    try {
      printed = readFileSync(join(job, folder, 'verifier/test-stdout.txt'), 'utf8').slice(-1500);
    } catch {
      /* the tests never ran */
    }
    const reward = result.verifier_result?.rewards?.['reward'] ?? null,
      time = result.agent_execution,
      seconds =
        time?.started_at && time.finished_at ? (Date.parse(time.finished_at) - Date.parse(time.started_at)) / 1000 : 0;
    // A model that ran out of time is still judged by what it left behind.
    const late = agent === SOLVER && reward !== null && result.exception_info?.exception_type === 'AgentTimeoutError';
    if (result.exception_info && !late) {
      return {
        reward: null,
        seconds: 0,
        note: `${result.exception_info.exception_message ?? 'It crashed.'}\n${printed}`.slice(-3000),
      };
    }
    return { reward, seconds, note: printed };
  } catch {
    return { reward: null, seconds: 0, note: out.slice(-3000) };
  }
}

/** Docker runs out of network addresses when a whole team checks at the same time. */
const AT_ONCE = 4,
  queue: Array<() => void> = [];
let checking = 0;
async function inLine<T>(work: () => Promise<T>): Promise<T> {
  // Whoever leaves gives the place to the next one, so it is never free in between.
  if (checking < AT_ONCE) {
    checking++;
  } else {
    await new Promise<void>((go) => {
      queue.push(go);
    });
  }
  try {
    return await work();
  } finally {
    const next = queue.shift();
    if (next) {
      next();
    } else {
      checking--;
    }
  }
}
export const checkTask = (dataset: string, task: string, signal?: AbortSignal): Promise<Check> =>
  inLine(() => checkNow(dataset, task, signal));
/** A task is good when the reference solution earns the full reward and doing nothing does not. */
async function checkNow(dataset: string, task: string, signal?: AbortSignal): Promise<Check> {
  signal?.throwIfAborted();
  const ours = !isImported(dataset, task),
    missing = ours ? missingFiles(dataset, task) : [],
    at = new Date().toISOString();
  if (missing.length) {
    return { passed: false, report: `Missing files: ${missing.join(', ')}`, at };
  }
  const folder = taskHome(dataset, task),
    jobs = mkdtempSync(join(tmpdir(), 'harbor-'));
  try {
    const lint = ours ? await run('harbor', ['lint', folder], { env: { HARBOR_TELEMETRY: '0' }, signal }) : null;
    if (lint && lint.code !== 0) {
      return { passed: false, report: `harbor lint:\n${lint.out.slice(-3000)}`, at };
    }
    // One after the other: both build the same image.
    const oracle = await trial(folder, 'oracle', jobs, signal);
    const nop = oracle.reward === 1 ? await trial(folder, 'nop', jobs, signal) : null;
    signal?.throwIfAborted();
    const passed = oracle.reward === 1 && nop !== null && nop.reward !== null && nop.reward < 1;
    const report = [
      `Reference solution: reward ${oracle.reward ?? 'none'}`,
      ...(oracle.reward === 1 ? [] : [oracle.note]),
      ...(nop ? [`Doing nothing: reward ${nop.reward ?? 'none'}`, ...(nop.reward === null ? [nop.note] : [])] : []),
    ].join('\n');
    const check = { passed, report, at };
    saveCheck(dataset, task, check);
    return check;
  } finally {
    rmSync(jobs, { recursive: true, force: true });
  }
}

/** Lets a model work on a task. `url` leads back to this server, so no login enters Harbor or the container. */
export async function solveTask(
  dataset: string,
  task: string,
  url: string,
  key: string,
  signal?: AbortSignal,
): Promise<Trial> {
  const jobs = mkdtempSync(join(tmpdir(), 'harbor-'));
  try {
    return await trial(taskHome(dataset, task), SOLVER, jobs, signal, {
      MODEL_URL: url,
      MODEL_KEY: key,
      PYTHONPATH: import.meta.dirname,
      PYTHONDONTWRITEBYTECODE: '1',
    });
  } finally {
    rmSync(jobs, { recursive: true, force: true });
  }
}
