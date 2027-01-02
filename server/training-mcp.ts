import { existsSync, statSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { Client, StreamableHTTPClientTransport, isInputRequiredResult } from '@modelcontextprotocol/client';
import {
  McpServer,
  createMcpHandler,
  fromJsonSchema,
  inputRequired,
  inputResponse,
} from '@modelcontextprotocol/server';
import { EventsExtension } from '@modelcontextprotocol/server/ext/events';
import { arr, int, num, obj, oneOf, opt, str } from '@earendil-works/pi-schema';
import type { Schema, Static } from '@earendil-works/pi-schema';
import { ready } from './datasets.ts';
import { readJson, writeJson } from './files.ts';
import { gradersFor, gradingOf, keepGraders, sendsAway, tryScripts } from './grading.ts';
import { MODELS, missing, progressOf } from './mac.ts';
import { anObject, read } from './shapes.ts';
import type { JsonObject, Run, Settings } from './shapes.ts';
import { connected, file, getRun, listRuns, nameOf, prepare, question, reading, start } from './training.ts';
import type { TaskOrder } from './training.ts';
import { as, me } from './who.ts';

/**
 * Training as an MCP server. Each technique is a tool, and the parameters of the tool are what the technique needs.
 * A call prepares the training and answers with the question for the person ("input required", protocol 2026-07-28).
 * The same call again with their yes starts it. How far a training is comes as events of the type training.progress, and read_training tells the numbers so far.
 */

const said = (text: string) => ({ content: [{ type: 'text' as const, text }] });
/** Our schemas are JSON Schema already. */
const shape = <T>(schema: Schema<T>) => fromJsonSchema<T>(read(anObject, schema, 'A schema'));
const OLD =
  'A training starts only after the person said yes to its price. That needs an MCP client that speaks the protocol 2026-07-28 or later.';

// The parameters

const name = str({ description: 'Lowercase letters, digits and hyphens. The trained model gets this name' });
const continue_from = opt(
  str({
    description:
      'The name of a finished model that was trained here. The training goes on from its weights, at the same place and with the same base_model, and makes a new model. Without it, the training starts from the base model',
  }),
);
const every = {
  dataset: str({
    description: 'The table dataset to learn from. Rows whose "split" is "test" are kept out of the training',
  }),
  benchmark: opt(
    str({
      description:
        'The dataset that is the benchmark. Its rows are the test, and training rows that are also in it are refused. A table needs the same prompt and answer columns',
    }),
  ),
  base_model: str({
    description: `Hugging Face id, for example Qwen/Qwen3-4B. For Fireworks, Together and Tinker one that the provider trains from here. For this Mac one of these LLMs: ${MODELS.filter(
      (m) => !m.on,
    )
      .map((m) => m.id)
      .join(
        ', ',
      )}. Or one of these decision models, which choose from the values of the answer column and say how likely each is: ${MODELS.filter(
      (m) => m.on,
    )
      .map((m) => m.id)
      .join(', ')}`,
  }),
  continue_from,
  prompt_column: str({ description: 'The column the model reads' }),
  answer_column: str({ description: 'The column with the right answer' }),
  system_prompt: opt(
    str({
      description:
        'Said to the model before every prompt, in the training and in the test. For a decision model the question about the text',
    }),
  ),
  max_steps: int({ description: 'How many steps the training takes' }),
  learning_rate: num({ description: 'How far one step moves the model' }),
  seq_len: int({ description: 'The longest prompt and answer together, in tokens' }),
};
/** Techniques in which the model answers the prompts itself while it trains. */
const sampled = {
  ...every,
  prompts_per_step: int({ description: 'Prompts in one step' }),
  samples: int({ description: 'Answers the model gives to each prompt of a step' }),
  max_tokens: int({ description: 'The longest answer, in tokens' }),
  temperature: opt(num({ description: 'How freely it answers. Without it 1' })),
};
const sft = obj({
  name,
  where: oneOf(['mac', 'prime', 'fireworks', 'together', 'tinker'], {
    description: 'Where it trains. "mac" is this computer',
  }),
  ...every,
  batch_size: int({ description: 'Rows in one step' }),
});
const rl = obj({
  name,
  where: oneOf(['mac', 'tinker', 'fireworks'], { description: 'Where it trains. "mac" is this computer' }),
  ...sampled,
  answer_column: opt(
    str({
      description:
        'The column with the right answer. Without graders an answer earns 1 when it is this one, where case, quotes and a full stop at the end do not matter, and else 0. With graders it may be left out, and then nothing stands beside the answers to the test rows',
    }),
  ),
  graders: opt(
    arr(str(), {
      description:
        'Names of graders, for free text or an answer that can be partly right. The reward of an answer is the mean of their points, by weight',
    }),
  ),
});
/** The model's own good answers take the place of the answers in the rows. */
const rejection = obj({
  name,
  where: oneOf(['mac', 'tinker', 'fireworks'], { description: 'Where it trains. "mac" is this computer' }),
  ...every,
  answer_column: opt(
    str({
      description:
        'The column with the right answer. Without graders an answer is good when it equals this one. With graders it may be left out, and then nothing stands beside the answers to the test rows',
    }),
  ),
  graders: opt(
    arr(str(), {
      description:
        'Names of graders, for free text. An answer is good when the mean of their points, by weight, reaches the threshold',
    }),
  ),
  threshold: opt(num({ description: 'With graders: the points, above 0 and up to 1, that an answer needs at least' })),
  samples: int({ description: 'Answers the model gives to each prompt, all before the first step' }),
  max_tokens: sampled.max_tokens,
  temperature: sampled.temperature,
  batch_size: int({ description: 'Good answers in one step' }),
});
const opd = obj({
  name,
  where: oneOf(['tinker', 'fireworks'], { description: 'Where it trains' }),
  ...sampled,
  teacher_model: str({
    description:
      'The model it learns from: a larger one of the same family that the provider offers, or the base model itself: then the model teaches as it is before this training, and needs a teacher_prompt',
  }),
  teacher_prompt: opt(str({ description: 'Said to the teacher before every prompt, in place of the system prompt' })),
});
/** Practice on Harbor tasks: the model works in a container, one script at a time, and the tests of the task say how well it did. */
const agentRl = obj({
  name,
  where: oneOf(['mac', 'tinker', 'fireworks'], {
    description: 'Where it trains. "mac" is this computer. The containers run in Docker on this computer in every case',
  }),
  dataset: str({
    description: 'The Harbor dataset whose tasks it practises on. Every task must have passed its check',
  }),
  benchmark: opt(
    str({
      description:
        'The Harbor dataset that is the benchmark. Its tasks are the test, and practice tasks that are also in it are refused',
    }),
  ),
  base_model: str({
    description: 'Hugging Face id of a model that the provider trains from here, or of an LLM of this Mac',
  }),
  continue_from,
  max_steps: every.max_steps,
  learning_rate: every.learning_rate,
  tasks_per_step: int({ description: 'Tasks in one step' }),
  samples: int({ description: 'Tries of each task in a step' }),
  max_turns: int({
    description: 'The most answers the model gives in one try. Each answer is a script that runs in the container',
  }),
  max_tokens: sampled.max_tokens,
  seq_len: int({
    description: 'The longest conversation of one try, in tokens: the task, the answers and what the scripts print',
  }),
  temperature: sampled.temperature,
});
const samplingOf = ({
  max_steps,
  learning_rate,
  seq_len,
  prompts_per_step,
  samples,
  max_tokens,
  temperature = 1,
}: Pick<
  Static<typeof rl>,
  'max_steps' | 'learning_rate' | 'seq_len' | 'prompts_per_step' | 'samples' | 'max_tokens' | 'temperature'
>) => ({
  max_steps,
  learning_rate,
  seq_len,
  batch_size: prompts_per_step,
  samples,
  max_tokens,
  temperature,
});
const reads = obj({
  run: str({ description: 'The name of the training', pattern: '^[a-z0-9][a-z0-9-]{0,63}$' }),
  from_step: opt(int({ description: 'Only from this step on' })),
  to_step: opt(int({ description: 'Only up to this step' })),
});
const ASKS =
  'It prepares the training and asks the person before anything starts. The event training.progress tells how far it is.';

// A call

async function train(
  technique: string,
  given: Omit<TaskOrder, 'settings'>,
  settings: Settings,
  answer: ReturnType<typeof inputResponse>,
) {
  const { name: id, where } = given,
    order = { technique, ...given };
  if (!connected(where)) {
    throw new Error(
      where === 'mac'
        ? `This computer cannot train. ${missing()}.`
        : `${nameOf(where)} is not connected. The person can connect it on the page Training Providers.`,
    );
  }
  // A yes counts only for the training that the question was about.
  const known =
    existsSync(file(id, 'run.json')) && isDeepStrictEqual(readJson(file(id, 'order.json'), anObject), order);
  if (!known) {
    const graders = gradersFor(settings, where);
    await ready(given.dataset);
    if (given.benchmark !== undefined) {
      await ready(given.benchmark);
    }
    // What an older model learned from is looked up in its dataset, which may be gone.
    if (given.continue_from !== undefined) {
      await ready(getRun(given.continue_from).dataset).catch(() => undefined);
    }
    prepare({ ...given, settings });
    keepGraders(id, graders);
    writeJson(file(id, 'order.json'), order);
  } else if (answer.kind === 'elicit') {
    if (answer.action !== 'accept') {
      return said('The person said no. Nothing was started.');
    }
    await tryScripts(id);
    const it = await start(id);
    return said(
      `Started "${id}" ${it.where === 'mac' ? 'on' : 'at'} ${nameOf(it.where)}${it.where === 'prime' ? `, which calls the run ${it.provider_run}` : ''}. The event training.progress tells how far it is.`,
    );
  }
  if (getRun(id).status !== 'prepared') {
    throw new Error(`"${id}" was started already.`);
  }
  return inputRequired({
    inputRequests: {
      start: inputRequired.elicit({
        message: await question(id, gradingOf(id), sendsAway(id)),
        requestedSchema: { type: 'object', properties: {} },
      }),
    },
  });
}
function offer<T extends Omit<TaskOrder, 'settings'>>(
  server: McpServer,
  old: boolean,
  technique: NonNullable<Settings['technique']>,
  description: string,
  parameters: Schema<T>,
  settingsOf: (given: T) => Settings,
): void {
  server.registerTool(
    technique,
    { description: `${description} ${ASKS}`, inputSchema: shape(parameters) },
    (given, ctx) => {
      // Somebody who cannot be asked gets nothing prepared either.
      if (old) {
        throw new Error(OLD);
      }
      return train(technique, given, settingsOf(given), inputResponse(ctx.mcpReq.inputResponses, 'start'));
    },
  );
}

// Progress

const state = obj({
  run: str(),
  status: oneOf(['prepared', 'running', 'trained', 'failed']),
  of: int({ description: 'How many steps it takes in all' }),
  phase: opt(
    oneOf(['sampling', 'grading', 'before', 'training', 'after'], {
      description:
        'For rejection_sampling it first answers the training prompts, and graders read the answers. Then it answers the test rows before the training, trains, or answers them after',
    }),
  ),
  step: opt(int()),
  loss: opt(num()),
  reward: opt(num()),
  error: opt(str()),
});
const stateOf = (it: Run): Static<typeof state> => {
  const progress = it.where === 'prime' ? null : progressOf(file(it.id, ''));
  return {
    run: it.id,
    status: it.status,
    of: it.settings.max_steps,
    ...(progress
      ? {
          phase: progress.phase,
          step: progress.step,
          ...(typeof progress.loss === 'number' ? { loss: progress.loss } : null),
          ...(typeof progress.reward === 'number' ? { reward: progress.reward } : null),
        }
      : null),
    ...(it.error === null ? null : { error: it.error }),
  };
};
/** When a run last changed. Its files say it, so nothing has to be remembered, and a subscriber finds its place again after a restart. */
const changed = (id: string): number =>
  Math.max(
    ...['run.json', 'progress.json'].map((name) => (existsSync(file(id, name)) ? statSync(file(id, name)).mtimeMs : 0)),
  );
const events = new EventsExtension({ checkIntervalMs: 1000, getPrincipal: () => me() });
events.registerEvent('training.progress', {
  description:
    'A training was prepared, started, went a step further, or ended as trained or failed. Every event tells the whole state. Without `run` it is every training. With the cursor "0" the state of now comes first.',
  inputSchema: shape(
    obj({ run: opt(str({ description: 'The name of one training', pattern: '^[a-z0-9][a-z0-9-]{0,63}$' })) }),
  ),
  payloadSchema: shape(state),
  // The cursor is a time. Nobody sees the trainings of somebody else: the subscriber is the person who asked.
  check: (ctx, { run }, cursor) =>
    as(ctx.principal ?? me(), () => {
      const since = cursor === null ? Date.now() : Number(cursor) || 0;
      const news = (run === undefined ? listRuns() : existsSync(file(run, 'run.json')) ? [getRun(run)] : [])
        .map((it) => ({ it, at: changed(it.id) }))
        .filter(({ at }) => at > since)
        .sort((a, b) => a.at - b.at);
      const some = news.slice(0, ctx.maxEvents ?? 100);
      return {
        events: some.map(({ it, at }) => ({
          eventId: `${it.id}@${at}`,
          timestamp: new Date(at).toISOString(),
          data: stateOf(it),
        })),
        cursor: String(some.at(-1)?.at ?? since),
        hasMore: news.length > some.length,
      };
    }),
});

/** Serves the requests of an MCP client. Mounted at /api/training. */
export const handler = createMcpHandler(({ era }) => {
  const server = new McpServer({ name: 'pta-training', version: '1.0.0' }, { extensions: [events] }),
    old = era === 'legacy';
  offer(
    server,
    old,
    'sft',
    'Supervised fine-tuning: the model learns to give the answer of each row. On this Mac, or at Prime Intellect, Fireworks, Together or Tinker.',
    sft,
    ({ max_steps, learning_rate, batch_size, seq_len }) => ({ max_steps, learning_rate, batch_size, seq_len }),
  );
  offer(
    server,
    old,
    'rl',
    'Reinforcement learning: the model answers each prompt several times, and answers that earn more than the others to the same prompt become more likely. What an answer earns says the answer column, or graders. On this Mac, or at Tinker or Fireworks.',
    rl,
    (given) => ({ ...samplingOf(given), ...(given.graders ? { graders: given.graders } : null), technique: 'rl' }),
  );
  offer(
    server,
    old,
    'opd',
    'On-policy distillation: the model answers each prompt itself and learns to choose its words as a larger teacher model would. It does not learn from the answer column: only the test rows are compared with it. At Tinker or Fireworks.',
    opd,
    ({ teacher_model, teacher_prompt, ...given }) => ({
      ...samplingOf(given),
      technique: 'opd',
      teacher_model,
      ...(teacher_prompt === undefined ? null : { teacher_prompt }),
    }),
  );
  offer(
    server,
    old,
    'agent_rl',
    'Agent RL: the model works on each Harbor task several times in a container, one script at a time, and tries that earn more from the tests of the task than the others become more likely. On this Mac, or at Tinker or Fireworks, with the containers in Docker on this computer.',
    agentRl,
    ({ max_steps, learning_rate, seq_len, tasks_per_step, samples, max_turns, max_tokens, temperature = 1 }) => ({
      max_steps,
      learning_rate,
      seq_len,
      batch_size: tasks_per_step,
      samples,
      max_turns,
      max_tokens,
      temperature,
      technique: 'agent_rl',
    }),
  );
  offer(
    server,
    old,
    'rejection_sampling',
    'Rejection sampling: the model as it is answers each prompt several times, the answers that are good enough are kept, and it learns from those as in sft. Good is what equals the answer column, or for free text what the graders give enough points. If no answer is good, nothing is trained. On this Mac, or at Tinker or Fireworks.',
    rejection,
    ({ max_steps, learning_rate, batch_size, seq_len, samples, max_tokens, temperature = 1, graders, threshold }) => ({
      max_steps,
      learning_rate,
      batch_size,
      seq_len,
      samples,
      max_tokens,
      temperature,
      ...(graders ? { graders } : null),
      ...(threshold === undefined ? null : { threshold }),
      technique: 'rejection_sampling',
    }),
  );
  server.registerTool(
    'read_training',
    {
      description:
        "The numbers of one training so far, also while it runs: the step, for rejection_sampling how many of the model's answers were kept, how long ago the last one was, how many test rows were right in each round, the notes, and for each metric the first, last, lowest and highest value and at most 40 points. Loss and reward are of the rows of that step, so they jump. It changes nothing.",
      annotations: { readOnlyHint: true },
      inputSchema: shape(reads),
    },
    ({ run, from_step, to_step }) => said(JSON.stringify(reading(run, from_step, to_step))),
  );
  return server;
});

// For the agents of PTA. They are a client as any other, without a socket: a request goes straight to the handler, as the person they work for.

async function through<T>(work: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client(
    { name: 'pta', version: '1.0.0' },
    {
      versionNegotiation: { mode: { pin: '2026-07-28' } },
      capabilities: { elicitation: { form: {} } },
      inputRequired: { autoFulfill: false },
    },
  );
  await client.connect(
    new StreamableHTTPClientTransport(new URL('http://pta/api/training'), {
      fetch: (input, init) => handler.fetch(new Request(input, init)),
    }),
  );
  try {
    return await work(client);
  } finally {
    await client.close();
  }
}
export const techniques = (): Promise<Array<{ name: string; description: string; schema: JsonObject }>> =>
  through(async (client) =>
    (await client.listTools()).tools.map((t) => ({
      name: t.name,
      description: t.description ?? '',
      schema: read(anObject, t.inputSchema, `The tool ${t.name}`),
    })),
  );
/** One round of a call. `yes` is what the person answered to the question of the round before. A long time is allowed, because Prime Intellect gets the examples before the answer comes. */
export const callTechnique = (
  name: string,
  args: JsonObject,
  yes: boolean | undefined,
  signal: AbortSignal | undefined,
): Promise<{ question: string } | { text: string }> =>
  through(async (client) => {
    const result = await client.callTool(
      {
        name,
        arguments: args,
        ...(yes === undefined ? null : { inputResponses: { start: { action: yes ? 'accept' : 'decline' } } }),
      },
      { allowInputRequired: true, timeout: 30 * 60_000, ...(signal ? { signal } : null) },
    );
    if (isInputRequiredResult(result)) {
      const asks = result.inputRequests?.['start'];
      if (asks?.method !== 'elicitation/create') {
        throw new Error('The training asked for something else than a yes.');
      }
      return { question: asks.params.message };
    }
    const text = result.content.map((c) => (c.type === 'text' ? c.text : '')).join('\n');
    if (result.isError) {
      throw new Error(text);
    }
    return { text };
  });
