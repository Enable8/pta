import type { JsonObject, JsonValue } from '@earendil-works/pi-ai';
import { arr, bool, compile, lit, map, nullable, num, obj, oneOf, opt, str, tuple, union, unknown, unsafe } from '@earendil-works/pi-schema';
import type { Static, Validator } from '@earendil-works/pi-schema';

/**
 * The form of everything that is kept in a file or sent to the page. The types come from here too, and `read` checks a
 * value where it comes in. The page uses this file as well, so nothing here may need Node.
 */
export type { JsonObject, JsonValue };

/** Fields that are not named here are let through. */
export const open = { open: true } as const;
/** Any JSON. It is read with JSON.parse, so there is nothing left to check. */
export const json = unsafe<JsonValue>(unknown());

export function read<T>(shape: Validator<T>, value: unknown, what: string): T {
  if (shape.check(value)) { return value; }
  const [first] = shape.errors(value);
  throw new Error(`${what} does not have the expected form${first ? ` (${first.path || '/'}: ${first.message})` : ''}.`);
}
export const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
/** One field of JSON whose form is not known. */
export const fieldIn = (value: JsonValue | undefined, name: string): JsonValue | undefined => (isObject(value) ? value[name] : undefined);
export const stringIn = (value: JsonValue | undefined, name: string): string | undefined => { const it = fieldIn(value, name); return typeof it === 'string' ? it : undefined; };
export const numberIn = (value: JsonValue | undefined, name: string): number | undefined => { const it = fieldIn(value, name); return typeof it === 'number' ? it : undefined; };
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const anObject = compile(map(json)), strings = compile(arr(str())), texts = compile(map(str())), stringLists = compile(map(arr(str())));

// Connectors, the team and its skills

const connector = { id: str(), name: str(), description: str() };
export type Connector = Static<typeof connectorSchema>;
const connectorSchema = obj(connector, open);
export const connectorsShape = compile(arr(connectorSchema)), connectorPages = compile(arr(obj({ ...connector, added: bool() }, open)));
export type ConnectorPage = Connector & { added: boolean };

export type RecordRow = { id: string; type: string } & JsonObject;
export const recordShape = compile(unsafe<RecordRow>(obj({ id: str(), type: str() }, open)));

const agent = obj({ id: str(), name: str(), description: str(), model: str() }, open);
export type Agent = Static<typeof agent>;
export const agentsShape = compile(arr(agent));

const skill = obj({ id: str(), name: str(), description: str(), body: str(), agents: arr(str()) }, open);
export type Skill = Static<typeof skill>;
export const skillsShape = compile(arr(skill));

const about = obj({ meta: map(str()), body: str() }, open);
const provider = obj({ id: str(), name: str(), logo: str(), keys: str(), env: str(), about, connected: nullable(oneOf(['key', 'env'])) }, open);
const providers = obj({ local: obj({ about, missing: nullable(str()) }, open), hosted: arr(provider) }, open);
export type About = Static<typeof about>;
export type Provider = Static<typeof provider>;
export const providersShape = compile(providers);

// Datasets

const dataset = { name: str(), description: str(), created: str() }, kind = oneOf(['table', 'harbor']), datasetSchema = obj({ ...dataset, kind }, open);
export type Kind = Static<typeof kind>;
export type Dataset = Static<typeof datasetSchema>;
export const datasetShape = compile(datasetSchema), datasetsShape = compile(arr(obj({ ...dataset, kind, size: num() }, open)));

export type Row = { id: string; sources: Array<string> } & JsonObject;
const row = unsafe<Row>(obj({ id: str(), sources: arr(str()) }, open));
export const rowShape = compile(row);

const check = obj({ passed: bool(), report: str(), at: str() }, open), task = obj({ name: str(), title: str(), check: nullable(check) }, open);
export type Check = Static<typeof check>;
export type Task = Static<typeof task>;
export const checksShape = compile(map(check));

const spread = obj({ column: str(), values: arr(tuple([str(), num()])) }, open);
export type Spread = Static<typeof spread>;
const datasetPage = union([
  obj({ ...dataset, kind: lit('table'), scorable: bool(), columns: arr(str()), total: num(), spread: arr(spread), rows: arr(row) }, open),
  obj({ ...dataset, kind: lit('harbor'), scorable: bool(), tasks: arr(task) }, open),
]);
export type DatasetPage = Static<typeof datasetPage>;
export const datasetPageShape = compile(datasetPage);
const taskPage = obj({ name: str(), readme: str(), instruction: str(), files: arr(str()), sources: arr(str()), check: nullable(check) }, open);
export type TaskPage = Static<typeof taskPage>;
export const taskPageShape = compile(taskPage), taskFileShape = compile(obj({ text: str() }, open));

/** One change to a dataset. The id is that of the commit, the number counts from the first. */
const version = obj({ id: str(), number: num(), at: str(), what: str() }, open), someRows = obj({ total: num(), first: arr(row) }, open);
export type Version = Static<typeof version>;
export const versionsShape = compile(arr(version));
const changedRow = obj({ id: str(), columns: arr(obj({ column: str(), before: json, after: json }, open)) }, open);
const changes = union([
  obj({ kind: lit('table'), added: someRows, removed: someRows, changed: obj({ total: num(), first: arr(changedRow) }, open) }, open),
  obj({ kind: lit('harbor'), files: arr(obj({ path: str(), patch: str() }, open)) }, open),
]);
export type Changes = Static<typeof changes>;
export const changesShape = compile(changes);

/** How one model did on one version of a dataset. A case is a row or a task, and its score is between 0 and 1. */
const scoreCase = obj({ id: str(), score: num(), said: str(), cost: num(), seconds: num() }, open);
const score = { model: str(), name: str(), at: str(), version: str() }, scoreSchema = obj({ ...score, cases: arr(scoreCase) }, open);
export type ScoreCase = Static<typeof scoreCase>;
export type Score = Static<typeof scoreSchema>;
export const scoresShape = compile(arr(scoreSchema));
/** `success` is the mean of the scores, `cost` in dollars and `seconds` are those of one case. */
const place = obj({ ...score, cases: num(), success: num(), cost: num(), seconds: num() }, open);
export type Place = Static<typeof place>;
export const scoreboardShape = compile(obj({ newest: num(), versions: arr(obj({ number: num(), places: arr(place) }, open)) }, open));

// Training

const settings = obj({ max_steps: num(), learning_rate: num(), batch_size: num(), seq_len: num() }, open);
const run = {
  id: str(), where: oneOf(['mac', 'prime']), dataset: str(), base_model: str(), examples: num(), settings, created: str(),
  status: oneOf(['prepared', 'running', 'trained', 'failed']), provider_run: nullable(str()), finished: nullable(str()), error: nullable(str()),
};
const progress = obj({ step: num(), phase: oneOf(['before', 'training', 'after']), loss: opt(nullable(num())) }, open);
const tests = arr(obj({ prompt: str(), right: str(), before: str(), after: str() }, open));
const runSchema = obj(run, open), runDetails = obj({ ...run, progress: nullable(progress), tests: nullable(tests) }, open), answer = obj({ before: str(), after: str() }, open);
export type Settings = Static<typeof settings>;
export type Run = Static<typeof runSchema>;
export type RunDetails = Static<typeof runDetails>;
/** What a model says before and after its training. */
export type Answer = Static<typeof answer>;
export const runShape = compile(runSchema), runsShape = compile(arr(runSchema)), runDetailsShape = compile(runDetails), progressShape = compile(progress), testsShape = compile(tests), answerShape = compile(answer), timedShape = compile(arr(obj({ said: str(), seconds: num() }, open)));

// Chats

const chat = { id: str(), title: str(), created: str(), model: opt(str()) }, chatSchema = obj(chat, open), chatInfo = obj({ ...chat, state: oneOf(['asks', 'working', 'rests']), agents: num() }, open);
export type Chat = Static<typeof chatSchema>;
export type ChatInfo = Static<typeof chatInfo>;
/** A model that the lead of a new chat can use. */
const choice = obj({ id: str(), name: str() }, open);
export type Choice = Static<typeof choice>;
export const chatShape = compile(chatSchema), chatsShape = compile(arr(chatInfo)), choicesShape = compile(arr(choice));

const block = union([obj({ type: lit('text'), text: str() }), obj({ type: lit('thinking'), text: str() }), obj({ type: lit('call'), id: str(), name: str(), args: map(json) })]);
const item = union([
  obj({ id: num(), type: lit('user'), text: str() }),
  obj({ id: num(), type: lit('assistant'), blocks: arr(block), error: nullable(str()) }),
  obj({ id: num(), type: lit('result'), call: str(), text: str(), failed: bool(), details: json }),
]);
const live = obj({ busy: bool(), blocks: arr(block), calls: arr(obj({ id: str(), task: nullable(num()), status: str(), details: json })), note: nullable(str()), cost: num() });
const update = obj({ items: arr(item), live, conversation: nullable(num()) });
export type Block = Static<typeof block>;
export type Item = Static<typeof item>;
export type Live = Static<typeof live>;
export type Update = Omit<Static<typeof update>, 'conversation'>;
export const updateShape = compile(update);
