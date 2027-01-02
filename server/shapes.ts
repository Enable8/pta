import type { JsonObject, JsonValue } from '@earendil-works/pi-ai';
import {
  arr,
  bool,
  compile,
  lit,
  map,
  nullable,
  num,
  obj,
  oneOf,
  opt,
  str,
  tuple,
  union,
  unknown,
  unsafe,
} from '@earendil-works/pi-schema';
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
  if (shape.check(value)) {
    return value;
  }
  const [first] = shape.errors(value);
  throw new Error(
    `${what} does not have the expected form${first ? ` (${first.path || '/'}: ${first.message})` : ''}.`,
  );
}
export const isObject = (value: JsonValue | undefined): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
/** One field of JSON whose form is not known. */
export const fieldIn = (value: JsonValue | undefined, name: string): JsonValue | undefined =>
  isObject(value) ? value[name] : undefined;
/** The same through several levels: `state.name`. */
export const fieldAt = (value: JsonValue | undefined, path: string): JsonValue | undefined =>
  fieldIn(value, path) ?? path.split('.').reduce(fieldIn, value);
export const stringIn = (value: JsonValue | undefined, name: string): string | undefined => {
  const it = fieldIn(value, name);
  return typeof it === 'string' ? it : undefined;
};
export const numberIn = (value: JsonValue | undefined, name: string): number | undefined => {
  const it = fieldIn(value, name);
  return typeof it === 'number' ? it : undefined;
};
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export const anObject = compile(map(json)),
  strings = compile(arr(str())),
  texts = compile(map(str())),
  stringLists = compile(map(arr(str())));

// Connectors, the team and its skills

/** A system that Nango signs in to. `managed`: with an app of Nango's. `client`: with one that the person registered. */
const through = obj({
  integration: str(),
  managed: opt(bool()),
  client: opt(bool()),
  scopes: opt(str()),
  tools: arr(str()),
});
export type Through = Static<typeof through>;
/** `asks`: what the person types first. Without anything, the login of the system is enough. */
const connector = obj({
  id: str(),
  name: str(),
  description: str(),
  url: opt(str()),
  asks: arr(oneOf(['address', 'client'])),
  example: opt(str()),
  scopes: opt(str()),
  nango: opt(through),
});
export type Connector = Static<typeof connector>;
export const connectorsShape = compile(arr(connector));
const account = obj({ logins: arr(oneOf(['google', 'github'])), name: nullable(str()) }, open);
export const accountShape = compile(account),
  signInShape = compile(obj({ url: str() }, open));

export type RecordRow = { id: string; type: string } & JsonObject;
const record = unsafe<RecordRow>(obj({ id: str(), type: str() }, open));
export const recordShape = compile(record),
  keptRecordShape = compile(obj({ source: str(), record }));

const called = { calls: num(), last: nullable(str()) };
/** Whose file it is: ours, ours with the changes of the person, or one the person made. */
const origin = oneOf(['built-in', 'changed', 'own']);
/** Without an effort the model does what it does by itself. */
const agent = obj(
  {
    id: str(),
    name: str(),
    description: str(),
    model: str(),
    effort: nullable(str()),
    prompt: str(),
    tools: arr(str()),
    skills: arr(str()),
    mcp: arr(str()),
    /** The agents it can send a message, by id. */ messages: arr(str()),
    turns: num(),
    origin,
  },
  open,
);
export type Agent = Static<typeof agent>;
export const agentsShape = compile(arr(agent)),
  agentShape = compile(agent);
/** What the page can change of an agent. Only what is named changes. */
const agentEdit = obj({
  name: opt(str()),
  description: opt(str()),
  model: opt(str()),
  effort: opt(nullable(str())),
  prompt: opt(str()),
  tools: opt(arr(str())),
  skills: opt(arr(str())),
  mcp: opt(arr(str())),
  messages: opt(arr(str())),
  turns: opt(num()),
});
export type AgentEdit = Static<typeof agentEdit>;
export const agentEditShape = compile(agentEdit);

/** `files`: what the text of the skill links to, by the address in the link. */
const skill = obj(
    {
      id: str(),
      name: str(),
      description: str(),
      body: str(),
      files: arr(obj({ path: str(), body: str() }, open)),
      origin,
      ...called,
    },
    open,
  ),
  skillEdit = obj({ name: opt(str()), description: opt(str()), body: opt(str()) });
export type Skill = Static<typeof skill>;
export type SkillEdit = Static<typeof skillEdit>;
/** `missed`: skills that agents asked for and that do not exist. */
export const skillsShape = compile(obj({ skills: arr(skill), missed: arr(obj({ id: str(), ...called }, open)) }, open)),
  skillShape = compile(skill),
  skillEditShape = compile(skillEdit);
/** What one version of an agent or a skill changed, as the lines of a patch. */
export const patchShape = compile(obj({ patch: str() }, open));

/** A tool that a person made. Commands and scripts run in the sandbox of the agent, never on this computer. `{name}` in a text stands for a parameter. */
export const customTool = obj({
  name: str(),
  description: str(),
  kind: oneOf(['command', 'script', 'http']),
  parameters: arr(
    obj({ name: str(), description: str(), type: oneOf(['string', 'number', 'boolean']), required: bool() }),
  ),
  /** The command, the Python script, or the body of the request. */
  text: str(),
  method: opt(oneOf(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])),
  url: opt(str()),
  header: opt(str()),
  ask: bool(),
  seconds: num(),
});
export type CustomTool = Static<typeof customTool>;
export const customToolShape = compile(customTool);
/** `schema`: what a built-in tool takes, as JSON Schema. The parameters of a custom one stand in `custom`. */
const toolRow = obj(
  { name: str(), description: str(), schema: json, custom: nullable(customTool), keyed: bool(), ...called },
  open,
);
export type ToolRow = Static<typeof toolRow>;
export const toolsShape = compile(arr(toolRow));

/** A server of tools at a web address. `ask`: the person says yes to each call. The key itself never goes to the page. */
const mcpServer = {
  id: str(),
  name: str(),
  url: str(),
  header: str(),
  ask: bool(),
  tools: arr(obj({ name: str(), description: str(), schema: json, reads: bool() }, open)),
  checked: nullable(str()),
  error: nullable(str()),
};
const mcpPage = obj({ ...mcpServer, keyed: bool(), signed: bool(), nango: bool() }, open);
/** Where the person signs in, and how that went. */
const mcpLogin = obj({ url: str(), state: str() }, open),
  mcpLoginState = obj({ done: bool(), error: nullable(str()) }, open);
export type McpLogin = Static<typeof mcpLogin>;
export type McpLoginState = Static<typeof mcpLoginState>;
export const mcpAddedShape = compile(obj({ login: opt(mcpLogin) }, open)),
  mcpLoginShape = compile(mcpLoginState);
export type McpServer = Static<typeof mcpPage>;
export const mcpShape = compile(arr(mcpPage));
export const mcpEditShape = compile(
  obj({
    connector: opt(str()),
    client_id: opt(str()),
    client_secret: opt(str()),
    name: opt(str()),
    url: opt(str()),
    header: opt(str()),
    key: opt(str()),
    ask: opt(bool()),
  }),
);

/** What the agents did at a connector. `text`: what was sent there, such as a query or a command. `got`: what came of it, in a few words. */
const log = obj(
  {
    total: num(),
    rows: arr(obj({ at: str(), agent: str(), tool: str(), text: str(), got: opt(str()), ok: bool() }, open)),
  },
  open,
);
export type Log = Static<typeof log>;
export const logShape = compile(log);

/** Starts an agent without a message from the person. `one`: always in the same project, one run after the other. `new`: a project each time. */
const triggerEdit = {
  on: oneOf(['schedule', 'project', 'dataset', 'training', 'call']),
  minutes: num(),
  tools: arr(str()),
  message: str(),
  where: oneOf(['one', 'new']),
  enabled: bool(),
};
const trigger = obj({ ...triggerEdit, id: str(), agent: str(), last: nullable(str()), chat: nullable(str()) }, open);
export type Trigger = Static<typeof trigger>;
export type TriggerEdit = Omit<Trigger, 'id' | 'agent' | 'last' | 'chat'>;
export const triggersShape = compile(arr(trigger)),
  triggerEditShape = compile(obj(triggerEdit));

const about = obj({ meta: map(str()), body: str() }, open);
const keyed = {
  id: str(),
  name: str(),
  logo: str(),
  keys: str(),
  env: str(),
  connected: nullable(oneOf(['key', 'env'])),
};
/** `signIn`: the person can approve in the browser, and is shown a new key to paste. */
const provider = obj({ ...keyed, about, signIn: bool() }, open),
  /** `here`: it runs on this computer and needs no key. `used`: the sandbox that new projects get. */
  searchProvider = obj({ ...keyed, about: str(), price: str(), here: opt(bool()), used: opt(bool()) }, open);
const providers = obj({ local: obj({ about, missing: nullable(str()) }, open), hosted: arr(provider) }, open);
/** An open model that this Mac can train. `gb`, `run` and `train` in GB: its download, and what it takes on the graphics chip to answer and to be trained. */
const openModel = obj(
  {
    id: str(),
    name: str(),
    /** It picks one of the answers it is given, and writes nothing. */ decides: bool(),
    gb: num(),
    run: num(),
    train: num(),
    state: oneOf(['absent', 'downloading', 'here', 'training']),
    /** GB that lie here. */ came: num(),
    /** GB on the graphics chip, null when it is not there. */ loaded: nullable(num()),
    /** Models trained from it. */ children: num(),
    error: nullable(str()),
  },
  open,
);
/** `chip` is null until it was asked, or when it cannot be. Its `gb` is what the graphics chip may use of the memory. */
const openModels = obj(
  {
    missing: nullable(str()),
    chip: nullable(obj({ name: str(), gb: num() }, open)),
    free: num(),
    models: arr(openModel),
  },
  open,
);
export type OpenModel = Static<typeof openModel>;
export type OpenModels = Static<typeof openModels>;
export const openModelsShape = compile(openModels);
/** What a decision model is asked, and how likely it finds each answer, the likeliest first. */
export const decisionShape = compile(obj({ text: str(), question: str(), answers: arr(str()) })),
  oddsShape = compile(obj({ odds: map(num()) }));
export type About = Static<typeof about>;
export type Provider = Static<typeof provider>;
export type SearchProvider = Static<typeof searchProvider>;
export const providersShape = compile(providers),
  searchProvidersShape = compile(arr(searchProvider));

// Datasets

/** Kaggle is searched, and nothing is imported from it. */
const hub = oneOf(['huggingface', 'harbor', 'kaggle']);
/** Where a public dataset lies, and in which version. Nothing of it is kept here. A table can be split by a rule, which is worked out anew each time. */
const from = obj(
  {
    hub,
    id: str(),
    version: str(),
    part: opt(str()),
    size: num(),
    split: opt(obj({ share: num(), group_by: opt(str()) }, open)),
  },
  open,
);
export type From = Static<typeof from>;
const dataset = { name: str(), description: str(), created: str(), from: opt(from) },
  kind = oneOf(['table', 'harbor']),
  datasetSchema = obj({ ...dataset, kind }, open);
export type Kind = Static<typeof kind>;
export type Dataset = Static<typeof datasetSchema>;
/** `origins`: where what it holds came from, the place of most rows first. The id of a hub or of a connected system, or `web` for other sites. */
export const datasetShape = compile(datasetSchema),
  datasetsShape = compile(arr(obj({ ...dataset, kind, size: num(), origins: arr(str()) }, open)));

export type Row = { id: string; sources: Array<string> } & JsonObject;
const row = unsafe<Row>(obj({ id: str(), sources: arr(str()) }, open));
export const rowShape = compile(row);
/** The three kinds of questions of a decision model, as in the API of Jev. A noul is a yes or no, and yes is good. A score goes from the worst level to the best. A choice says which option is right. */
/** How much it counts in the success of a model. 1 when nothing is said. */
const weight = opt(num());
export const question = union([
  obj({ type: lit('noul'), instructions: str(), weight, criteria: opt(obj({ true: str(), false: str() })) }),
  obj({ type: lit('score'), instructions: str(), weight, criteria: arr(str()) }),
  obj({ type: lit('choice'), instructions: str(), weight, criteria: map(str()), right: str() }),
]);
export type Question = Static<typeof question>;
const titled = { name: str(), description: str() };
/** Asks a decision model or an LLM. In the prompt, {generated} stands for the text to grade, and {prompt} for the task it was written for. */
const asking = obj({ ...titled, model: str(), prompt: str(), questions: map(question) });
/** JavaScript with a function grade(prompt, generated, row). It runs on this computer, closed off from it and from the internet. */
const coded = obj({ ...titled, script: str(), weight });
export const grader = union([asking, coded]);
export type Asking = Static<typeof asking>;
export type Grader = Static<typeof grader>;
export const graderShape = compile(grader),
  gradersShape = compile(obj({ graders: arr(grader), models: arr(obj({ id: str(), name: str() }, open)) }, open));

const check = obj({ passed: bool(), report: str(), at: str() }, open),
  task = obj({ name: str(), title: str(), description: str(), check: nullable(check) }, open);
export type Check = Static<typeof check>;
export type Task = Static<typeof task>;
export const checksShape = compile(map(check));

const spread = obj({ column: str(), values: arr(tuple([str(), num()])) }, open);
export type Spread = Static<typeof spread>;
const datasetPage = union([
  obj(
    {
      ...dataset,
      kind: lit('table'),
      /** The graders of the last measurement. None: the exact answer. */ graded: nullable(arr(str())),
      columns: arr(str()),
      total: num(),
      spread: arr(spread),
      rows: arr(row),
    },
    open,
  ),
  obj({ ...dataset, kind: lit('harbor'), tasks: arr(task) }, open),
]);
export type DatasetPage = Static<typeof datasetPage>;
export const datasetPageShape = compile(datasetPage);
const taskPage = obj(
  {
    name: str(),
    description: str(),
    readme: str(),
    instructions: arr(obj({ step: str(), text: str() }, open)),
    files: arr(str()),
    sources: arr(str()),
    check: nullable(check),
  },
  open,
);
export const aboutTaskShape = compile(
  obj({ task: opt(obj({ description: opt(str()) }, open)), steps: opt(arr(obj({ name: str() }, open))) }, open),
);
export type TaskPage = Static<typeof taskPage>;
export const taskPageShape = compile(taskPage),
  taskFileShape = compile(obj({ text: str() }, open));

/** A public dataset that a search found. A part is a subset with columns of its own. */
const hubDataset = obj({ hub, id: str(), description: str(), facts: arr(str()) }, open),
  part = obj({ name: str(), rows: num() }, open);
/** `fits` says of each found one how well it fits, in a number that can be compared between hubs. Below `least` a match is weak. */
const hubSearch = obj({ searched: arr(str()), found: arr(hubDataset), fits: arr(num()), least: num() }, open);
export type Hub = Static<typeof hub>;
export type HubSearch = Static<typeof hubSearch>;
export type HubDataset = Static<typeof hubDataset>;
export type Part = Static<typeof part>;
export const hubShape = compile(hub),
  hubSearchShape = compile(hubSearch),
  partsShape = compile(arr(part)),
  madeShape = compile(datasetSchema);

/** One change to a dataset. The id is that of the commit, the number counts from the first. */
const version = obj({ id: str(), number: num(), at: str(), what: str() }, open),
  someRows = obj({ total: num(), first: arr(row) }, open);
export type Version = Static<typeof version>;
export const versionsShape = compile(arr(version));
const changedRow = obj({ id: str(), columns: arr(obj({ column: str(), before: json, after: json }, open)) }, open);
const changes = union([
  obj(
    {
      kind: lit('table'),
      added: someRows,
      removed: someRows,
      changed: obj({ total: num(), first: arr(changedRow) }, open),
    },
    open,
  ),
  obj({ kind: lit('harbor'), files: arr(obj({ path: str(), patch: str() }, open)) }, open),
]);
export type Changes = Static<typeof changes>;
export const changesShape = compile(changes);

/** How one model did on one version of a dataset. A case is a row or a task, and its score is between 0 and 1. */
const scoreCase = obj(
  {
    id: str(),
    score: num(),
    said: str(),
    cost: num(),
    seconds: num(),
    /** By grader, then by question: how good it was, from 0 to 1. */ answers: opt(map(map(num()))),
    /** What an LLM gave as its reason. */ why: opt(map(map(str()))),
  },
  open,
);
/** `weights`: by question. The scores of a script share its one `weight`. */
const graded = obj({ name: str(), model: opt(str()), mark: str(), weight, weights: opt(map(num())) }, open);
export type Graded = Static<typeof graded>;
const score = {
    model: str(),
    name: str(),
    at: str(),
    version: str(),
    /** The mark changes when the grader does. One without a model is code. */ graders: opt(arr(graded)),
    /** What the model was told before each row, and in a few words what that holds. */ instructions: opt(str()),
    given: opt(str()),
  },
  scoreSchema = obj({ ...score, cases: arr(scoreCase) }, open);
export type ScoreCase = Static<typeof scoreCase>;
export type Score = Static<typeof scoreSchema>;
export const scoresShape = compile(arr(scoreSchema));
/** `success` is the mean of the scores, `cost` in dollars and `seconds` are those of one case. */
/** `answers`: the mean of each question, by grader. */
const place = obj(
  { ...score, cases: num(), success: num(), cost: num(), seconds: num(), answers: opt(map(map(num()))) },
  open,
);
export type Place = Static<typeof place>;
export const scoreboardShape = compile(
  obj(
    {
      newest: num(),
      versions: arr(
        obj(
          {
            number: num(),
            places: arr(place),
            graders: arr(graded),
            /** The open models among them that can be trained on this Mac. */ bases: arr(str()),
            recommended: opt(str()),
          },
          open,
        ),
      ),
    },
    open,
  ),
);

// Training

/**
 * Without a technique it is sft. `batch_size`: rows in a step for sft, prompts in a step for rl and opd, each answered `samples` times with at most `max_tokens`.
 * rl: an answer earns 1 when it is the one in the row, or with `graders` the points they give it.
 * rejection_sampling: every prompt is answered `samples` times before the first step. What the `graders` give at least `threshold`, or without them what equals the row, is kept, and a step takes `batch_size` of these.
 * agent_rl: `batch_size` tasks in a step, each tried `samples` times in a container. A try takes at most `max_turns` answers of `max_tokens`, and its whole conversation at most `seq_len`.
 */
const settings = obj(
  {
    max_steps: num(),
    learning_rate: num(),
    batch_size: num(),
    seq_len: num(),
    technique: opt(oneOf(['sft', 'rl', 'opd', 'agent_rl', 'rejection_sampling'])),
    samples: opt(num()),
    max_tokens: opt(num()),
    max_turns: opt(num()),
    temperature: opt(num()),
    teacher_model: opt(str()),
    teacher_prompt: opt(str()),
    graders: opt(arr(str())),
    threshold: opt(num()),
  },
  open,
);
const trainedAt = oneOf(['mac', 'prime', 'fireworks', 'together', 'tinker']);
/** One training that a model went through. */
const pastTraining = obj(
  {
    run: str(),
    where: trainedAt,
    /** How the provider calls it. */ job: opt(str()),
    dataset: str(),
    version: opt(obj({ id: str(), number: num() }, open)),
    examples: num(),
    settings,
    finished: nullable(str()),
    /** The programs that did it. */ programs: opt(arr(str())),
  },
  open,
);
/** What somebody needs to use a trained model later, wherever it lies. What is not known is left out. */
const made = obj(
  {
    name: opt(str()),
    /** The folder of the add-on on this Mac. */ folder: opt(str()),
    /** The saved weights that Fireworks can ask, for 30 days. */ sampler: opt(str()),
    /** What a training at Fireworks can go on from, for 30 days. */ state: opt(str()),
    /** At a provider, the weights it went on from. They are asked beside it. */ start: opt(str()),
    /** The base model as that place calls it. */ base: str(),
    revision: opt(str()),
    lora: opt(obj({ rank: num(), layers: opt(num()), scale: opt(num()) }, open)),
    /** How a chat is written down for it, as a renderer of tinker-cookbook. */ format: opt(str()),
    /** The instructions in every example it learned from. */ system: opt(str()),
    /** The first one first. A model can go through several, each with its own technique and dataset. */ trainings:
      arr(pastTraining),
  },
  open,
);
/** The model a training goes on from, as it was then. It may be deleted later. */
const continued = obj({ run: str(), made }, open);
const run = {
  id: str(),
  continues: opt(continued),
  where: trainedAt,
  dataset: str(),
  base_model: str(),
  examples: num(),
  settings,
  created: str(),
  status: oneOf(['prepared', 'running', 'trained', 'failed']),
  provider_run: nullable(str()),
  finished: nullable(str()),
  error: nullable(str()),
  made: opt(made),
};
const progress = obj(
  {
    step: num(),
    phase: oneOf(['sampling', 'grading', 'before', 'training', 'after']),
    /** Of the prompts that are answered, or the answers that are graded, before a rejection sampling trains. */ done: opt(
      num(),
    ),
    of: opt(num()),
    loss: opt(nullable(num())),
    reward: opt(nullable(num())),
  },
  open,
);
const tests = arr(obj({ prompt: str(), right: str(), before: str(), after: str() }, open));
/** What came out of one step. Null is a number that broke. */
const point = obj(
  { step: num(), /** When, in seconds. */ at: opt(num()), loss: opt(nullable(num())), reward: opt(nullable(num())) },
  open,
);
/** One test on the way: `right` of the `done` rows that are answered so far, out of `of`. Step 0 is before the training. */
const round = obj({ step: num(), right: num(), of: num(), done: num() }, open),
  note = obj({ step: num(), text: str() }, open);
/** What a rejection sampling kept: `passed` of the `asked` answers were good, `kept` are left without exact copies, and they answer `solved` of the `prompts`. */
const kept = obj(
  {
    asked: num(),
    passed: num(),
    kept: num(),
    prompts: num(),
    solved: num(),
    /** Answers that got too long, and answers that no grader could judge. Neither is kept. */ cut_off: num(),
    ungraded: num(),
  },
  open,
);
/** How an existing model did on the rows this training is tested with. */
const line = obj({ name: str(), right: num(), of: num() }, open);
const runSchema = obj(run, open),
  runDetails = obj(
    {
      ...run,
      progress: nullable(progress),
      tests: nullable(tests),
      points: arr(point),
      rounds: arr(round),
      notes: arr(note),
      lines: arr(line),
      kept: nullable(kept),
      /** The most a question of a page costs, in dollars. Null: the model cannot be asked from here. */ asking:
        nullable(num()),
      /** Why it cannot be asked any more. */ refused: nullable(str()),
    },
    open,
  ),
  answer = obj(
    {
      before: str(),
      after: str(),
      /** Of a decision model: how likely each answer is. */ odds: opt(obj({ before: map(num()), after: map(num()) })),
    },
    open,
  );
export type Settings = Static<typeof settings>;
export type Run = Static<typeof runSchema>;
export type Made = Static<typeof made>;
export type PastTraining = Static<typeof pastTraining>;
export type RunDetails = Static<typeof runDetails>;
export type Point = Static<typeof point>;
export type Round = Static<typeof round>;
export type Note = Static<typeof note>;
export type Line = Static<typeof line>;
/** What a model says before and after its training. */
export type Answer = Static<typeof answer>;
export const runShape = compile(runSchema),
  runsShape = compile(arr(runSchema)),
  runDetailsShape = compile(runDetails),
  progressShape = compile(progress),
  testsShape = compile(tests),
  pointShape = compile(point),
  roundsShape = compile(arr(obj({ step: num(), said: arr(str()) }, open))),
  noteShape = compile(note),
  keptShape = compile(kept),
  answerShape = compile(answer),
  timedShape = compile(
    arr(
      obj({ said: str(), seconds: num(), /** Tokens, where they cost. */ read: opt(num()), wrote: opt(num()) }, open),
    ),
  );

/** What another app asks a trained model, and how it is answered. `read` and `wrote` are tokens. `wrong`: the model cannot read that. */
export interface Prompt {
  messages: ReadonlyArray<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  max_tokens: number;
  temperature: number;
  top_p: number;
}
const reply = union([
  obj({ said: str(), read: num(), wrote: num(), end: oneOf(['stop', 'length']) }, open),
  obj({ wrong: str() }),
]);
export type Reply = Static<typeof reply>;
/** What another app needs to ask a model. Off: no key yet, and what it costs there in dollars per million tokens. */
const endpoint = union([
  obj({ on: lit(true), address: str(), model: str(), key: str() }),
  obj({ on: lit(false), price: obj({ prefill: num(), sample: num() }) }),
]);
export const replyShape = compile(reply),
  endpointShape = compile(endpoint);
export type Endpoint = Static<typeof endpoint>;

// Chats

/** `agent` and `trigger`: only in a chat that a trigger started. */
const chat = {
    id: str(),
    title: str(),
    created: str(),
    model: opt(str()),
    effort: opt(str()),
    agent: opt(str()),
    trigger: opt(str()),
  },
  chatSchema = obj(chat, open),
  chatInfo = obj(
    {
      ...chat,
      state: oneOf(['asks', 'working', 'rests']),
      agents: num(),
      /** A training that was started here is running. */ training: opt(bool()),
    },
    open,
  );
export type Chat = Static<typeof chatSchema>;
export type ChatInfo = Static<typeof chatInfo>;
/** A model that can be chosen, with how hard it can be told to think, and the effort that is set for it. */
const choice = obj({ id: str(), name: str(), efforts: arr(str()), effort: opt(str()) }, open);
export type Choice = Static<typeof choice>;
export const chatShape = compile(chatSchema),
  chatsShape = compile(arr(chatInfo)),
  choicesShape = compile(arr(choice));

const block = union([
  obj({ type: lit('text'), text: str() }),
  obj({ type: lit('thinking'), text: str() }),
  obj({ type: lit('call'), id: str(), name: str(), args: map(json) }),
]);
const item = union([
  obj({ id: num(), type: lit('user'), text: str() }),
  /** What a teammate found out later, after its work was handed in. */
  obj({
    id: num(),
    type: lit('report'),
    agent: nullable(str()),
    text: str(),
    /** The call that handed out the work, if the report ends it. */ call: opt(str()),
  }),
  obj({ id: num(), type: lit('assistant'), blocks: arr(block), error: nullable(str()) }),
  obj({ id: num(), type: lit('result'), call: str(), text: str(), failed: bool(), details: json }),
]);
/** What a training says that the person ended. */
export const STOPPED = 'You stopped it.';
const jobState = oneOf(['working', 'done', 'failed']);
export type JobState = Static<typeof jobState>;
const live = obj({
  busy: bool(),
  /** The work that was handed out here, by the call that did it. */ jobs: map(jobState),
  blocks: arr(block),
  calls: arr(obj({ id: str(), task: nullable(num()), status: str(), details: json })),
  note: nullable(str()),
  cost: num(),
});
const update = obj({ items: arr(item), live, conversation: nullable(num()) });
export type Block = Static<typeof block>;
export type Item = Static<typeof item>;
export type Live = Static<typeof live>;
export type Update = Omit<Static<typeof update>, 'conversation'>;
export const updateShape = compile(update);
