import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { arr, bool, compile, nullable, num, obj, opt, str, union } from '@earendil-works/pi-schema';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { readJson, writeJson } from './files.ts';
import { isHost } from './hosted.ts';
import { anObject, isObject, messageOf, open, read, texts } from './shapes.ts';
import type { Endpoint, JsonValue, Prompt, Reply, Run } from './shapes.ts';
import { askable, file, freshPrices, modelId, priceOf, reply, trainsHere } from './training.ts';
import { as, everyone, me, mine } from './who.ts';

/**
 * The trained models for other apps, in the form of the API of OpenAI. It needs the key that is made here, one for each person.
 * It sends no CORS headers, so a page in the browser cannot use it, and without the key nothing can.
 */
const FILE = () => mine('endpoint.json'),
  stored = () => readJson(FILE(), texts)?.['key'];
function keyHere(): string {
  const it = stored() ?? `gw-${randomBytes(24).toString('base64url')}`;
  if (stored() === undefined) {
    writeJson(FILE(), { key: it }, 0o600);
  }
  return it;
}
const hash = (text: string) => createHash('sha256').update(text).digest();
const personOf = (key: string): string | undefined =>
  everyone(() => {
    const own = stored();
    return own !== undefined && timingSafeEqual(hash(own), hash(key)) ? me() : undefined;
  }).find((id) => id !== undefined);

/** A model at a provider costs with each answer, so it is off until its person said yes. */
const yes = ({ id }: Run) => file(id, 'endpoint.json'),
  isOn = (it: Run): boolean => !isHost(it.where) || existsSync(yes(it));
function runOf(id: string): Run {
  const it = askable().find((r) => r.id === id);
  if (!it) {
    throw new Error('This model cannot be asked from here.');
  }
  return it;
}
/** What the page shows. `home`: where this server listens. */
export async function endpointOf(id: string, home: string): Promise<Endpoint> {
  const it = runOf(id);
  if (isOn(it)) {
    return { on: true, address: `${home}/v1`, model: modelId(it), key: keyHere() };
  }
  await freshPrices([modelId(it)]);
  const { prefill, sample } = priceOf(id);
  return { on: false, price: { prefill, sample } };
}
export function turn(id: string, on: boolean): void {
  const it = runOf(id);
  if (!isHost(it.where)) {
    throw new Error('A model on this Mac is always on.');
  }
  if (on) {
    writeJson(yes(it), { since: new Date().toISOString() });
  } else {
    rmSync(yes(it), { force: true });
  }
}

/** The longest answer, in tokens. */
const MOST = 4000;
const number = opt(nullable(num())),
  flag = opt(nullable(bool()));
const askedShape = compile(
  obj(
    {
      model: str(),
      messages: arr(
        obj({ role: str(), content: union([str(), arr(obj({ type: str(), text: opt(str()) }, open))]) }, open),
      ),
      stream: flag,
      stream_options: opt(nullable(obj({ include_usage: flag }, open))),
      max_tokens: number,
      max_completion_tokens: number,
      temperature: number,
      top_p: number,
    },
    open,
  ),
);
type Refusal = Error & { status: 400 | 401 | 403 | 404 | 503; code: string | null };
const refusal = (status: Refusal['status'], message: string, code: string | null = null): Refusal =>
  Object.assign(new Error(message), { status, code });
const isRefusal = (error: unknown): error is Refusal => error instanceof Error && 'status' in error && 'code' in error;
const inOpenAIs = (error: unknown) => ({
  error: {
    message: messageOf(error),
    type: isRefusal(error) && error.status < 500 ? 'invalid_request_error' : 'server_error',
    param: null,
    code: isRefusal(error) ? error.code : null,
  },
});
const usageOf = ({ read: prompt_tokens, wrote: completion_tokens }: { read: number; wrote: number }) => ({
  prompt_tokens,
  completion_tokens,
  total_tokens: prompt_tokens + completion_tokens,
});
/** What would change the answer and cannot be done here is refused, rather than left out without a word. What says "nothing of that" passes. */
const CANNOT = [
  'tools',
  'functions',
  'stop',
  'logprobs',
  'logit_bias',
  'frequency_penalty',
  'presence_penalty',
  'audio',
];
const says = (value: JsonValue | undefined): boolean =>
  Boolean(value) && !(Array.isArray(value) ? value.length === 0 : isObject(value) && Object.keys(value).length === 0);
function asked(body: unknown) {
  let it, all;
  try {
    it = read(askedShape, body, 'The request');
    all = read(anObject, body, 'The request');
  } catch (error) {
    throw refusal(400, messageOf(error));
  }
  const format = all['response_format'],
    cannot = [
      ...CANNOT.filter((name) => says(all[name])),
      ...(Number(all['n'] ?? 1) === 1 ? [] : ['n']),
      ...(isObject(format) && format['type'] !== 'text' ? ['response_format'] : []),
    ];
  if (cannot.length) {
    throw refusal(400, `The models here cannot do this: ${cannot.join(', ')}.`, 'unsupported_parameter');
  }
  const messages = it.messages.map(({ role, content }) => {
    const by = role === 'developer' ? 'system' : role;
    if (by !== 'system' && by !== 'user' && by !== 'assistant') {
      throw refusal(400, `A message of "${role}" cannot be read here.`);
    }
    if (typeof content !== 'string' && content.some((part) => part.type !== 'text')) {
      throw refusal(400, 'The models here read only text.');
    }
    return {
      role: by,
      content: typeof content === 'string' ? content : content.map((part) => part.text ?? '').join(''),
    } as const;
  });
  if (messages.at(-1)?.role !== 'user') {
    throw refusal(400, 'The last message has to be one of the user.');
  }
  const most = it.max_completion_tokens ?? it.max_tokens ?? MOST,
    temperature = it.temperature ?? 0,
    top_p = it.top_p ?? 1;
  if (!Number.isInteger(most) || most < 1 || temperature < 0 || temperature > 2 || top_p <= 0 || top_p > 1) {
    throw refusal(
      400,
      'max_tokens has to be a whole number from 1, temperature from 0 to 2, and top_p above 0 and at most 1.',
    );
  }
  return {
    model: it.model,
    messages,
    stream: it.stream === true,
    usage: it.stream_options?.include_usage === true,
    max_tokens: Math.min(most, MOST),
    temperature,
    top_p,
  };
}
function modelFor(name: string): Run {
  const it = askable().find((r) => modelId(r) === name);
  if (!it) {
    throw refusal(404, `There is no model "${name}" here.`, 'model_not_found');
  }
  if (!isOn(it)) {
    throw refusal(
      403,
      `"${name}" is not on for other apps. Turn it on in PTA, on the page of the model.`,
      'model_not_on',
    );
  }
  if (!isHost(it.where) && trainsHere()) {
    throw refusal(503, 'A model is training on this Mac now. Ask again when that is over.');
  }
  return it;
}
async function answered(...given: Parameters<typeof reply>): Promise<Exclude<Reply, { wrong: string }>> {
  const it = await reply(...given);
  if ('wrong' in it) {
    throw refusal(400, it.wrong);
  }
  return it;
}

export const endpoint = new Hono();
// The clients ask again by themselves after an error of the server. Here that would only cost twice.
endpoint.onError((error, c) =>
  c.json(inOpenAIs(error), isRefusal(error) ? error.status : 500, { 'x-should-retry': 'false' }),
);
endpoint.use('*', async (c, next) => {
  const person = personOf(/^Bearer (.+)$/i.exec(c.req.header('authorization') ?? '')?.[1] ?? '');
  if (person === undefined) {
    throw refusal(401, 'This is not the key of PTA. It stands on the page of a trained model.', 'invalid_api_key');
  }
  return as(person, next);
});
const seconds = (iso: string | null) => Math.floor((iso === null ? Date.now() : Date.parse(iso)) / 1000);
endpoint.get('/models', (c) =>
  c.json({
    object: 'list',
    data: askable()
      .filter(isOn)
      .map((r) => ({ id: modelId(r), object: 'model', created: seconds(r.finished), owned_by: 'pta' })),
  }),
);
endpoint.post('/chat/completions', async (c) => {
  const {
      model,
      messages,
      stream: inPieces,
      usage: counts,
      ...how
    } = asked(
      await c.req.json().catch(() => {
        throw refusal(400, 'The request is not JSON.');
      }),
    ),
    run = modelFor(model),
    system = run.made?.system;
  // The instructions it was trained with, unless the app brings its own.
  const prompt: Prompt = {
    ...how,
    messages:
      system === undefined || messages.some((m) => m.role === 'system')
        ? messages
        : [{ role: 'system', content: system }, ...messages],
  };
  const every = { id: `chatcmpl-${randomUUID()}`, created: seconds(null), model };
  if (!inPieces) {
    const it = await answered(run.id, prompt, () => undefined, c.req.raw.signal);
    return c.json({
      ...every,
      object: 'chat.completion',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: it.said, refusal: null },
          logprobs: null,
          finish_reason: it.end,
        },
      ],
      usage: usageOf(it),
    });
  }
  return streamSSE(c, async (stream) => {
    const gone = new AbortController();
    stream.onAbort(() => gone.abort());
    let sent = Promise.resolve(),
      some = false;
    const send = (data: unknown) => {
      sent = sent.then(() => stream.writeSSE({ data: typeof data === 'string' ? data : JSON.stringify(data) }));
    };
    const chunk = (delta: object, finish_reason: string | null = null) =>
      send({
        ...every,
        object: 'chat.completion.chunk',
        choices: [{ index: 0, delta, logprobs: null, finish_reason }],
      });
    chunk({ role: 'assistant', content: '' });
    try {
      const it = await answered(
        run.id,
        prompt,
        (content) => {
          some = true;
          chunk({ content });
        },
        gone.signal,
      );
      // A provider gives the answer in one piece.
      if (!some && it.said) {
        chunk({ content: it.said });
      }
      chunk({}, it.end);
      if (counts) {
        send({ ...every, object: 'chat.completion.chunk', choices: [], usage: usageOf(it) });
      }
      send('[DONE]');
    } catch (error) {
      send(inOpenAIs(error));
    }
    await sent;
  });
});
endpoint.all('*', () => {
  throw refusal(404, 'PTA answers at /v1/chat/completions and /v1/models.');
});
