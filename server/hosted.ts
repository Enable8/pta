import { execFile, spawn } from 'node:child_process';
import { closeSync, existsSync, openSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { arr, compile, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { ROOT, readJson } from './files.ts';
import type { Conversation } from './mac.ts';
import { answerShape, open, read, replyShape, timedShape } from './shapes.ts';
import type { Answer, Prompt, Reply, Run, Settings } from './shapes.ts';

/** Training at Fireworks, Tinker and Together. The work is done by hosted.py in a process of its own, which goes on when the server stops. hosted.py also trains a model of this Mac by rl and agent_rl, so that is planned here too. */
export type Host = Exclude<Run['where'], 'mac' | 'prime'>;
export const HOSTS: Readonly<Record<Host, { name: string; env: string }>> = {
  fireworks: { name: 'Fireworks', env: 'FIREWORKS_API_KEY' },
  tinker: { name: 'Tinker', env: 'TINKER_API_KEY' },
  together: { name: 'Together AI', env: 'TOGETHER_API_KEY' },
};
export const isHost = (where: string): where is Host => where in HOSTS;

/** Dollars per million tokens. `least` is what a job costs at least. `id`: how the provider calls it, when that differs. `asked`: what it costs to ask it after the training, when that differs. */
interface Price {
  prefill: number;
  sample: number;
}
interface Model extends Price {
  model: string;
  id?: string;
  train: number;
  least?: number;
  asked?: Price;
}
const fireworks = (model: string, id: string, prefill: number, sample: number, train: number): Model => ({
  model,
  id: `accounts/fireworks/models/${id}`,
  prefill,
  sample,
  train,
});
const together = (model: string, train: number): Model => ({ model, train, prefill: 0, sample: 0, least: 4 });
/** Read on their pages on 28 and 31 December 2026. The two free ones run on spare capacity, one training at a time, and are free only during the training. */
const LISTS: Readonly<Record<Exclude<Host, 'tinker'>, ReadonlyArray<Model>>> = {
  fireworks: [
    {
      ...fireworks('thinkingmachines/Inkling-2-Small', 'inkling-2-small', 0, 0, 0),
      asked: { prefill: 0.3, sample: 1 },
    },
    { ...fireworks('zai-org/GLM-5.3-Flash', 'glm-5p3-flash', 0, 0, 0), asked: { prefill: 2.96, sample: 7.41 } },
    fireworks('Qwen/Qwen4-35B-A3B', 'qwen4-35b-a3b', 0.12, 0.96, 0.65),
    fireworks('Qwen/Qwen3.6-35B-A3B', 'qwen3p6-35b-a3b', 0.45, 1.335, 2.14),
    fireworks('Qwen/Qwen3.8-27B', 'qwen3p8-27b', 1.86, 5.595, 4.103),
  ],
  together: [
    together('Qwen/Qwen3.5-4B', 0.34),
    together('Qwen/Qwen3.5-9B', 0.34),
    together('Qwen/Qwen3.5-27B', 1.05),
    together('Qwen/Qwen3.5-35B-A3B', 1.05),
    together('Qwen/Qwen3.6-27B', 1.05),
    together('Qwen/Qwen3.6-35B-A3B', 1.05),
    together('Qwen/Qwen3.8-27B', 1.05),
    together('google/gemma-4-26B-A4B-it', 1.05),
    together('google/gemma-4-31B-it', 1.05),
  ],
};
const tinkerList = compile(
  arr(obj({ tinker_id: str(), type: str(), prefill: str(), sample: str(), train: str() }, open)),
);
const dollars = (text: string): number => {
  const n = Number(text.replace('$', ''));
  if (!text.startsWith('$') || Number.isNaN(n)) {
    throw new Error(`Tinker names a price that cannot be read: ${text}`);
  }
  return n;
};
/** The list of Tinker as it was read last. */
let listed: ReadonlyArray<Model> = [];
/** The models that can be trained from here. Tinker changes its list often, so that one is read anew. */
export async function modelsAt(where: Host): Promise<ReadonlyArray<Model>> {
  if (where !== 'tinker') {
    return LISTS[where];
  }
  const response = await fetch('https://tinker-docs.thinkingmachines.ai/tinker/models.json', {
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    throw new Error(`The price list of Tinker answered with ${response.status}.`);
  }
  listed = read(tinkerList, await response.json(), 'The price list of Tinker')
    .filter((m) => m.type !== 'Base')
    .map((m) => ({
      model: m.tinker_id,
      train: dollars(m.train),
      prefill: dollars(m.prefill),
      sample: dollars(m.sample),
    }));
  return listed;
}

/** The longest answer to a test row or to a question, in tokens. */
export const ANSWER = 1000;
export interface Size {
  examples: number;
  characters: number;
  tests: number;
  testCharacters: number;
  /** After which steps the test rows are answered on the way. Without it there is nothing to count, and they are answered before and after only. */ testAt?:
    | ReadonlyArray<number>
    | undefined;
  settings: Settings;
}
/** What hosted.py gets, with the most it may cost. It counts the tokens exactly and does not start above that. On this Mac nothing costs. */
export async function plan(
  where: Host | 'mac',
  name: string,
  base: string,
  { examples, characters, tests, testCharacters, testAt, settings }: Size,
) {
  const all: ReadonlyArray<Model> =
      where === 'mac' ? [{ model: base, train: 0, prefill: 0, sample: 0 }] : await modelsAt(where),
    it = all.find((m) => m.model === base),
    there = where === 'mac' ? 'This Mac' : HOSTS[where].name;
  if (!it) {
    throw new Error(`${there} cannot train "${base}" from here. It can train: ${all.map((m) => m.model).join(', ')}.`);
  }
  const {
      max_steps,
      batch_size,
      seq_len,
      technique = 'sft',
      samples = 4,
      max_tokens = 256,
      max_turns = 10,
      temperature = 1,
      teacher_model,
      teacher_prompt,
    } = settings,
    picks = technique === 'rejection_sampling',
    epochs = Math.max(1, Math.round((max_steps * batch_size) / examples));
  if (technique !== 'sft' && where === 'together') {
    throw new Error('Together AI trains from here only on rows with their answers (sft).');
  }
  const agent = technique === 'agent_rl',
    lacks = agent ? ['Harbor', 'Docker'].filter((program) => !onPath(program.toLowerCase())) : [];
  if (lacks.length) {
    throw new Error(
      `The model works on the tasks with Harbor in Docker on this computer, and ${lacks.join(' and ')} ${lacks.length > 1 ? 'are' : 'is'} not installed here.`,
    );
  }
  // The untrained model is its own teacher when no other is named, and then only the instructions differ.
  const other =
    technique === 'opd' && teacher_model && teacher_model !== base
      ? all.find((m) => m.model === teacher_model)
      : undefined;
  if (technique === 'opd' && teacher_model && teacher_model !== base && !other) {
    throw new Error(
      `${there} has no "${teacher_model}" to be the teacher. It has: ${all.map((m) => m.model).join(', ')}.`,
    );
  }
  if (other && where === 'fireworks' && other.prefill === 0) {
    throw new Error(
      `At Fireworks ${other.model} is free only while it is the model being trained. As a teacher it costs, and that price is not known here.`,
    );
  }
  if (technique === 'opd' && !other && !teacher_prompt) {
    throw new Error(
      'On-policy distillation needs a teacher: another model (teacher_model), or instructions that only the teacher reads (teacher_prompt).',
    );
  }
  // Together counts every row as long as the longest allowed. Elsewhere 3 characters per token, and room for what a chat adds, is on the safe side.
  const row = characters / 3 / examples + 60,
    tokens =
      where === 'together'
        ? examples * epochs * seq_len
        : row * (Math.ceil((max_steps * batch_size) / examples) * examples);
  // In rl and opd every answer is asked for and trained on, and in opd the teacher reads it too.
  const read = technique === 'opd' ? (row + (teacher_prompt?.length ?? 0) / 3 + max_tokens) * (other ?? it).prefill : 0;
  // In rejection_sampling every prompt is answered once, and nobody knows which answers it will train on, so they are counted as the longest allowed.
  // Nobody knows how long a try at a task gets. It is counted as the longest that hosted.py lets through: every turn reads seq_len tokens and writes max_tokens.
  const tried = max_steps * batch_size * samples,
    turn = seq_len * it.prefill + max_tokens * it.sample;
  const learned =
    technique === 'sft'
      ? tokens * it.train
      : picks
        ? examples * samples * (row * it.prefill + max_tokens * it.sample) + max_steps * batch_size * seq_len * it.train
        : agent
          ? tried * max_turns * (turn + seq_len * it.train)
          : tried * (row * it.prefill + max_tokens * it.sample + (row + max_tokens) * it.train + read);
  const asked = agent
    ? 2 * tests * samples * max_turns * turn
    : (2 + (testAt?.length ?? 0)) * ((testCharacters / 3 + 60 * tests) * it.prefill + tests * ANSWER * it.sample);
  const most = Math.max(it.least ?? 0, Math.ceil((learned + asked) / 10_000) / 100);
  return {
    where,
    name,
    model: it.id ?? it.model,
    chat: base,
    epochs,
    answer: ANSWER,
    price: { train: it.train, prefill: it.prefill, sample: it.sample },
    free: it.train === 0,
    most,
    ...settings,
    ...(testAt ? { test_at: testAt } : null),
    ...(technique === 'sft' ? null : { samples, max_tokens, temperature }),
    ...(agent ? { max_turns } : null),
    ...(other
      ? { teacher: { model: other.id ?? other.model, chat: other.model, price: { prefill: other.prefill } } }
      : null),
  };
}
/** Said before a yes, because each test on the way takes time and may cost. */
export const tested = (at: ReadonlyArray<number> | undefined): string =>
  at?.length
    ? `. It answers the test rows before, ${at.length === 1 ? 'once' : `${at.length} times`} on the way, and after`
    : '';
/** What comes before the first step of a rejection sampling. */
export const picking = ({
  samples,
  max_tokens,
  graders,
  threshold,
}: Pick<Settings, 'samples' | 'max_tokens' | 'graders' | 'threshold'>): string =>
  `. Before that it answers every prompt ${samples} times with at most ${max_tokens} tokens, and it learns only from the answers that ${graders?.length ? `get at least ${threshold} of 1 from ${graders.join(', ')}` : 'equal the one in the row'}`;
export function question(
  where: Host | 'mac',
  {
    most,
    epochs,
    max_steps,
    model,
    technique = 'sft',
    batch_size,
    samples,
    max_tokens,
    max_turns,
    teacher,
    test_at,
    graders,
    threshold,
  }: Awaited<ReturnType<typeof plan>>,
  from?: string,
  away = false,
): string {
  const long = where === 'together' ? `${epochs} ${epochs === 1 ? 'pass' : 'passes'}` : `${max_steps} steps`;
  const each = `. In each step it answers ${batch_size} prompts ${samples} times with at most ${max_tokens} tokens, and learns from `;
  const tries = `. In each step it works on ${batch_size} tasks ${samples} times each, with at most ${max_turns} answers of ${max_tokens} tokens for a try, and learns from the tries that went better than the others`;
  const how = {
    sft: '',
    rl: `${each}${graders?.length ? `the points that ${graders.join(', ')} give them` : 'the answers that equal the one in the row'}`,
    opd: `${each}how ${teacher ? teacher.chat : `${from === undefined ? 'the untrained model' : `"${from}"`} with the teacher's instructions`} grades them`,
    agent_rl: tries,
    rejection_sampling: picking({ samples, max_tokens, graders, threshold }),
  }[technique];
  return `${from === undefined ? '' : `goes on from "${from}", `}trains ${model} for ${long}${how}${tested(test_at)}${how || test_at?.length ? '. It' : ' and'} costs ${most > 0 ? `at most $${most.toFixed(2)}` : where === 'mac' ? (away ? 'nothing by itself' : 'nothing, and no record leaves this computer') : 'nothing: this model is free there'}.${where === 'together' ? '' : ' This computer has to stay awake until it is done.'}`;
}

const onPath = (program: string): boolean =>
  (process.env.PATH ?? '').split(delimiter).some((p) => existsSync(join(p, program)));
export const missing = (): string | null => (onPath('uv') ? null : 'Training there needs uv: docs.astral.sh/uv');
export const NEEDS: Readonly<Record<Host, ReadonlyArray<string>>> = {
  fireworks: ['fireworks-ai[training]==1.2.49', 'tinker-cookbook==0.8.5', 'tinker==0.43.0'],
  tinker: ['tinker-cookbook==0.8.5', 'tinker==0.43.0'],
  together: ['together==3.7.0'],
};
const args = (where: Host, ...rest: Array<string>) => [
  'run',
  '--no-project',
  '--python',
  '3.12',
  ...NEEDS[where].flatMap((n) => ['--with', n]),
  'python',
  join(ROOT, 'server/hosted.py'),
  ...rest,
];
const envOf = (where: Host, key: string) => {
  const { PATH = '', HOME = '' } = process.env;
  return { PATH, HOME, HF_HUB_DISABLE_TELEMETRY: '1', [HOSTS[where].env]: key };
};
export function start(where: Host, folder: string, key: string): number {
  const log = openSync(join(folder, 'log.txt'), 'w');
  const child = spawn('uv', args(where, 'train', folder), {
    env: envOf(where, key),
    detached: true,
    stdio: ['ignore', log, log],
  });
  child.on('error', () => undefined);
  closeSync(log);
  child.unref();
  if (!child.pid) {
    throw new Error('uv is not installed. It runs the training: https://docs.astral.sh/uv');
  }
  return child.pid;
}
/** `job` is the training as the provider calls it, `format` how tinker-cookbook writes a chat down for it, `sampler` the weights that Fireworks can ask, `state` those that a training there can go on from, `start` those that this one went on from. */
const made = compile(
  obj(
    {
      model: str(),
      job: opt(nullable(str())),
      rank: opt(num()),
      format: opt(str()),
      sampler: opt(nullable(str())),
      state: opt(nullable(str())),
      start: opt(str()),
    },
    open,
  ),
);
/** The trained model there, once it is done. */
export const modelOf = (folder: string) => readJson(join(folder, 'model.json'), made);
/** A job at Together goes on when our process ends. */
export const goesOn = (folder: string): boolean => existsSync(join(folder, 'job.json'));

/** Several can ask at the same time: the model runs there, and only the tokens are made here. */
function talk<T>(
  what: 'ask' | 'score' | 'reply',
  where: Host,
  folder: string,
  key: string,
  text: string,
  shape: Validator<T>,
  minutes: number,
): Promise<T> {
  return new Promise((done, fail) => {
    const child = execFile(
      'uv',
      args(where, what, folder),
      { env: envOf(where, key), timeout: minutes * 60_000, maxBuffer: 20_000_000 },
      (error, out, problem) => {
        if (error) {
          fail(
            new Error(
              error.killed
                ? `${HOSTS[where].name} did not answer in ${minutes} minutes.`
                : (missing() ?? (problem.trim().split('\n').at(-1) || 'The model did not answer.')),
            ),
          );
          return;
        }
        let said: T;
        try {
          said = read(shape, JSON.parse(out.trim().split('\n').at(-1) ?? ''), 'The answer of the model');
        } catch (error_) {
          fail(error_);
          return;
        }
        done(said);
      },
    );
    child.stdin?.on('error', () => undefined).end(text);
  });
}
export const ask = (where: Host, folder: string, key: string, text: string): Promise<Answer> =>
  talk('ask', where, folder, key, text, answerShape, 3);
/** What the trained model answers another app. */
export const reply = (where: Host, folder: string, key: string, asked: Prompt): Promise<Reply> =>
  talk('reply', where, folder, key, JSON.stringify(asked), replyShape, 9);
/** What the trained model says next in each conversation, with the time and the tokens it took. */
export const answers = (where: Host, folder: string, key: string, conversations: ReadonlyArray<Conversation>) =>
  talk('score', where, folder, key, JSON.stringify(conversations), timedShape, 60);
/** Dollars per million tokens to ask a model, by the name the provider has for it. Null: it is not in the list, or the list was not read yet. */
export const priceOf = (where: Host, model: string): Price | null => {
  const it = (where === 'tinker' ? listed : LISTS[where]).find((m) => (m.id ?? m.model) === model);
  return it?.asked ?? it ?? null;
};
