import { cpSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { arr, bool, compile, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static, Validator } from '@earendil-works/pi-schema';
import { happened } from './calls.ts';
import {
  answerColumns,
  datasetVersions,
  getDataset,
  instructionsIn,
  listDatasets,
  listTasks,
  plain,
  readRows,
  readTask,
  scoresFile,
  sourcesBehind,
  taskHome,
} from './datasets.ts';
import { folders, readJson, readJsonl, readJsonlText, safeName, toJsonl, write, writeJson } from './files.ts';
import {
  ANSWER,
  HOSTS,
  NEEDS as THERE,
  answers as answersThere,
  ask as askThere,
  goesOn,
  isHost,
  missing as missingThere,
  modelOf as modelThere,
  modelsAt,
  picking,
  plan,
  priceOf as priceThere,
  question as hostedQuestion,
  reply as replyThere,
  start as startThere,
  tested,
} from './hosted.ts';
import type { Host } from './hosted.ts';
import { keyOf } from './providers.ts';
import {
  MOST_TESTS,
  NEEDS as HERE,
  alive,
  answers,
  ask as askMac,
  logOf,
  missing,
  downloaded,
  modelHere,
  progressOf,
  question as macQuestion,
  ready as readyMac,
  reply as replyMac,
  settingsOf,
  start as startMac,
  stop as stopMac,
  testsOf,
} from './mac.ts';
import { run } from './run.ts';
import {
  STOPPED,
  anObject,
  keptShape,
  noteShape,
  open,
  pointShape,
  read,
  roundsShape,
  runShape,
  scoresShape,
  stringIn,
} from './shapes.ts';
import type { Conversation } from './mac.ts';
import type {
  Answer,
  Prompt,
  Line,
  Made,
  Note,
  Point,
  Reply,
  Round,
  Row,
  Run,
  RunDetails,
  Settings,
} from './shapes.ts';
import { everyone, mine } from './who.ts';

/** On this Mac (mac.ts), at Prime Intellect, or at one of the others (hosted.ts). */
export type Where = Run['where'];
/*
 * Training at Prime Intellect through its own CLI. The commands follow its documentation and the help of version 0.36.1.
 * They were never run against a real account.
 */
const HOME = () => mine('runs');
/** A file of a run. Without a name it is the folder. */
export const file = (id: string, name: string) => join(HOME(), safeName(id), name);
const key = () => keyOf('prime');
export const connected = (where: Where): boolean => (where === 'mac' ? missing() === null : keyOf(where) !== null);
export const nameOf = (where: Where): string =>
  where === 'mac' ? 'this Mac' : where === 'prime' ? 'Prime Intellect' : HOSTS[where].name;

async function must(...args: Array<string>): Promise<string> {
  const PRIME_API_KEY = key();
  if (PRIME_API_KEY === null) {
    throw new Error('Prime Intellect is not connected.');
  }
  const { code, out } = await run('uvx', ['--from', 'prime==0.36.1', 'prime', '--plain', ...args], {
    env: { PRIME_API_KEY, PRIME_DISABLE_VERSION_CHECK: '1' },
    minutes: 30,
  });
  if (code !== 0) {
    throw new Error(`prime ${args.slice(0, 2).join(' ')}: ${out.slice(-1500)}`);
  }
  return out;
}
const answerOf = <T>(shape: Validator<T>, out: string): T =>
  read(shape, JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)), 'The answer of Prime Intellect');
const exampleShape = compile(obj({ messages: arr(obj({ role: str(), content: str() }, open)) }, open));
const gpus = compile(
  obj(
    { onDemand: opt(arr(obj({ gpuType: str(), pricePerGpuHour: num(), atCapacity: opt(nullable(bool())) }, open))) },
    open,
  ),
);
const state = compile(obj({ run: obj({ status: str() }, open) }, open));

export const getRun = (id: string): Run => {
  const found = readJson(file(id, 'run.json'), runShape);
  if (!found) {
    throw new Error(`There is no training "${id}".`);
  }
  if (found.where === 'prime' || found.status !== 'running') {
    return found;
  }
  // Whether it lives is asked first: a run that ends in between has written its last file by then.
  const lives = alive(file(id, ''), Number(found.provider_run)),
    finished = new Date().toISOString();
  if (lives) {
    return found;
  }
  if (found.where !== 'mac') {
    const there = modelThere(file(id, ''));
    if (there !== null) {
      return trained({ ...found, finished, provider_run: there.model });
    }
    return goesOn(file(id, ''))
      ? found
      : save({ ...found, status: 'failed', finished, error: logOf(file(id, '')) || 'It ended without a word.' });
  }
  return testsOf(file(id, ''))
    ? trained({ ...found, finished })
    : save({ ...found, status: 'failed', finished, error: logOf(file(id, '')) || 'It ended without a word.' });
};
/** Only whole lines: the last one may be written at this moment. */
const linesOf = <T>(path: string, shape: Validator<T>): Array<T> => {
  const text = existsSync(path) ? readFileSync(path, 'utf8') : '';
  return readJsonlText(text.slice(0, text.lastIndexOf('\n') + 1), shape, path);
};
export const pointsOf = (id: string): Array<Point> => linesOf(file(id, 'metrics.jsonl'), pointShape);
export const notesOf = (id: string): Array<Note> => linesOf(file(id, 'notes.jsonl'), noteShape);
/** The rows a run is tested with, when their answers are a short list. Free text has no one right answer to count. */
const testedShape = compile(obj({ dataset: str(), version: str(), ids: arr(str()) }));
const rightOnes = (id: string): Array<string> =>
  readJsonl(file(id, 'test.jsonl'), exampleShape).map((e) => plain(e.messages.at(-1)?.content ?? ''));
export function roundsOf(id: string): Array<Round> {
  const rounds = readJson(file(id, 'rounds.json'), roundsShape),
    right = rounds ? rightOnes(id) : [];
  return (rounds ?? []).map(({ step, said }) => ({
    step,
    right: said.filter((s, n) => plain(s) === right[n]).length,
    of: right.length,
    done: said.length,
  }));
}
/** The saved scores of other models, counted on the rows of this run only. One that misses a row, or was asked for another column, is left out. */
function besides(id: string): Array<Line> {
  const it = readJson(file(id, 'tested.json'), testedShape);
  if (!it?.ids.length) {
    return [];
  }
  const right = rightOnes(id),
    of = right.length;
  return (readJson(scoresFile(it.dataset), scoresShape) ?? [])
    .filter((s) => s.version === it.version && !s.graders && s.model !== modelId(getRun(id)))
    .flatMap(({ name, cases }) => {
      const known = new Map(cases.map((c) => [c.id, c])),
        mine = it.ids.map((row, n) => {
          const c = known.get(row);
          return c && (plain(c.said) === right[n]) === (c.score === 1) ? c.score : null;
        });
      return mine.includes(null) ? [] : [{ name, right: mine.filter((score) => score === 1).length, of }];
    });
}
const MOST_POINTS = 40,
  numbers = (point: Point) => new Map(Object.entries(point));
/** What an agent reads about a run: code does the counting, and long curves come thinned out. */
export function reading(id: string, from = 0, to = Infinity) {
  const it = getRun(id),
    all = pointsOf(id),
    last = all.at(-1),
    some = all.filter((p) => p.step >= from && p.step <= to),
    names = [...new Set(some.flatMap((p) => Object.keys(p)))].filter((name) => name !== 'step' && name !== 'at');
  const metrics = Object.fromEntries(
    names.map((name) => {
      const values = some.flatMap((p) => {
          const value = numbers(p).get(name);
          return typeof value === 'number' ? [{ step: p.step, value: Number(value.toPrecision(4)) }] : [];
        }),
        thin = Math.max(1, (values.length - 1) / (MOST_POINTS - 1));
      const least = values.reduce<(typeof values)[number] | undefined>(
          (a, b) => (a && a.value <= b.value ? a : b),
          undefined,
        ),
        most = values.reduce<(typeof values)[number] | undefined>(
          (a, b) => (a && a.value >= b.value ? a : b),
          undefined,
        );
      return [
        name,
        {
          first: values[0],
          last: values.at(-1),
          min: least,
          max: most,
          not_a_number_at: some
            .filter((p) => numbers(p).get(name) === null)
            .map((p) => p.step)
            .slice(0, MOST_POINTS),
          points: Array.from(
            { length: Math.min(values.length, MOST_POINTS) },
            (_, n) => values[Math.round(n * thin)],
          ).map(({ step, value }) => [step, value]),
        },
      ];
    }),
  );
  return {
    run: id,
    status: it.status,
    where: it.where,
    ...(it.error === null ? null : { error: it.error }),
    ...(it.made ? { model: it.made } : null),
    ...(it.continues ? { continues: it.continues.run } : null),
    technique: it.settings.technique ?? 'sft',
    step: last?.step ?? 0,
    of: it.settings.max_steps,
    ...(last?.at !== undefined && it.status === 'running'
      ? { seconds_since_last_step: Math.round(Date.now() / 1000 - last.at) }
      : null),
    ...(keptOf(id) ? { answers: keptOf(id) } : null),
    test_rounds: roundsOf(id),
    notes: notesOf(id).map(({ step, text }) => ({ step, text })),
    metrics,
  };
}
/** What a rejection sampling kept of the model's own answers, once it is known. */
const keptOf = (id: string) => readJson(file(id, 'kept.json'), keptShape);
/** For the page: how far a run is, and what came out. */
export const detailsOf = (id: string): RunDetails => {
  const it = getRun(id);
  return {
    ...it,
    ...(it.where !== 'prime'
      ? { progress: progressOf(file(id, '')), tests: testsOf(file(id, '')) }
      : { progress: null, tests: null }),
    points: pointsOf(id).map(({ step, loss, reward }) => ({
      step,
      ...(loss === undefined ? null : { loss }),
      ...(reward === undefined ? null : { reward }),
    })),
    rounds: roundsOf(id),
    notes: notesOf(id).map(({ step, text }) => ({ step, text })),
    lines: besides(id),
    kept: keptOf(id),
    asking:
      ASKED.includes(it.where) && it.status === 'trained' && refused(it) === null
        ? Math.ceil(2 * mostToAsk(id, [PAGE]) * 100) / 100
        : null,
    refused: it.status === 'trained' ? refused(it) : null,
  };
};
export function stop(id: string): void {
  const it = getRun(id);
  if (it.where === 'prime' || it.status !== 'running') {
    throw new Error('This training cannot be stopped from here.');
  }
  if (it.where !== 'mac' && !alive(file(id, ''), Number(it.provider_run))) {
    throw new Error('The connection to this training is being restored. Try again in a minute.');
  }
  stopMac(file(id, ''), Number(it.provider_run));
  save({ ...it, status: 'failed', finished: new Date().toISOString(), error: STOPPED });
}
/** Where a model can be asked from here. */
const ASKED: ReadonlyArray<Where> = ['mac', 'tinker', 'fireworks'],
  /** Characters. */ PAGE = 3000;
const over30Days = ({ finished }: Pick<Run, 'finished'>): boolean =>
  Date.now() - Date.parse(finished ?? '') > 30 * 86_400_000;
/** Fireworks keeps the weights that can be asked for 30 days. */
function refused({ where, made, finished }: Run): string | null {
  if (where !== 'fireworks') {
    return null;
  }
  if (!made?.sampler) {
    return 'It was trained before PTA kept what is needed to ask a model at Fireworks.';
  }
  return over30Days({ finished })
    ? 'Fireworks lets a model be asked for 30 days after its training, and they are over.'
    : null;
}
/** The trained models that can be asked, and what the scores call one. */
export const askable = (): Array<Run> => trainedModels().filter((r) => ASKED.includes(r.where) && refused(r) === null);
export const modelId = ({ where, id }: Run): string => `${where}/${id}`;
const askedShape = compile(obj({ model: str(), price: obj({ prefill: num(), sample: num() }, open) }, open));
/** Dollars per million tokens: by the list that was read last, or as it was at the training. */
export function priceOf(id: string): { prefill: number; sample: number } {
  const { where } = getRun(id),
    used = isHost(where) ? readJson(file(id, 'settings.json'), askedShape) : null;
  return (used && isHost(where) ? (priceThere(where, used.model) ?? used.price) : null) ?? { prefill: 0, sample: 0 };
}
/** Reads the price lists of these models anew. */
export async function freshPrices(models: ReadonlyArray<string>): Promise<void> {
  for (const where of new Set(
    askable()
      .filter((r) => models.includes(modelId(r)))
      .map((r) => r.where),
  )) {
    if (isHost(where)) {
      await modelsAt(where);
    }
  }
}
/** In dollars, for prompts of so many characters. The instructions it was trained with go along with each. */
export function mostToAsk(id: string, lengths: ReadonlyArray<number>): number {
  const { prefill, sample } = priceOf(id),
    system = getRun(id).made?.system?.length ?? 0;
  return lengths.reduce((sum, length) => sum + ((length + system) / 3 + 60) * prefill + ANSWER * sample, 0) / 1e6;
}
function canBeAsked(id: string): Run {
  const it = getRun(id);
  if (!ASKED.includes(it.where) || it.status !== 'trained') {
    throw new Error(
      `Only a model that was trained ${ASKED.map((w) => `${w === 'mac' ? 'on' : 'at'} ${nameOf(w)}`).join(' or ')} can be asked here.`,
    );
  }
  const why = refused(it);
  if (why !== null) {
    throw new Error(why);
  }
  return it;
}
/** Loads the model while the person still writes. One that lies at a provider has nothing to load here. */
export function ready(id: string): void {
  if (!isHost(canBeAsked(id).where)) {
    readyMac(file(id, ''));
  }
}
export async function ask(id: string, text: string): Promise<Answer> {
  const { where } = canBeAsked(id);
  if (!text.trim()) {
    throw new Error('Write something first.');
  }
  return isHost(where) ? askThere(where, file(id, ''), hostKey(where), text) : askMac(file(id, ''), text);
}
const lessons = obj({ prompts: arr(str()), sources: arr(str()) }),
  learnedShape = compile(lessons);
type Learned = Static<typeof lessons>;
/** Everything a model learned from, in each training it went through. learned.json is of its own training and earlier.json of all before it, so nothing is missing when a dataset or an earlier model is deleted. */
function learnedOf(id: string): Learned {
  const before = readJson(file(id, 'earlier.json'), learnedShape),
    own = readJson(file(id, 'learned.json'), learnedShape) ?? foundAgain(id);
  return before
    ? {
        prompts: [...new Set([...before.prompts, ...own.prompts])],
        sources: [...new Set([...before.sources, ...own.sources])],
      }
    : own;
}
/** For a training from before that was kept. The prompts are in its folder, the sources only in its dataset, as far as that is still there. */
function foundAgain(id: string): Learned {
  const { dataset } = getRun(id),
    tasks = tasksIn(id)?.train;
  const prompts = tasks
      ? tasks.map((t) => textOf(t.folder))
      : readJsonl(file(id, 'dataset/train.jsonl'), exampleShape).flatMap(
          (e) => e.messages.findLast((m) => m.role === 'user')?.content ?? [],
        ),
    known = new Set<unknown>(prompts);
  try {
    return {
      prompts,
      sources: tasks
        ? sourcesBehind(dataset)
        : readRows(dataset)
            .filter((row) => Object.values(row).some((v) => known.has(typeof v === 'string' ? v : JSON.stringify(v))))
            .flatMap((row) => row.sources),
    };
  } catch {
    return { prompts, sources: [] };
  }
}
/** A trained model goes on with many conversations, and each answer comes with its time and its cost. It must not have learned from what the person said last in any of them. */
export async function answersOf(
  id: string,
  conversations: ReadonlyArray<Conversation>,
): Promise<Array<{ said: string; seconds: number; cost: number }>> {
  const { where } = canBeAsked(id);
  if (!conversations.length || conversations.some((c) => c.at(-1)?.role !== 'user' || !c.at(-1)?.content.trim())) {
    throw new Error('Every conversation has to end with a message of the user.');
  }
  const prompts = conversations.map((c) => c.at(-1)?.content ?? '');
  const seen = new Set(learnedOf(id).prompts),
    known = prompts.filter((p) => seen.has(p)).length;
  if (known) {
    throw new Error(`It was trained on ${known} of the ${prompts.length} prompts it would be tested with.`);
  }
  const said = await (isHost(where)
      ? answersThere(where, file(id, ''), hostKey(where), conversations)
      : answers(file(id, ''), conversations)),
    { prefill, sample } = priceOf(id);
  return said.map((a) => ({
    said: a.said,
    seconds: a.seconds,
    cost: ((a.read ?? 0) * prefill + (a.wrote ?? 0) * sample) / 1e6,
  }));
}
/** What a trained model answers another app (endpoint.ts). Nothing is measured here, so it may be asked about what it learned from. */
export async function reply(
  id: string,
  asked: Prompt,
  heard: (piece: string) => void,
  gone: AbortSignal,
): Promise<Reply> {
  const { where } = canBeAsked(id);
  return isHost(where)
    ? replyThere(where, file(id, ''), hostKey(where), asked)
    : replyMac(file(id, ''), asked, heard, gone);
}
export const listRuns = (): Array<Run> =>
  folders(HOME())
    .filter((id) => existsSync(file(id, 'run.json')))
    .map(getRun);
export const trainedModels = (): Array<Run> =>
  listRuns()
    .filter((r) => r.status === 'trained')
    .sort((a, b) => (b.finished ?? '').localeCompare(a.finished ?? ''));
/** Takes away the folder of the run. What a provider keeps stays there. */
export function deleteModel(id: string): void {
  if (getRun(id).status !== 'trained') {
    throw new Error(`"${id}" is not a trained model.`);
  }
  rmSync(file(id, ''), { recursive: true });
}
const save = (next: Run): Run => {
  writeJson(file(next.id, 'run.json'), next);
  if (next.status === 'trained' || next.status === 'failed') {
    happened({
      on: 'training',
      note: `The training ${next.id} on the dataset ${next.dataset} ${next.status === 'trained' ? 'is finished' : `failed: ${next.error}`}.`,
    });
  }
  return next;
};

const macShape = compile(obj({ model: str(), revision: str() }, open)),
  hostedShape = compile(obj({ model: str() }, open));
const addOnShape = compile(obj({ num_layers: num(), lora_parameters: obj({ rank: num(), scale: num() }, open) }, open));
/** Read from the files of the run while they are all there. The dataset can change or go later. */
function madeOf(it: Run, programs?: ReadonlyArray<string>): Made {
  const { id, where, dataset, examples, settings, created, finished, provider_run } = it,
    system = readJsonl(file(id, 'dataset/train.jsonl'), exampleShape)[0]?.messages.find(
      (m) => m.role === 'system',
    )?.content;
  const version = listDatasets().some((d) => d.name === dataset)
    ? datasetVersions(dataset).find((v) => Date.parse(v.at) <= Date.parse(created))
    : undefined;
  const there = isHost(where) ? modelThere(file(id, '')) : null,
    job = where === 'prime' ? provider_run : there?.job;
  const trainings = [
    ...(it.continues?.made.trainings ?? []),
    {
      run: id,
      where,
      ...(job ? { job } : null),
      dataset,
      ...(version ? { version: { id: version.id, number: version.number } } : null),
      examples,
      settings,
      finished,
      ...(programs ? { programs: [...programs] } : null),
    },
  ];
  const learned = { ...(system === undefined ? null : { system }), trainings };
  if (where === 'mac') {
    const used = readJson(file(id, 'settings.json'), macShape),
      addOn = readJson(file(id, 'adapters/adapter_config.json'), addOnShape);
    return {
      folder: file(id, 'adapters'),
      base: used?.model ?? it.base_model,
      ...(used ? { revision: used.revision } : null),
      ...(addOn ? { lora: { ...addOn.lora_parameters, layers: addOn.num_layers } } : null),
      ...learned,
    };
  }
  if (where === 'prime') {
    return { base: it.base_model, ...learned };
  }
  return {
    ...(provider_run === null ? null : { name: provider_run }),
    base: readJson(file(id, 'settings.json'), hostedShape)?.model ?? it.base_model,
    ...(there?.rank === undefined ? null : { lora: { rank: there.rank } }),
    ...(there?.format === undefined ? null : { format: there.format }),
    ...(there?.sampler ? { sampler: there.sampler } : null),
    ...(there?.state ? { state: there.state } : null),
    ...(there?.start ? { start: there.start } : null),
    ...learned,
  };
}
const trained = (it: Run): Run =>
  save({
    ...it,
    status: 'trained',
    made: madeOf(it, it.where === 'prime' ? undefined : it.where === 'mac' ? HERE : THERE[it.where]),
  });
// Models from before this was kept. Which programs trained them is not known for sure, so that is left out.
everyone(() => {
  for (const id of folders(HOME())) {
    const it = readJson(file(id, 'run.json'), runShape);
    if (it?.status === 'trained' && !it.made) {
      writeJson(file(id, 'run.json'), { ...it, made: madeOf(it) });
    }
  }
});

const textIn = (row: Row, column: string): string => {
  const value = row[column];
  if (value === undefined || value === null || value === '') {
    throw new Error(`Row ${row.id} has no "${column}".`);
  }
  return typeof value === 'string' ? value : JSON.stringify(value);
};
/** The rows of a table that models are tested with: those marked as test, or all of them. */
export function testRows(dataset: string): Array<Row> {
  const rows = readRows(dataset),
    held = rows.filter((row) => row['split'] === 'test');
  return held.length ? held : rows;
}
/** What agent_rl is ordered with: its tasks say the rest. */
export interface TaskOrder {
  name: string;
  where: Where;
  dataset: string;
  benchmark?: string | undefined;
  base_model: string;
  continue_from?: string | undefined;
  settings: Settings;
}
export interface Order extends TaskOrder {
  prompt_column: string;
  /** Only rl and rejection sampling with graders can do without. */ answer_column?: string | undefined;
  system_prompt?: string | undefined;
}
/** The finished model that a training goes on from. Only its weights are taken over, and it stays as it is. */
function begunFrom({ continue_from: id, where, base_model }: TaskOrder): Run['continues'] {
  if (id === undefined) {
    return undefined;
  }
  const it = getRun(id),
    { made } = it,
    at = `${where === 'mac' ? 'on' : 'at'} ${nameOf(where)}`;
  if (where === 'prime') {
    throw new Error('A training at Prime Intellect cannot go on from an earlier model from here.');
  }
  if (it.status !== 'trained' || !made) {
    throw new Error(`"${id}" is not a finished model, so no training can go on from it.`);
  }
  if (it.where !== where) {
    throw new Error(
      `"${id}" was trained ${it.where === 'mac' ? 'on' : 'at'} ${nameOf(it.where)}, and its weights are not moved. A training ${at} cannot go on from it.`,
    );
  }
  if (it.base_model !== base_model) {
    throw new Error(
      `"${id}" was trained from ${it.base_model}. A training that goes on from it has to name the same base model.`,
    );
  }
  if (
    where === 'mac' &&
    (made.revision !== modelHere(base_model).revision || !existsSync(file(id, 'adapters/adapters.safetensors')))
  ) {
    throw new Error(`"${id}" was trained from another version of ${base_model}, or its weights are gone. Start anew.`);
  }
  if (where === 'fireworks' && (!made.state || over30Days(it))) {
    throw new Error(
      made.state
        ? `Fireworks keeps what a training goes on from for 30 days, and they are over for "${id}".`
        : `"${id}" was trained before PTA kept what a training at Fireworks goes on from.`,
    );
  }
  return { run: id, made };
}
/** What a test would be worth nothing with: a model looks better than it is on what it learned from, also in an earlier training. */
function unseen(
  tests: ReadonlyArray<{ id: string; prompt: string; sources: ReadonlyArray<string> }>,
  from: Run['continues'],
): void {
  if (!from) {
    return;
  }
  const earlier = learnedOf(from.run),
    prompts = new Set(earlier.prompts),
    sources = new Set(earlier.sources),
    both = tests.filter((t) => prompts.has(t.prompt) || t.sources.some((s) => sources.has(s)));
  if (both.length) {
    throw new Error(
      `"${from.run}" has learned already, in this or an earlier training, from ${both.length} of the ${tests.length} rows or tasks it would be tested with: ${both
        .slice(0, 20)
        .map((t) => t.id)
        .join(', ')}. Test it with others, or start anew.`,
    );
  }
}
export function prepare(order: Order | TaskOrder): Run {
  const { name, where, dataset, settings } = order;
  if (existsSync(file(name, 'run.json'))) {
    throw new Error(`A training "${name}" exists already. Choose another name.`);
  }
  const { base_model } = order;
  if (where === 'mac' && modelHere(base_model).on && settings.technique) {
    throw new Error(
      'A decision model picks an answer and writes none, so it learns only from rows with their answers (sft).',
    );
  }
  if (!/^[\w.-]+\/[\w.:-]+$/.test(base_model)) {
    throw new Error('Name the base model as on Hugging Face: owner/model.');
  }
  const from = begunFrom(order),
    examples = settings.technique === 'agent_rl' ? tasksOf(order, from) : rowsOf(order, base_model, from);
  if (from) {
    writeJson(file(name, 'earlier.json'), learnedOf(from.run));
    if (where === 'mac') {
      cpSync(file(from.run, 'adapters'), file(name, 'start'), { recursive: true });
    }
  }
  return save({
    id: name,
    ...(from ? { continues: from } : null),
    where,
    dataset,
    base_model,
    examples,
    settings,
    created: new Date().toISOString(),
    status: 'prepared',
    provider_run: null,
    finished: null,
    error: null,
  });
}
const tasksShape = compile(
  obj({ train: arr(obj({ name: str(), folder: str() })), test: arr(obj({ name: str(), folder: str() })) }),
);
/** The tasks of a run that practises on Harbor tasks. Null: it learns from rows. */
const tasksIn = (id: string) => readJson(file(id, 'tasks.json'), tasksShape);
/** As for a score, every task must have passed its check: a task that its own solution does not solve rewards nothing. */
function passed(set: string): Array<string> {
  const all = listTasks(set),
    bad = all.filter((t) => !t.check?.passed);
  if (!all.length || bad.length) {
    throw new Error(
      all.length
        ? `These tasks of ${set} have not passed their check: ${bad.map((t) => t.name).join(', ')}.`
        : `There are no tasks in ${set}.`,
    );
  }
  return all.map((t) => t.name);
}
const textOf = (folder: string): string =>
    instructionsIn(folder)
      .map((i) => i.text)
      .join('\n'),
  told = (set: string, task: string): string => textOf(taskHome(set, task));
const testsIn = (set: string, tasks: ReadonlyArray<string>) =>
  tasks.map((t) => ({ id: t, prompt: told(set, t), sources: readTask(set, t).sources }));
const some = (n: number, test = ''): string => `${n} ${test}${n === 1 ? 'task' : 'tasks'}`;
/**
 * agent_rl practises on the tasks themselves. The run gets a copy of them:
 * the tasks of a public dataset lie in a folder that is gone when the server ends, and the training goes on without the server.
 */
function tasksOf({ name, where, dataset, benchmark }: TaskOrder, from: Run['continues']): number {
  if (where !== 'mac' && where !== 'tinker' && where !== 'fireworks') {
    throw new Error('Tasks are practised on on this Mac, at Tinker or at Fireworks only.');
  }
  const train = passed(dataset),
    tests = benchmark === undefined ? [] : passed(benchmark);
  if (benchmark !== undefined) {
    // A model that practised on the benchmark would look better on it than it is.
    const sources = new Set(sourcesBehind(benchmark)),
      known = new Set(tests.map((t) => told(benchmark, t)));
    const both = train.filter(
      (t) => readTask(dataset, t).sources.some((s) => sources.has(s)) || known.has(told(dataset, t)),
    );
    if (both.length) {
      throw new Error(
        `${both.length} tasks of ${dataset} are also in the benchmark ${benchmark}: ${both.slice(0, 20).join(', ')}. Remove them first.`,
      );
    }
  }
  unseen(benchmark === undefined ? [] : testsIn(benchmark, tests), from);
  writeJson(file(name, 'learned.json'), {
    prompts: train.map((t) => told(dataset, t)),
    sources: train.flatMap((t) => readTask(dataset, t).sources),
  });
  const copy = (set: string, part: string) => (task: string) => {
    const folder = file(name, join('tasks', part, task));
    cpSync(taskHome(set, task), folder, { recursive: true });
    return { name: task, folder };
  };
  writeJson(file(name, 'tasks.json'), {
    train: train.map(copy(dataset, 'train')),
    test: tests.slice(0, MOST_TESTS).map(copy(benchmark ?? dataset, 'test')),
  });
  return train.length;
}
/** After which steps the test rows are answered on the way: four times, or fewer in a short training. */
const testAt = (id: string, { max_steps }: Settings): Array<number> | undefined =>
  existsSync(file(id, 'tested.json'))
    ? [...new Set([1, 2, 3, 4].map((n) => Math.round((max_steps * n) / 5)))].filter(
        (step) => step > 0 && step < max_steps,
      )
    : undefined;
/** What a decision model chooses from. */
function answersIn(rows: ReadonlyArray<Row>, column: string): Array<string> {
  const all = [...new Set(rows.map((row) => textIn(row, column)))].sort();
  if (!answerColumns(rows).includes(column) || all.length < 2) {
    throw new Error(`A decision model chooses from a short list of answers, and "${column}" holds none. Take an LLM.`);
  }
  return all;
}
const answersShape = compile(obj({ answers: opt(arr(str())) }, open));
function rowsOf(order: Order | TaskOrder, base_model: string, from: Run['continues']): number {
  if (!('prompt_column' in order)) {
    throw new Error('Name the prompt column and the answer column.');
  }
  const { name, where, dataset, benchmark, prompt_column, answer_column, system_prompt, settings } = order;
  const needed = answer_column ?? '';
  if (!needed && !settings.graders) {
    throw new Error('Name the answer_column, or graders.');
  }
  const rows = readRows(dataset);
  const train = rows.filter((row) => row['split'] !== 'test');
  if (!train.length) {
    throw new Error('There is no row to train on.');
  }
  // A public dataset can be both, when it is split.
  const other = benchmark === dataset ? undefined : benchmark;
  const tests =
    other === undefined || getDataset(other).kind === 'harbor'
      ? rows.filter((row) => row['split'] === 'test')
      : testRows(other);
  if (other !== undefined) {
    // A model that learned from the benchmark would look better on it than it is.
    const sources = new Set(sourcesBehind(other)),
      prompts = new Set(tests.map((row) => textIn(row, prompt_column)));
    const both = train.filter(
      (row) => row.sources.some((s) => sources.has(s)) || prompts.has(textIn(row, prompt_column)),
    );
    if (both.length) {
      throw new Error(
        `${both.length} rows of ${dataset} are also in the benchmark ${other}: ${both
          .slice(0, 20)
          .map((row) => row.id)
          .join(', ')}. Remove them first.`,
      );
    }
  }
  unseen(
    [
      ...tests.map((row) => ({ id: row.id, prompt: textIn(row, prompt_column), sources: row.sources })),
      ...(other !== undefined && getDataset(other).kind === 'harbor'
        ? testsIn(
            other,
            listTasks(other).map((t) => t.name),
          )
        : []),
    ],
    from,
  );
  const answers = where === 'mac' && modelHere(base_model).on ? answersIn([...rows, ...tests], needed) : undefined;
  const system = system_prompt ? [{ role: 'system', content: system_prompt }] : [];
  const exampleOf = (row: Row) => ({
    messages: [
      ...system,
      { role: 'user', content: textIn(row, prompt_column) },
      { role: 'assistant', content: needed && textIn(row, needed) },
    ],
  });
  const examples = train.map(exampleOf);
  write(file(name, 'dataset/train.jsonl'), toJsonl(examples));
  // A script that grades gets the whole row.
  if (settings.graders) {
    write(file(name, 'rows.jsonl'), toJsonl(train));
  }
  writeJson(file(name, 'learned.json'), {
    prompts: train.map((row) => textIn(row, prompt_column)),
    sources: train.flatMap((row) => row.sources),
  });
  if (where !== 'prime') {
    const some = tests.slice(0, MOST_TESTS),
      set = other !== undefined && getDataset(other).kind === 'table' ? other : dataset;
    write(file(name, 'test.jsonl'), toJsonl(some.map(exampleOf)));
    // Together takes the whole job, so nothing can be asked on the way.
    if (where !== 'together' && some.length && answerColumns(readRows(set)).includes(needed)) {
      writeJson(file(name, 'tested.json'), {
        dataset: set,
        version: datasetVersions(set)[0]?.id ?? '',
        ids: some.map((row) => row.id),
      });
    }
    if (where === 'mac') {
      writeJson(file(name, 'settings.json'), {
        ...settingsOf(base_model, answers),
        system,
        ...settings,
        test_at: testAt(name, settings),
      });
    }
  } else {
    write(
      file(name, 'config.toml'),
      `mode = "sft"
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
`,
    );
  }
  return examples.length;
}

/** The model learns from what it does itself, in the loop of hosted.py, also on this Mac. */
const practises = ({ settings: { technique } }: Run): boolean => technique === 'rl' || technique === 'agent_rl';
/** The question to the person before anything starts. `grading`: what the graders of the answers do and cost, `away`: whether that sends something elsewhere (grading.ts). */
export async function question(id: string, grading = '', away = false): Promise<string> {
  const it = getRun(id);
  const { technique, samples = 0, max_tokens = 0, max_steps, batch_size } = it.settings,
    picks = technique === 'rejection_sampling',
    tasks = tasksIn(id),
    here = it.where === 'mac';
  // A rejection sampling learns from answers of its own, and each may get as long as allowed: 4 characters a token.
  if (here && !practises(it)) {
    return `Train "${id}" on this Mac? It ${it.continues ? `goes on from "${it.continues.run}", which was trained from` : 'teaches'} ${it.base_model}, ${it.continues ? 'and learns' : 'which learns'} from ${it.examples} ${picks ? 'prompts' : 'examples'} from ${it.dataset}${picks ? picking(it.settings) : ''}${tested(testAt(id, it.settings))}. ${macQuestion(it.base_model, readFileSync(file(id, 'dataset/train.jsonl'), 'utf8').length + it.examples * (readJson(file(id, 'settings.json'), answersShape)?.answers ?? []).join('').length + (picks ? it.examples * max_tokens * 4 : 0), (max_steps * batch_size) / it.examples, picks ? it.examples * samples * max_tokens : 0, away)}${grading}`;
  }
  if (it.where !== 'prime') {
    const todo = await planOf(it),
      base = here ? modelHere(it.base_model) : null;
    const from = it.continues?.made;
    // mac.py asks the trained model later, and needs to know which files it is. On this Mac the earlier add-on lies in the folder of the run.
    writeJson(
      file(id, 'settings.json'),
      here
        ? {
            ...todo,
            ...settingsOf(it.base_model),
            system: tasks
              ? []
              : (readJsonl(file(id, 'dataset/train.jsonl'), exampleShape)[0]?.messages ?? []).filter(
                  (m) => m.role === 'system',
                ),
          }
        : {
            ...todo,
            ...(from
              ? {
                  start: {
                    path: it.where === 'fireworks' ? from.state : from.name,
                    rank: from.lora?.rank,
                    format: from.format,
                  },
                }
              : null),
          },
    );
    const sends = tasks
      ? `runs ${some(tasks.train.length)} from ${it.dataset}${tasks.test.length ? ` and ${some(tasks.test.length, 'test ')}` : ''} in Docker on this computer${here ? '' : `, sends their instructions and what their commands print to ${nameOf(it.where)}`}`
      : `${here ? 'practises on' : 'sends'} ${it.examples} ${picks ? 'prompts' : 'examples'} from ${it.dataset}${here || it.where === 'together' ? '' : ' and its test rows'}`;
    return `${here ? `Train "${id}" on this Mac` : `Start training "${id}" at ${nameOf(it.where)}`}? It ${sends}, ${hostedQuestion(it.where, todo, it.continues?.run, away)}${grading}${base && !downloaded(base) ? ` First it downloads the open model, ${base.gb} GB.` : ''}`;
  }
  return `Start training "${id}" at Prime Intellect? It uploads ${it.examples} examples from ${it.dataset}, trains ${it.base_model} for ${it.settings.max_steps} steps and costs ${await price()}.`;
}
async function planOf(it: Run) {
  const { where } = it,
    tasks = tasksIn(it.id);
  // On this Mac only practice goes this way.
  if (where === 'prime' || (where === 'mac' && !practises(it))) {
    throw new Error('This training needs no such plan.');
  }
  const gone = missingThere();
  if (gone !== null) {
    throw new Error(gone);
  }
  if (tasks) {
    return plan(where, it.id, it.base_model, {
      examples: tasks.train.length,
      characters: 0,
      tests: tasks.test.length,
      testCharacters: 0,
      settings: it.settings,
    });
  }
  const text = (name: string) => readJsonl(file(it.id, name), exampleShape),
    length = (all: ReturnType<typeof text>) =>
      all.reduce((sum, e) => sum + e.messages.reduce((n, m) => n + m.content.length, 0), 0);
  const train = text('dataset/train.jsonl'),
    tests = text('test.jsonl');
  return plan(where, it.id, it.base_model, {
    examples: train.length,
    characters: length(train),
    tests: tests.length,
    testCharacters: length(tests),
    testAt: testAt(it.id, it.settings),
    settings: it.settings,
  });
}
async function price(): Promise<string> {
  const { onDemand = [] } = answerOf(gpus, await must('train', 'gpus', '-o', 'json'));
  const best = onDemand.filter((g) => !g.atCapacity).sort((a, b) => a.pricePerGpuHour - b.pricePerGpuHour)[0];
  return best ? `from $${best.pricePerGpuHour.toFixed(2)} per GPU hour (${best.gpuType})` : 'no price available now';
}
/** Two models at once would not fit in the memory of a Mac. */
export const trainsHere = (): boolean =>
  everyone(listRuns)
    .flat()
    .some((r) => r.where === 'mac' && r.status === 'running');
export async function start(id: string): Promise<Run> {
  const it = getRun(id);
  if (it.status !== 'prepared') {
    throw new Error(`"${id}" was started already.`);
  }
  if (it.where === 'mac') {
    if (trainsHere()) {
      throw new Error('Another model is training on this Mac now. One at a time.');
    }
    return save({ ...it, status: 'running', provider_run: String(startMac(file(id, ''), practises(it))) });
  }
  if (it.where !== 'prime') {
    return save({
      ...it,
      status: 'running',
      provider_run: String(startThere(it.where, file(id, ''), hostKey(it.where))),
    });
  }
  const volume = `pta-${id}`;
  await must('volumes', 'create', volume, '--size', '100Gi', '--no-warm');
  await must('volumes', 'put', volume, file(id, 'dataset'), `datasets/${id}`);
  await must('train', 'validate', file(id, 'config.toml'));
  const answer = answerOf(
    anObject,
    await must('train', file(id, 'config.toml'), '--volume', volume, '--yes', '-o', 'json'),
  );
  const provider_run = stringIn(answer, 'runId') ?? stringIn(answer, 'id') ?? stringIn(answer['run'], 'id');
  if (provider_run === undefined) {
    throw new Error('Prime Intellect named no run. Look at its dashboard before you try again: a run may be going.');
  }
  return save({ ...it, status: 'running', provider_run });
}
const hostKey = (where: Host): string => {
  const found = keyOf(where);
  if (found === null) {
    throw new Error(`${nameOf(where)} is not connected.`);
  }
  return found;
};
export async function refresh(): Promise<void> {
  // A job that lost our process is watched again. It is not started anew: hosted.py finds its number.
  for (const it of listRuns()) {
    if (
      it.where === 'together' &&
      it.status === 'running' &&
      connected('together') &&
      !alive(file(it.id, ''), Number(it.provider_run))
    ) {
      save({ ...it, provider_run: String(startThere('together', file(it.id, ''), hostKey('together'))) });
    }
  }
  if (!connected('prime')) {
    return;
  }
  for (const it of listRuns().filter((r) => r.where === 'prime' && r.status === 'running')) {
    const { status } = answerOf(state, await must('train', 'get', it.provider_run ?? '', '-o', 'json')).run;
    if (status === 'COMPLETED') {
      trained({ ...it, finished: new Date().toISOString() });
    } else if (status === 'FAILED' || status === 'STOPPED') {
      save({
        ...it,
        status: 'failed',
        finished: new Date().toISOString(),
        error: `Prime Intellect says ${status.toLowerCase()}.`,
      });
    }
  }
}
