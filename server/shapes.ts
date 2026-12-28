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
/** Something a person types before a system can be added. `login`: a part of the login, not of the address. */
const ask = obj({ id: str(), name: str(), example: opt(str()), secret: opt(bool()), login: opt(bool()) }, open);
export type Ask = Static<typeof ask>;
export const connectorsShape = compile(arr(connectorSchema)), connectorPages = compile(arr(obj({ ...connector, added: bool(), asks: arr(ask) }, open)));
export type ConnectorPage = Connector & { added: boolean; asks: Array<Ask> };
/** What the browser needs to connect a system by itself. */
const connect = obj({ token: str(), integration: str(), host: str() }, open);
export type Connect = Static<typeof connect>;
export const connectShape = compile(connect);
const account = obj({ logins: arr(oneOf(['google', 'github'])), name: nullable(str()) }, open);
export const accountShape = compile(account), signInShape = compile(obj({ url: str() }, open));

export type RecordRow = { id: string; type: string } & JsonObject;
export const recordShape = compile(unsafe<RecordRow>(obj({ id: str(), type: str() }, open)));

const called = { calls: num(), last: nullable(str()) };
/** Whose file it is: ours, ours with the changes of the person, or one the person made. */
const origin = oneOf(['built-in', 'changed', 'own']);
const agent = obj({ id: str(), name: str(), description: str(), model: str(), prompt: str(), tools: arr(str()), skills: arr(str()), mcp: arr(str()), turns: num(), origin }, open);
export type Agent = Static<typeof agent>;
export const agentsShape = compile(arr(agent)), agentShape = compile(agent);
/** What the page can change of an agent. Only what is named changes. */
const agentEdit = obj({ name: opt(str()), description: opt(str()), model: opt(str()), prompt: opt(str()), tools: opt(arr(str())), skills: opt(arr(str())), mcp: opt(arr(str())), turns: opt(num()) });
export type AgentEdit = Static<typeof agentEdit>;
export const agentEditShape = compile(agentEdit);

const skill = obj({ id: str(), name: str(), description: str(), body: str(), origin, ...called }, open), skillEdit = obj({ name: opt(str()), description: opt(str()), body: opt(str()) });
export type Skill = Static<typeof skill>;
export type SkillEdit = Static<typeof skillEdit>;
/** `missed`: skills that agents asked for and that do not exist. */
export const skillsShape = compile(obj({ skills: arr(skill), missed: arr(obj({ id: str(), ...called }, open)) }, open)), skillShape = compile(skill), skillEditShape = compile(skillEdit);
/** What one version of an agent or a skill changed, as the lines of a patch. */
export const patchShape = compile(obj({ patch: str() }, open));

/** A tool that a person made. Commands and scripts run in the sandbox of the agent, never on this computer. `{name}` in a text stands for a parameter. */
export const customTool = obj({
  name: str(), description: str(), kind: oneOf(['command', 'script', 'http']), parameters: arr(obj({ name: str(), description: str(), type: oneOf(['string', 'number', 'boolean']), required: bool() })),
  /** The command, the Python script, or the body of the request. */
  text: str(), method: opt(oneOf(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])), url: opt(str()), header: opt(str()), ask: bool(), seconds: num(),
});
export type CustomTool = Static<typeof customTool>;
export const customToolShape = compile(customTool);
const toolRow = obj({ name: str(), description: str(), custom: nullable(customTool), keyed: bool(), ...called }, open);
export type ToolRow = Static<typeof toolRow>;
export const toolsShape = compile(arr(toolRow));

/** A server of tools at a web address. `ask`: the person says yes to each call. The key itself never goes to the page. */
const mcpServer = { id: str(), name: str(), url: str(), header: str(), ask: bool(), tools: arr(obj({ name: str(), description: str() }, open)), checked: nullable(str()), error: nullable(str()) };
const mcpPage = obj({ ...mcpServer, keyed: bool() }, open);
export type McpServer = Static<typeof mcpPage>;
export const mcpShape = compile(arr(mcpPage));
export const mcpEditShape = compile(obj({ name: opt(str()), url: opt(str()), header: opt(str()), key: opt(str()), ask: opt(bool()) }));

/** Starts an agent without a message from the person. `one`: always in the same project, one run after the other. `new`: a project each time. */
const triggerEdit = { on: oneOf(['schedule', 'project', 'dataset', 'training', 'call']), minutes: num(), tools: arr(str()), message: str(), where: oneOf(['one', 'new']), enabled: bool() };
const trigger = obj({ ...triggerEdit, id: str(), agent: str(), last: nullable(str()), chat: nullable(str()) }, open);
export type Trigger = Static<typeof trigger>;
export type TriggerEdit = Omit<Trigger, 'id' | 'agent' | 'last' | 'chat'>;
export const triggersShape = compile(arr(trigger)), triggerEditShape = compile(obj(triggerEdit));

const about = obj({ meta: map(str()), body: str() }, open);
const keyed = { id: str(), name: str(), logo: str(), keys: str(), env: str(), connected: nullable(oneOf(['key', 'env'])) };
const provider = obj({ ...keyed, about }, open), searchProvider = obj({ ...keyed, about: str(), price: str() }, open);
const providers = obj({ local: obj({ about, missing: nullable(str()) }, open), hosted: arr(provider) }, open);
export type About = Static<typeof about>;
export type Provider = Static<typeof provider>;
export type SearchProvider = Static<typeof searchProvider>;
export const providersShape = compile(providers), searchProvidersShape = compile(arr(searchProvider));

// Datasets

const hub = oneOf(['huggingface', 'harbor']);
/** Where a public dataset lies, and in which version. Nothing of it is kept here. A table can be split by a rule, which is worked out anew each time. */
const from = obj({ hub, id: str(), version: str(), part: opt(str()), size: num(), split: opt(obj({ share: num(), group_by: opt(str()) }, open)) }, open);
export type From = Static<typeof from>;
const dataset = { name: str(), description: str(), created: str(), from: opt(from) }, kind = oneOf(['table', 'harbor']), datasetSchema = obj({ ...dataset, kind }, open);
export type Kind = Static<typeof kind>;
export type Dataset = Static<typeof datasetSchema>;
export const datasetShape = compile(datasetSchema), datasetsShape = compile(arr(obj({ ...dataset, kind, size: num() }, open)));

export type Row = { id: string; sources: Array<string> } & JsonObject;
const row = unsafe<Row>(obj({ id: str(), sources: arr(str()) }, open));
export const rowShape = compile(row);

const check = obj({ passed: bool(), report: str(), at: str() }, open), task = obj({ name: str(), title: str(), description: str(), check: nullable(check) }, open);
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
const taskPage = obj({ name: str(), description: str(), readme: str(), instructions: arr(obj({ step: str(), text: str() }, open)), files: arr(str()), sources: arr(str()), check: nullable(check) }, open);
export const aboutTaskShape = compile(obj({ task: opt(obj({ description: opt(str()) }, open)), steps: opt(arr(obj({ name: str() }, open))) }, open));
export type TaskPage = Static<typeof taskPage>;
export const taskPageShape = compile(taskPage), taskFileShape = compile(obj({ text: str() }, open));

/** A public dataset that can be imported. A part is a subset with columns of its own. */
const hubDataset = obj({ hub, id: str(), description: str(), facts: arr(str()) }, open), part = obj({ name: str(), rows: num() }, open);
export type Hub = Static<typeof hub>;
export type HubDataset = Static<typeof hubDataset>;
export type Part = Static<typeof part>;
export const hubShape = compile(hub), hubDatasetsShape = compile(arr(hubDataset)), partsShape = compile(arr(part)), madeShape = compile(datasetSchema);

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
  id: str(), where: oneOf(['mac', 'prime', 'fireworks', 'together', 'tinker']), dataset: str(), base_model: str(), examples: num(), settings, created: str(),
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

/** `agent` and `trigger`: only in a chat that a trigger started. */
const chat = { id: str(), title: str(), created: str(), model: opt(str()), agent: opt(str()), trigger: opt(str()) }, chatSchema = obj(chat, open), chatInfo = obj({ ...chat, state: oneOf(['asks', 'working', 'rests']), agents: num() }, open);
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
