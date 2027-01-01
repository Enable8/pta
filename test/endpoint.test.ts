import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { Hono } from 'hono';

/** A stand-in for uv: it keeps what it was asked. "long" cannot be read, "break" breaks, "wait" takes until it is stopped. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
writeFileSync(
  join(DATA, 'uv'),
  `#!/bin/bash
folder="\${@: -1}"
if [[ "$*" == *"hosted.py reply"* ]]; then cat > "$folder/asked.json"; echo '{"said":"Arr","seconds":1,"read":9,"wrote":2,"end":"stop"}'; exit; fi
if [[ "$*" == *"mac.py chat"* ]]; then
  echo x >> "$folder/loads"; echo '{"gpu":1}'
  while read -r line; do echo "$line" > "$folder/asked.json"
    case "$line" in *long*) echo '{"wrong":"Too long"}';; *break*) echo "No memory" >&2; exit 1;; *wait*) exec sleep 30;; *) echo '{"piece":"Ahoy"}'; echo '{"piece":" there"}'; echo '{"said":"Ahoy there","read":7,"wrote":3,"end":"length"}';; esac
  done; exit
fi
exec -a "$folder" sleep 30
`,
);
chmodSync(join(DATA, 'uv'), 0o755);
const settings = { max_steps: 1, learning_rate: 1, batch_size: 1, seq_len: 1 };
function put(id: string, where: string, more: object = {}) {
  const home = join(DATA, 'runs', id);
  mkdirSync(join(home, 'dataset'), { recursive: true });
  writeFileSync(
    join(home, 'run.json'),
    JSON.stringify({
      id,
      where,
      dataset: 'rows',
      base_model: 'a/b',
      examples: 1,
      settings,
      created: '2027-01-01T00:00:00.000Z',
      status: 'trained',
      provider_run: '1',
      finished: new Date().toISOString(),
      error: null,
      made: { base: 'a/b', system: 'Talk like a pirate.', sampler: 's', trainings: [] },
      ...more,
    }),
  );
  writeFileSync(
    join(home, 'settings.json'),
    JSON.stringify({
      model: 'accounts/fireworks/models/qwen4-35b-a3b',
      revision: 'c1',
      system: [],
      price: { prefill: 9, sample: 9 },
    }),
  );
  writeFileSync(
    join(home, 'dataset/train.jsonl'),
    `${JSON.stringify({
      messages: [
        { role: 'user', content: 'Learned' },
        { role: 'assistant', content: 'x' },
      ],
    })}\n`,
  );
}
put('here', 'mac');
put('away', 'fireworks');
put('elsewhere', 'together');
put('half', 'mac', { status: 'failed' });
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}`, FIREWORKS_API_KEY: 'key-f' });
const { endpoint, endpointOf, turn } = await import('../server/endpoint.ts'),
  training = await import('../server/training.ts'),
  { release } = await import('../server/mac.ts');
after(() => {
  release();
  rmSync(DATA, { recursive: true, force: true });
});

const app = new Hono().route('/v1', endpoint),
  shown = await endpointOf('here', 'http://127.0.0.1:1');
assert.ok(shown.on);
const key = { authorization: `Bearer ${shown.key}` },
  hi = [{ role: 'user', content: 'Hi' }];
const post = (body: object, headers: Record<string, string> = key, signal?: AbortSignal) =>
  app.request('/v1/chat/completions', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    ...(signal ? { signal } : null),
  });
const askedOf = (id: string) => {
  const it: { messages: Array<unknown> } = JSON.parse(readFileSync(join(DATA, 'runs', id, 'asked.json'), 'utf8'));
  return it;
};
const ask = (more: object) => post({ model: 'mac/here', messages: hi, ...more }),
  askAway = (more: object = {}) => ask({ model: 'fireworks/away', ...more });
const names = async (): Promise<Array<string>> => {
  const { data }: { data: Array<{ id: string }> } = await (await app.request('/v1/models', { headers: key })).json();
  return data.map((m) => m.id);
};
async function refused(answer: Response, status: number, code: string | null, words: RegExp) {
  assert.equal(answer.status, status);
  assert.equal(answer.headers.get('x-should-retry'), 'false');
  const { error } = await answer.json();
  assert.match(error.message, words);
  assert.equal(error.code, code);
  assert.ok('param' in error && error.type);
}

void test('without the key of the app nothing answers, and no other page in the browser is let in', async () => {
  for (const headers of [
    {},
    { authorization: 'Bearer ' },
    { authorization: 'Bearer gw-guess' },
    { authorization: shown.key },
  ] as Array<Record<string, string>>) {
    await refused(await app.request('/v1/models', { headers }), 401, 'invalid_api_key', /key/);
    await refused(await post({ model: 'mac/here', messages: hi }, headers), 401, 'invalid_api_key', /key/);
  }
  const page = await app.request('/v1/chat/completions', {
    method: 'OPTIONS',
    headers: { origin: 'https://example.com', 'access-control-request-method': 'POST' },
  });
  assert.equal(page.status, 401);
  assert.equal(page.headers.get('access-control-allow-origin'), null);
  assert.equal(statSync(join(DATA, 'endpoint.json')).mode & 0o777, 0o600);
  assert.deepEqual(await endpointOf('here', 'http://127.0.0.1:1'), {
    on: true,
    address: 'http://127.0.0.1:1/v1',
    model: 'mac/here',
    key: shown.key,
  });
});
void test('a model on this Mac answers in the form of OpenAI, with the instructions it was trained with', async () => {
  const answer = await (await post({ model: 'mac/here', messages: hi })).json();
  assert.equal(answer.object, 'chat.completion');
  assert.equal(answer.model, 'mac/here');
  assert.deepEqual(
    [answer.choices[0].message.content, answer.choices[0].finish_reason, answer.usage],
    ['Ahoy there', 'length', { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 }],
  );
  assert.deepEqual(askedOf('here'), {
    max_tokens: 4000,
    temperature: 0,
    top_p: 1,
    messages: [{ role: 'system', content: 'Talk like a pirate.' }, ...hi],
  });
  const own = [
    { role: 'developer', content: 'Be brief.' },
    {
      role: 'user',
      content: [
        { type: 'text', text: 'H' },
        { type: 'text', text: 'i' },
      ],
    },
  ];
  await post({
    model: 'mac/here',
    messages: own,
    max_completion_tokens: 5,
    temperature: 0.5,
    top_p: null,
    tools: [],
    presence_penalty: 0,
  });
  assert.deepEqual(askedOf('here'), {
    max_tokens: 5,
    temperature: 0.5,
    top_p: 1,
    messages: [{ role: 'system', content: 'Be brief.' }, ...hi],
  });
});
void test('a stream brings the pieces, then the end and the tokens', async () => {
  const answer = await post({ model: 'mac/here', messages: hi, stream: true, stream_options: { include_usage: true } }),
    lines = (await answer.text())
      .split('\n\n')
      .filter(Boolean)
      .map((l) => l.replace('data: ', ''));
  assert.match(answer.headers.get('content-type') ?? '', /event-stream/);
  assert.equal(lines.at(-1), '[DONE]');
  const chunks = lines.slice(0, -1).map((l) => {
    const it: {
      choices: Array<{ delta: { content?: string }; finish_reason: string | null }>;
      usage?: { total_tokens: number };
    } = JSON.parse(l);
    return it;
  });
  assert.deepEqual(
    chunks.flatMap((c) => c.choices.map((it) => it.delta.content)),
    ['', 'Ahoy', ' there', undefined],
  );
  assert.equal(chunks.at(-2)?.choices[0].finish_reason, 'length');
  assert.deepEqual([chunks.at(-1)?.choices, chunks.at(-1)?.usage?.total_tokens], [[], 10]);
  assert.match(
    await (await post({ model: 'mac/here', messages: [{ role: 'user', content: 'long' }], stream: true })).text(),
    /data: \{"error":\{"message":"Too long","type":"invalid_request_error"/,
  );
});
void test('it may be asked about what it learned from, and a score still may not', async () => {
  const learned = [{ role: 'user', content: 'Learned' }] as const;
  assert.equal((await post({ model: 'mac/here', messages: learned })).status, 200);
  await assert.rejects(training.answersOf('here', [learned]), /trained on 1 of the 1/);
});
void test('what cannot be done is said', async () => {
  await refused(await ask({ model: 'gpt' }), 404, 'model_not_found', /no model "gpt"/);
  await refused(await ask({ model: 'mac/half' }), 404, 'model_not_found', /mac\/half/);
  await refused(
    await ask({ tools: [{ type: 'function' }], n: 2, response_format: { type: 'json_object' } }),
    400,
    'unsupported_parameter',
    /tools, n, response_format/,
  );
  await refused(
    await ask({ messages: [{ role: 'user', content: [{ type: 'image_url', image_url: { url: 'x' } }] }] }),
    400,
    null,
    /only text/,
  );
  await refused(await ask({ messages: [{ role: 'tool', content: 'x' }] }), 400, null, /"tool"/);
  for (const more of [{ messages: [] }, { messages: 'Hi' }, { max_tokens: 0 }, { temperature: 3 }]) {
    await refused(await ask(more), 400, null, /./);
  }
  await refused(await ask({ messages: [{ role: 'user', content: 'long' }] }), 400, null, /Too long/);
  await refused(await ask({ messages: [{ role: 'user', content: 'break' }] }), 500, null, /No memory/);
  await refused(
    await app.request('/v1/chat/completions', { method: 'POST', headers: key, body: '{' }),
    400,
    null,
    /not JSON/,
  );
  await refused(
    await app.request('/v1/responses', { method: 'POST', headers: key }),
    404,
    null,
    /\/v1\/chat\/completions/,
  );
});
void test('a model that whoever asked no longer waits for stops, and the next question is answered', async () => {
  const gone = new AbortController(),
    slow = post({ model: 'mac/here', messages: [{ role: 'user', content: 'wait' }] }, key, gone.signal);
  for (let i = 0; i < 200 && !readFileSync(join(DATA, 'runs/here/asked.json'), 'utf8').includes('wait'); i++) {
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  gone.abort();
  await slow;
  assert.equal((await post({ model: 'mac/here', messages: hi })).status, 200);
});
void test('a model at a provider is off until its person says yes to the price, and can be turned off again', async () => {
  assert.deepEqual(await names(), ['mac/here']);
  assert.deepEqual(await endpointOf('away', ''), { on: false, price: { prefill: 0.12, sample: 0.96 } });
  await refused(await askAway(), 403, 'model_not_on', /Turn it on/);
  assert.equal(existsSync(join(DATA, 'runs/away/asked.json')), false);
  turn('away', true);
  assert.equal((await (await askAway()).json()).choices[0].message.content, 'Arr');
  assert.deepEqual(askedOf('away').messages[0], { role: 'system', content: 'Talk like a pirate.' });
  assert.match(await (await askAway({ stream: true })).text(), /"content":"Arr"/);
  assert.deepEqual((await names()).sort(), ['fireworks/away', 'mac/here']);
  turn('away', false);
  await refused(await askAway(), 403, 'model_not_on', /Turn it on/);
  await assert.rejects(endpointOf('elsewhere', ''), /cannot be asked/);
  assert.throws(() => turn('here', false), /always on/);
});
void test('while this Mac trains, its models do not take the memory', async () => {
  const { spawn } = await import('node:child_process'),
    home = join(DATA, 'runs/busy'),
    child = spawn(join(DATA, 'uv'), [home]);
  put('busy', 'mac', { status: 'running', provider_run: String(child.pid), finished: null });
  try {
    await refused(await post({ model: 'mac/here', messages: hi }), 503, null, /training on this Mac/);
  } finally {
    child.kill();
    rmSync(home, { recursive: true });
  }
});
