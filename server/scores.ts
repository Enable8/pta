import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { Message } from '@earendil-works/pi-ai';
import { arr, compile, obj, oneOf, str } from '@earendil-works/pi-schema';
import { answerColumns, datasetVersions, getDataset, listTasks, plain, readRows, scoresFile } from './datasets.ts';
import { readJson, writeJson } from './files.ts';
import {
  LLM_TOKENS,
  LLM_TRIES,
  decider,
  deciderHere,
  deciders,
  gradeAll,
  gradedOf,
  graderOf,
  isCode,
  listGraders,
  markOf,
  mayGrade,
  together,
} from './graders.ts';
import type { Grade, RunCode, Written } from './graders.ts';
import { complete, known, modelOf, models, several, textOf } from './models.ts';
import { solveTask } from './run.ts';
import { awayAt } from './sandbox.ts';
import { messageOf, read, scoresShape } from './shapes.ts';
import type { Asking, Grader, Place, Row, Score, ScoreCase } from './shapes.ts';
import { MODELS, answers, downloaded, goOn, missing, withBase } from './mac.ts';
import type { Conversation } from './mac.ts';
import { LEAD } from './team.ts';
import {
  answersOf,
  askable,
  file,
  modelId,
  mostToAsk,
  nameOf as placeName,
  priceOf,
  testRows,
  trainsHere,
} from './training.ts';

/** At most so many rows of a table, tokens in one answer, and dollars for one model on one task. */
const MOST_ROWS = 200,
  MOST_TOKENS = 2000,
  MOST_DOLLARS = 2;

/** The run of a model that was trained here, on this Mac or at a provider. */
const runOf = (model: string) => askable().find((r) => modelId(r) === model);
const local = (model: string): string | null => runOf(model)?.id ?? null;
/** An open model that can be trained on this Mac, as it is before that. */
const baseOf = (model: string) => MODELS.find((m) => m.id === model);
/** It picks an answer and writes nothing, also after a training here. */
const picks = (model: string): boolean =>
  decider(model) !== undefined || (baseOf(model) ?? baseOf(runOf(model)?.base_model ?? ''))?.on !== undefined;
export const about = (id: string) => decider(id) ?? deciderHere(id) ?? known(id);
export const candidates = (): Array<{
  id: string;
  type: 'llm' | 'decision' | 'trained here' | 'base model on this Mac' | 'decision model on this Mac';
  input: number;
  output: number;
}> => [
  ...[...new Set([LEAD.model, ...LEAD.models])].map((id) => {
    const { cost } = known(id);
    return { id, type: 'llm' as const, input: cost.input, output: cost.output };
  }),
  ...deciders().map(({ id, cost }) => ({ id, type: 'decision' as const, input: cost.input, output: cost.output })),
  ...(missing() === null
    ? MODELS.map(({ id, on }) => ({
        id,
        type: on ? ('decision model on this Mac' as const) : ('base model on this Mac' as const),
        input: 0,
        output: 0,
      }))
    : []),
  ...askable().map((r) => {
    const { prefill, sample } = priceOf(r.id);
    return { id: modelId(r), type: 'trained here' as const, input: prefill, output: sample };
  }),
];

export interface Order {
  dataset: string;
  models: ReadonlyArray<string>;
  instructions?: string | undefined;
  given?: string | undefined;
  prompt_column?: string | undefined;
  answer_column?: string | undefined;
  graders?: ReadonlyArray<string> | undefined;
}
interface Case {
  id: string;
  prompt: string;
  right: string;
  row: Row;
}
const text = (value: unknown): string => (typeof value === 'string' ? value : (JSON.stringify(value) ?? ''));
interface Plan {
  dataset: string;
  models: ReadonlyArray<string>;
  version: string;
  question: string;
  told: { instructions: string; given?: string } | null;
  table: { cases: Array<Case>; allowed: Array<string>; instructions: string } | null;
  /** Free text. */ texts: { cases: Array<Case>; instructions: string; graders: Array<Grader> } | null;
}

/** `others`: where it goes besides the providers of the models in `to`. */
const priced = (most: number, sent: string, to: ReadonlyArray<string>, others: ReadonlyArray<string> = []) => {
  const places = [...new Set([...to.map((m) => modelOf(m).provider), ...others])].join(', ');
  return places
    ? `${to.length || most > 0 ? `It costs at most about $${Math.max(most, 0.01).toFixed(2)} at list prices, usually far less, and` : 'No model is paid. It'} sends ${sent} to ${places}.`
    : 'It costs nothing and no record leaves this computer.';
};
/** In dollars. Each text goes along with the prompt and the questions of the grader. An LLM also writes, and may be asked twice. */
export function mostToGrade({ model, prompt, questions }: Asking, lengths: ReadonlyArray<number>): number {
  const { cost } = about(model),
    own = prompt.length + JSON.stringify(questions).length + 1000;
  return (
    (lengths.reduce(
      (sum, length) => sum + ((own + length) / 3) * cost.input + (decider(model) ? 0 : LLM_TOKENS * cost.output),
      0,
    ) *
      (decider(model) ? 1 : LLM_TRIES)) /
    1e6
  );
}
/** Works out what would be asked and what it costs at most. Nothing is sent. */
export function prepareScores({
  dataset,
  models: wanted,
  instructions = '',
  given,
  prompt_column,
  answer_column,
  graders: graded = [],
}: Order): Plan {
  const { kind } = getDataset(dataset),
    able = new Set(candidates().map((c) => c.id)),
    unknown = wanted.find((m) => !able.has(m));
  if (!wanted.length || unknown !== undefined) {
    throw new Error(
      unknown === undefined ? 'Name at least one model.' : `"${unknown}" cannot be measured. See list_models.`,
    );
  }
  const plan = {
      dataset,
      models: wanted,
      version: datasetVersions(dataset)[0].id,
      told: kind === 'table' && instructions ? { instructions, ...(given ? { given } : null) } : null,
      table: null,
      texts: null,
    },
    names = wanted.map(nameOf).join(', '),
    bases = wanted.flatMap((m) => baseOf(m) ?? []),
    paid = wanted.filter((m) => local(m) === null && !baseOf(m)),
    own = wanted.flatMap((m) => runOf(m) ?? []),
    there = own.filter((r) => r.where !== 'mac').map((r) => placeName(r.where));
  if (bases.length && trainsHere()) {
    throw new Error('A model is training on this Mac now. Measure its base models when that is over.');
  }
  const fresh = bases.filter((m) => !downloaded(m)).reduce((sum, m) => sum + m.gb, 0),
    first = fresh ? ` First it downloads ${fresh.toFixed(1)} GB.` : '';
  if (kind === 'harbor') {
    if (there.length) {
      throw new Error('Models trained at a provider cannot work on Harbor tasks yet.');
    }
    if (wanted.some(picks)) {
      throw new Error('Decision models only pick an answer, so they cannot work on Harbor tasks.');
    }
    const tasks = listTasks(dataset),
      bad = tasks.filter((t) => !t.check?.passed);
    if (!tasks.length || bad.length) {
      throw new Error(
        tasks.length
          ? `These tasks have not passed their check: ${bad.map((t) => t.name).join(', ')}.`
          : 'There are no tasks yet.',
      );
    }
    return {
      ...plan,
      question: `Measure ${names} on ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'} of ${dataset}? ${paid.length ? `Each paid model stops when a task has cost $${MOST_DOLLARS}, so it costs at most about $${(tasks.length * paid.length * MOST_DOLLARS).toFixed(2)} at list prices. It can take up to an hour.` : 'It costs nothing.'}${paid.length < wanted.length ? ` On this Mac a model works on one task after the other, which can take several minutes for each.${first}` : ''}`,
    };
  }
  const rows = readRows(dataset),
    fits = answerColumns(rows);
  const short = !graded.length;
  if (short && (answer_column === undefined || !fits.includes(answer_column))) {
    throw new Error(
      fits.length
        ? `answer_column has to be one of: ${fits.join(', ')}. For free text, name a grader.`
        : 'No column of this dataset holds a short list of answers. Free text needs a grader.',
    );
  }
  if (prompt_column === undefined || prompt_column === answer_column) {
    throw new Error('Name the prompt_column.');
  }
  const tests = testRows(dataset),
    cases = tests.slice(0, MOST_ROWS).map((r) => ({
      id: r.id,
      prompt: text(r[prompt_column]),
      right: answer_column === undefined ? '' : text(r[answer_column]),
      row: r,
    }));
  if (!cases.length || cases.some((c) => !c.prompt || (short && !c.right))) {
    throw new Error('There are no rows, or some have an empty prompt or answer.');
  }
  const allowed =
      short && answer_column !== undefined
        ? [...new Set(rows.map((r) => text(r[answer_column])))].filter(Boolean).sort()
        : [],
    many = `${cases.length} ${tests.length < rows.length ? 'test rows' : 'rows'} of ${dataset}`;
  const onMac = bases.length
    ? ` ${bases.length === 1 ? 'The base model answers' : 'The base models answer'} on this Mac, one after the other, in some minutes each.${first}`
    : '';
  const most =
    paid
      .map(about)
      .reduce(
        (sum, { cost }) =>
          sum +
          cases.reduce(
            (all, c) =>
              all +
              ((c.prompt.length + instructions.length + 2 * allowed.join('\n').length + 200) / 3) * cost.input +
              MOST_TOKENS * cost.output,
            0,
          ) /
            1e6,
        0,
      ) +
    own.reduce(
      (sum, r) =>
        sum +
        mostToAsk(
          r.id,
          cases.map((c) => c.prompt.length),
        ),
      0,
    );
  if (short) {
    return {
      ...plan,
      table: { cases, allowed, instructions },
      question: `Measure ${names} on ${many}? ${priced(most, 'the rows', paid, there)}${onMac}`,
    };
  }
  if (wanted.some(picks)) {
    throw new Error('Decision models write no text, so a grader has nothing to read.');
  }
  const graders = [...new Set(graded)].map(graderOf),
    asks = graders.flatMap((g) => (isCode(g) || deciderHere(g.model) ? [] : [g]));
  mayGrade(graders);
  const grading = asks.reduce(
    (sum, g) =>
      sum +
      wanted.length *
        mostToGrade(
          g,
          cases.map((c) => c.prompt.length + 3 * MOST_TOKENS),
        ),
    0,
  );
  const code = graders.some(isCode) ? awayAt() : null,
    by = graders.map((g) => `${g.name} (${isCode(g) ? 'code' : about(g.model).name})`).join(', ');
  return {
    ...plan,
    texts: { cases, instructions, graders },
    question: `Measure ${names} on ${many}? Graded by ${by}. ${priced(most + grading, `the rows and what the models write${asks.length ? ', and the prompts of the graders,' : ''}`, [...paid, ...asks.map((g) => g.model)], [...there, ...(code ? [code.name] : [])])}${onMac}`,
  };
}
function nameOf(model: string): string {
  return local(model) ?? baseOf(model)?.name ?? about(model).name;
}

const MOST_TRIED = 60,
  MOST_TIMES = 5;
export interface Trial {
  graders: ReadonlyArray<string>;
  times?: number | undefined;
  dataset: string;
  prompt_column: string;
  text_column?: string | undefined;
  texts: ReadonlyArray<{ row: string; text_of?: string | undefined; text?: string | undefined }>;
}
/** Texts whose quality is known, to see whether graders can tell. A model is asked `times`, because it may not always say the same. `question` is null when no model outside of this Mac is asked. */
export function prepareTrial({ graders: names, times = 1, dataset, prompt_column, text_column, texts }: Trial): {
  graders: Array<Grader>;
  times: number;
  texts: Array<Written>;
  question: string | null;
} {
  const graders = [...new Set(names)].map(graderOf),
    asks = graders.flatMap((g) => (isCode(g) || deciderHere(g.model) ? [] : [g])),
    rows = new Map(readRows(dataset).map((r) => [r.id, r]));
  if (!texts.length || texts.length > MOST_TRIED) {
    throw new Error(`Try 1 to ${MOST_TRIED} texts.`);
  }
  if (!graders.length || !Number.isInteger(times) || times < 1 || times > MOST_TIMES) {
    throw new Error(`Name a grader, and ask 1 to ${MOST_TIMES} times.`);
  }
  mayGrade(graders);
  const rowOf = (id: string): Row => {
    const row = rows.get(id);
    if (!row) {
      throw new Error(`There is no row "${id}" in ${dataset}.`);
    }
    return row;
  };
  const all = texts.map((t): Written => {
    const row = rowOf(t.row),
      generated = t.text ?? (text_column === undefined ? '' : text(rowOf(t.text_of ?? t.row)[text_column])),
      prompt = text(row[prompt_column]);
    if (!prompt || (!generated && t.text === undefined)) {
      throw new Error(`Row ${t.row} has no prompt or no text. Name the columns, or give a text.`);
    }
    return { id: t.row, prompt, generated, row };
  });
  if (!asks.length) {
    return { graders, times, texts: all, question: null };
  }
  const by = asks.map((g) => `${g.name} (${about(g.model).name})`).join(', '),
    lengths = all.map((t) => t.prompt.length + t.generated.length),
    most = times * asks.reduce((sum, g) => sum + mostToGrade(g, lengths), 0);
  return {
    graders,
    times,
    texts: all,
    question: `Try ${by} on ${all.length} ${all.length === 1 ? 'text' : 'texts'} of ${dataset}${times > 1 ? `, ${times} times` : ''}? ${priced(
      most,
      'them and the prompts of the graders',
      asks.map((g) => g.model),
    )}`,
  };
}
/** For each text what every grader gave, once for each time it was asked. */
export async function tryGraders(
  { graders, times, texts }: Pick<ReturnType<typeof prepareTrial>, 'graders' | 'times' | 'texts'>,
  run: RunCode,
  signal?: AbortSignal,
): Promise<Array<Record<string, Array<Grade>>>> {
  const given: Array<Record<string, Array<Grade>>> = texts.map(() => ({}));
  for (const it of graders) {
    const asked = isCode(it) ? 1 : times,
      grades = await gradeAll(it, Array.from({ length: asked }, () => texts).flat(), run, signal);
    given.forEach((by, n) => {
      by[it.name] = Array.from({ length: asked }, (_, time) => grades[time * texts.length + n]);
    });
  }
  return given;
}
const mean = (numbers: ReadonlyArray<number>) => numbers.reduce((a, b) => a + b, 0) / numbers.length;
const compared = ({ id, right }: Case, said: string, cost: number, seconds: number): ScoreCase => ({
  id,
  score: plain(said) === plain(right) ? 1 : 0,
  said: said.slice(0, 500),
  cost,
  seconds,
});
const systemOf = (instructions: string) =>
  `${instructions ? `${instructions}\n\n` : ''}Write only the answer itself, with nothing before or after it.`;
const written = ({ id, prompt, row }: Case, generated: string): Written => ({ id, prompt, generated, row });
const talksOf = (cases: ReadonlyArray<Case>) => cases.map((c) => [{ role: 'user' as const, content: c.prompt }]);
const free = async (model: string, system: string, cases: ReadonlyArray<Case>, allowed?: ReadonlyArray<string>) =>
  (await withBase(model, system, (folder) => answers(folder, talksOf(cases)), allowed)).map(({ said, seconds }) => ({
    said,
    seconds,
    cost: 0,
  }));
/** Each model writes a text for every row, then each grader reads them. A text gets the mean of all their answers, by weight. */
async function onTexts(
  model: string,
  { cases, instructions, graders }: NonNullable<Plan['texts']>,
  run: RunCode,
  signal?: AbortSignal,
): Promise<Array<ScoreCase>> {
  const mine = local(model),
    texts =
      mine !== null
        ? await answersOf(mine, talksOf(cases))
        : baseOf(model)
          ? await free(model, systemOf(instructions), cases)
          : await several(cases, 6, async (c) => {
              const start = performance.now(),
                message = await complete(
                  model,
                  {
                    systemPrompt: systemOf(instructions),
                    messages: [{ role: 'user', content: c.prompt, timestamp: Date.now() }],
                  },
                  MOST_TOKENS,
                  signal,
                );
              return {
                said: textOf(message),
                cost: message.usage.cost.total,
                seconds: (performance.now() - start) / 1000,
              };
            });
  const all = cases.map((c, n) => written(c, texts[n].said)),
    given: Array<{ name: string; grades: Array<Grade> }> = [];
  for (const it of graders) {
    given.push({ name: it.name, grades: await gradeAll(it, all, run, signal) });
  }
  return cases.map(({ id }, n) => {
    const answers = Object.fromEntries(given.map(({ name, grades }) => [name, grades[n].answers]));
    const reasons = given.flatMap(({ name, grades }) => {
      const { why } = grades[n];
      return why ? [[name, why] as const] : [];
    });
    return {
      id,
      ...texts[n],
      score: together(graders.map(gradedOf), answers),
      answers,
      ...(reasons.length ? { why: Object.fromEntries(reasons) } : null),
    };
  });
}
async function onTable(
  model: string,
  { cases, allowed, instructions }: NonNullable<Plan['table']>,
  signal?: AbortSignal,
): Promise<Array<ScoreCase>> {
  const run = local(model);
  if (run !== null) {
    const said = await answersOf(run, talksOf(cases));
    return cases.map((c, n) => compared(c, said[n].said, said[n].cost, said[n].seconds));
  }
  // A model that was not trained on the answers has to be told which there are.
  const decides = decider(model);
  if (decides) {
    const answer = {
      type: 'choice' as const,
      instructions: instructions || 'Which of these answers fits the text?',
      criteria: Object.fromEntries(allowed.map((a) => [a, a])),
    };
    return several(cases, 6, async (c) => {
      const start = performance.now(),
        { stopReason, errorMessage, answers, usage } = await models.classify(
          decides,
          { state: { text: c.prompt }, questions: { answer } },
          { maxRetries: 4, ...(signal ? { signal } : null) },
        ),
        said = answers['answer'];
      if (stopReason !== 'stop' || said?.type !== 'choice') {
        throw new Error(errorMessage ?? 'The model did not answer.');
      }
      if (!usage) {
        throw new Error('The model did not say how much it read, so its cost is not known.');
      }
      return compared(c, said.choice, usage.cost.total, (performance.now() - start) / 1000);
    });
  }
  const systemPrompt = `${instructions ? `${instructions}\n\n` : ''}Answer with exactly one of these lines, copied as it is and with nothing else:\n\n${allowed.join('\n')}`;
  if (baseOf(model)) {
    const said = await (picks(model) ? free(model, instructions, cases, allowed) : free(model, systemPrompt, cases));
    return cases.map((c, n) => compared(c, said[n].said, 0, said[n].seconds));
  }
  return several(cases, 6, async (c) => {
    const start = performance.now(),
      message = await complete(
        model,
        { systemPrompt, messages: [{ role: 'user', content: c.prompt, timestamp: Date.now() }] },
        MOST_TOKENS,
        signal,
      );
    return compared(c, textOf(message), message.usage.cost.total, (performance.now() - start) / 1000);
  });
}

const asked = compile(arr(obj({ role: oneOf(['user', 'assistant']), content: str() })));
type Say = (conversation: Conversation) => Promise<{ text: string; cost: number }>;
/** A model that is paid through a login of the person. */
function paidOne(model: string, signal?: AbortSignal): Say {
  const { api, provider, id } = known(model),
    usage = {
      input: 0,
      output: 0,
      cacheRead: 0,
      cacheWrite: 0,
      totalTokens: 0,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
    };
  return async (conversation) => {
    const messages = conversation.map(({ role, content }): Message =>
      role === 'user'
        ? { role, content, timestamp: 0 }
        : {
            role,
            content: [{ type: 'text', text: content }],
            api,
            provider,
            model: id,
            usage,
            stopReason: 'stop',
            timestamp: 0,
          },
    );
    const message = await complete(model, { messages }, 16_000, signal);
    return { text: textOf(message), cost: message.usage.cost.total };
  };
}
/** Lets solver.py ask one model, on this computer only and for as long as `work` runs. The login stays here. */
async function bridged<T>(
  say: Say,
  work: (url: string, key: string) => Promise<T>,
): Promise<{ result: T; cost: number; said: string; failure: string | null }> {
  const key = randomUUID();
  let cost = 0,
    said = '',
    failure: string | null = null;
  const reply = async (body: string): Promise<string> => {
    // An answer without a script ends the work, and the task is judged as it stands.
    if (cost >= MOST_DOLLARS) {
      return `The limit of $${MOST_DOLLARS} is reached.`;
    }
    const answer = await say(read(asked, JSON.parse(body), 'The request of the solver'));
    cost += answer.cost;
    said = answer.text;
    return said;
  };
  const server = createServer((request, response) => {
    const answer = (status: number, value: unknown) => {
      response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value));
    };
    if (request.headers.authorization !== `Bearer ${key}`) {
      answer(401, 'Not allowed.');
      return;
    }
    let body = '';
    request
      .setEncoding('utf8')
      .on('data', (part: string) => {
        body += part;
      })
      .on('end', () => {
        reply(body).then(
          (value) => answer(200, value),
          (error: unknown) => {
            failure = messageOf(error);
            answer(500, failure);
          },
        );
      });
  });
  await new Promise<void>((ready) => {
    server.listen(0, '127.0.0.1', ready);
  });
  try {
    const at = server.address();
    if (at === null || typeof at === 'string') {
      throw new Error('The model cannot be offered to Harbor.');
    }
    const result = await work(`http://127.0.0.1:${at.port}/`, key);
    return { result, cost, said, failure };
  } finally {
    server.close();
  }
}
const work = (say: Say, dataset: string, atOnce: number, signal?: AbortSignal): Promise<Array<ScoreCase>> =>
  several(listTasks(dataset), atOnce, async ({ name }) => {
    const { result, cost, said, failure } = await bridged(say, (url, key) =>
      solveTask(dataset, name, url, key, signal),
    );
    // A login that ran out or a broken container says nothing about the model.
    if (failure !== null || result.reward === null) {
      throw new Error(`${name}: ${failure ?? result.note}`);
    }
    return { id: name, score: result.reward, said: said.slice(0, 500), cost, seconds: result.seconds };
  });

function onTasks(model: string, dataset: string, signal?: AbortSignal): Promise<Array<ScoreCase>> {
  // One at a time on this Mac: only one answer fits in its memory, and the time of a task is then its own.
  const here = (folder: string) =>
      work(async (talk) => ({ text: await goOn(folder, talk), cost: 0 }), dataset, 1, signal),
    mine = local(model);
  return mine !== null
    ? here(file(mine, ''))
    : baseOf(model)
      ? withBase(model, '', here)
      : work(paidOne(model, signal), dataset, 3, signal);
}

/** With the weights of `by`, which can have changed since. */
function placeOf({ cases, ...score }: Score, by = score.graders): Place {
  const answers = Object.fromEntries(
    (score.graders ?? []).map(({ name }) => {
      const all = cases.flatMap((c) => {
          const it = c.answers?.[name];
          return it ? [it] : [];
        }),
        asked = [...new Set(all.flatMap((a) => Object.keys(a)))];
      return [name, Object.fromEntries(asked.map((q) => [q, mean(all.flatMap((a) => a[q] ?? []))]))];
    }),
  );
  return {
    ...score,
    cases: cases.length,
    success: mean(cases.map((c) => (by && c.answers ? together(by, c.answers) : c.score))),
    cost: mean(cases.map((c) => c.cost)),
    seconds: mean(cases.map((c) => c.seconds)),
    ...(score.graders ? { answers } : null),
  };
}
/** Scores can be compared when the same graders gave them. */
const marksOf = ({ graders = [] }: Pick<Score, 'graders'>) =>
  graders
    .map((g) => g.mark)
    .sort()
    .join(' ');
/** The graders of the last measurement, none for the exact answer. Null when nothing was measured. */
export const gradedBy = (dataset: string): Array<string> | null =>
  scoresOf(dataset)
    .at(-1)
    ?.graders?.map((g) => g.name) ?? (scoresOf(dataset).length ? [] : null);
const scoresOf = (dataset: string): Array<Score> => readJson(scoresFile(dataset), scoresShape) ?? [];

type Result =
  | (Place & { examples?: Array<Pick<ScoreCase, 'id' | 'said' | 'answers' | 'why'>> })
  | { model: string; failed: string };
/** One model after the other, each saved when it is done. One that fails is reported and leaves no score. */
export async function score(
  { dataset, models: wanted, version, told, table, texts }: Plan,
  run: RunCode,
  signal?: AbortSignal,
): Promise<Array<Result>> {
  // A script that is broken shows it here, before a model was paid.
  if (texts) {
    for (const it of texts.graders.filter(isCode)) {
      await gradeAll(it, [written(texts.cases[0], 'A first try.')], run);
    }
  }
  const results: Array<Result> = [];
  for (const model of wanted) {
    signal?.throwIfAborted();
    // A model that was trained here hears what it heard in its training.
    const own = runOf(model);
    try {
      const cases = await (table
          ? onTable(model, table, signal)
          : texts
            ? onTexts(model, texts, run, signal)
            : onTasks(model, dataset, signal)),
        made = {
          model,
          name: nameOf(model),
          at: new Date().toISOString(),
          version,
          ...(texts ? { graders: texts.graders.map(gradedOf) } : null),
          ...(own ? own.made?.system && { instructions: own.made.system } : told),
          cases,
        };
      // It may have been deleted while the model answered.
      getDataset(dataset);
      writeJson(scoresFile(dataset), [
        ...scoresOf(dataset).filter((s) => s.model !== model || s.version !== version || marksOf(s) !== marksOf(made)),
        made,
      ]);
      // Whoever asked can see what the grader says about a few texts, because a grader can be wrong.
      const { instructions: _, ...place } = placeOf(made);
      results.push({
        ...place,
        ...(texts
          ? {
              examples: cases
                .slice(0, 5)
                .map(({ id, said, answers, why }) => ({ id, said, answers, ...(why ? { why } : null) })),
            }
          : null),
      });
    } catch (error) {
      results.push({ model, failed: messageOf(error).slice(-1500) });
    }
  }
  return results;
}
/**
 * The base model to start from: the one with the highest success. Where others are too close to tell apart, which is within the 95% interval of the difference on the same rows, it is the fastest of them,
 * because a training can close such a gap, but makes no model faster.
 */
function recommended(scores: ReadonlyArray<Score>, by: Score['graders']): string | undefined {
  if (scores.length < 2) {
    return undefined;
  }
  const all = scores.map(({ model, cases }) => ({
    model,
    seconds: mean(cases.map((c) => c.seconds)),
    got: new Map(cases.map((c) => [c.id, by && c.answers ? together(by, c.answers) : c.score])),
  }));
  const success = (it: (typeof all)[number]) => mean([...it.got.values()]),
    best = all.reduce((a, b) => (success(b) > success(a) ? b : a));
  const close = all.filter((it) => {
    const behind = [...best.got].map(([id, score]) => score - (it.got.get(id) ?? 0)),
      gap = mean(behind);
    return gap <= 1.96 * Math.sqrt(mean(behind.map((d) => (d - gap) ** 2)) / behind.length);
  });
  return close.reduce((a, b) => (b.seconds < a.seconds ? b : a)).model;
}
/** The scores of each version that has any, the newest first. Those of other graders cannot be compared, so only the last ones count. The best model leads; of two equals the cheaper one. */
export function scoreboard(dataset: string) {
  // A new weight needs no new measurement. A grader that is gone or asks something else now keeps the weights it had.
  const versions = datasetVersions(dataset),
    scores = scoresOf(dataset),
    today = new Map(listGraders().map((g) => [markOf(g), gradedOf(g)]));
  return {
    newest: versions[0].number,
    versions: versions.flatMap(({ id, number }) => {
      const all = scores.filter((s) => s.version === id),
        last = all.at(-1),
        by = last?.graders?.map((g) => ({ ...(today.get(g.mark) ?? g), name: g.name })),
        same = all.filter((s) => last && marksOf(s) === marksOf(last)),
        bases = same.filter((s) => baseOf(s.model)),
        best = recommended(bases, by),
        places = same.map((s) => placeOf(s, by)).sort((a, b) => b.success - a.success || a.cost - b.cost);
      return places.length
        ? [
            {
              number,
              places,
              bases: bases.map((s) => s.model),
              ...(best === undefined ? null : { recommended: best }),
              graders: (by ?? []).map(({ model, ...g }) => ({
                ...g,
                ...(model === undefined
                  ? null
                  : {
                      model:
                        decider(model)?.name ??
                        deciderHere(model)?.name ??
                        models.getModel(modelOf(model).provider, modelOf(model).modelId)?.name ??
                        model,
                    }),
              })),
            },
          ]
        : [];
    }),
  };
}
