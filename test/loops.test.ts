import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { arr, compile, num } from '@earendil-works/pi-schema';
import { anObject, json, read } from '../server/shapes.ts';

const anything = compile(json),
  batches = compile(arr(arr(num())));
/** hosted.py with stand-ins for the packages of Tinker, and the batches of mac.py without a model. Nothing is trained and nothing leaves this computer. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  skip = spawnSync('python3', ['--version']).status !== 0;
after(() => rmSync(DATA, { recursive: true, force: true }));
const fake = (path: string, text: string) => {
  mkdirSync(join(DATA, 'py', path, '..'), { recursive: true });
  writeFileSync(join(DATA, 'py', path), text);
};
fake('tinker_cookbook/__init__.py', '');
fake('tinker_cookbook/tokenizer_utils.py', 'get_tokenizer = lambda name: None\n');
fake('tinker_cookbook/model_info.py', 'get_recommended_renderer_names = lambda name: ["plain"]\n');
fake(
  'tinker_cookbook/renderers.py',
  `class Ints(list):
    def to_ints(self): return list(self)
class Renderer:
    tokenizer = None
    def build_generation_prompt(self, messages): return Ints(ord(c) for c in messages[-1]["content"])
    def build_supervised_example(self, messages):
        a, b = messages[-2]["content"], messages[-1]["content"]
        return Ints(ord(c) for c in a + b), [0] * len(a) + [1] * len(b)
    def get_stop_sequences(self): return []
    def parse_response(self, tokens): return ("".join(map(chr, tokens)), True)
get_renderer = lambda name, tokenizer: Renderer()
get_text_content = lambda message: message
`,
);
fake(
  'tinker.py',
  `import os, pathlib, signal, sys
from types import SimpleNamespace as It
stop = lambda: sys.argv[2].endswith("stopped") and os.kill(os.getpid(), signal.SIGTERM)
done = lambda value: It(result=lambda: value)
class ModelInput:
    from_ints = staticmethod(lambda tokens: tokens)
TensorData = Datum = SamplingParams = AdamParams = lambda **given: It(**given)
class TinkerError(Exception): pass
class NotFoundError(TinkerError): pass
class Client:
    step = 0
    def save_weights_and_get_sampling_client(self): return done(self)
    def save_weights_for_sampler(self, name): return done(It(path="tinker://made"))
    def sample(self, prompt, num_samples, sampling_params):
        says = lambda n: [ord(c) for c in ("no" if n % 2 else "yes")]
        return done(It(sequences=[It(tokens=says(n), logprobs=[-1.0] * len(says(n))) for n in range(num_samples)]))
    def forward_backward(self, data, loss):
        self.step += 1
        stop()
        return done(It(metrics={"loss:sum": float("nan") if self.step == 2 else 1.0}))
    def optim_step(self, params): return done(None)
class Saved:
    def __init__(self, says): self.says = says
    def sample(self, prompt, num_samples, sampling_params): return done(It(sequences=[It(tokens=[ord(c) for c in self.says])]))
class ServiceClient:
    def create_sampling_client(self, model_path=None, base_model=None):
        if model_path == "tinker://gone": raise NotFoundError("404")
        return done(Saved("new" if model_path else "old"))
    def create_lora_training_client(self, **given): return done(Client())
    def create_training_client_from_state(self, path, base_model):
        if path == "tinker://gone": raise NotFoundError("404")
        (pathlib.Path(sys.argv[2]) / "from").write_text(f"{path} {base_model}")
        return done(Client())
    def close(self, status):
        stop()
        (pathlib.Path(sys.argv[2]) / "closed").write_text(status)
        return done(None)
`,
);
fake('fireworks/__init__.py', '');
fake('fireworks/training/__init__.py', '');
fake(
  'fireworks/training/sdk.py',
  `import pathlib, sys
from tinker import *
class Trained(Client):
    def load_state(self, path):
        (pathlib.Path(sys.argv[2]) / "from").write_text(path)
        return done(None)
    def save_state(self, name): return done(It(path=f"me/run-1/{name}"))
    def save_weights_for_sampler(self, label): return done(It(path=f"me/run/{label}"))
class Gone(Exception):
    response = It(text="sampler checkpoint 'me/run/gone' was not found on this host")
class FiretitanServiceClient:
    training_session_name = "session"
    def __init__(self, api_key, base_url): pass
    def create_lora_training_client(self, **given):
        (pathlib.Path(sys.argv[2]) / "rank").write_text(str(given["rank"]))
        return Trained()
    def create_sampling_client(self, tokenizer, model_path=None, base_model=None):
        if model_path == "me/run/gone": raise Gone("400")
        return Saved("new" if model_path else "old")
    def delete_training_session(self): (pathlib.Path(sys.argv[2]) / "closed").write_text("deleted")
    def close(self): pass
class FireworksClient:
    def __init__(self, api_key): pass
    def __enter__(self): return self
    def __exit__(self, *_): pass
    def list_training_session_checkpoints(self, session): return [{"name": "after", "promotable": True, "createTime": "2"}]
    def promote_session_checkpoint(self, name, output_model_id, base_model): return {"name": f"accounts/me/models/{output_model_id}"}
`,
);
const lines = (...rows: Array<[string, string]>) =>
  rows
    .map(
      ([q, a]) =>
        `${JSON.stringify({
          messages: [
            { role: 'user', content: q },
            { role: 'assistant', content: a },
          ],
        })}\n`,
    )
    .join('');
const ROWS: Array<[string, string]> = [
  ['one', 'yes'],
  ['two', 'no'],
  ['six', 'maybe'],
];
function loop(name: string, more: object, train = ROWS) {
  const folder = join(DATA, name),
    text = (file: string) => readFileSync(join(folder, file), 'utf8');
  mkdirSync(join(folder, 'dataset'), { recursive: true });
  writeFileSync(join(folder, 'dataset/train.jsonl'), lines(...train));
  writeFileSync(join(folder, 'test.jsonl'), lines(['ten', 'yes'], ['ice', 'no']));
  writeFileSync(
    join(folder, 'settings.json'),
    JSON.stringify({
      where: 'tinker',
      name,
      model: 'm',
      chat: 'm',
      max_steps: 5,
      batch_size: 3,
      seq_len: 64,
      learning_rate: 1e-4,
      answer: 10,
      price: { train: 0, prefill: 0, sample: 0 },
      most: 0,
      ...more,
    }),
  );
  const it = spawnSync('python3', ['server/hosted.py', 'train', folder], {
    encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      FIREWORKS_API_KEY: 'key',
      PYTHONPATH: join(DATA, 'py'),
      PYTHONDONTWRITEBYTECODE: '1',
    },
  });
  return {
    it,
    text,
    has: (file: string) => existsSync(join(folder, file)),
    told: (file: string) => read(anything, JSON.parse(text(file)), file),
    steps: () =>
      text('metrics.jsonl')
        .trim()
        .split('\n')
        .map((l) => {
          const { at, ...rest } = read(anObject, JSON.parse(l), 'A step');
          assert.equal(typeof at, 'number');
          return rest;
        }),
  };
}
const said = (...steps: Array<number>) => steps.map((step) => ({ step, said: ['yes', 'yes'] }));

void test(
  'every step is kept, a number that broke is null, and the test rows are answered on the way',
  { skip },
  () => {
    const { it, told, steps } = loop('sft', { test_at: [1, 2, 3, 4] });
    assert.equal(it.status, 0, it.stderr);
    assert.deepEqual(
      steps(),
      [1, 2, 3, 4, 5].map((step) => ({ step, loss: step === 2 ? null : 1 / 3 })),
    );
    assert.deepEqual(told('rounds.json'), said(0, 1, 2, 3, 4, 5));
  },
);
void test('a stop comes twice, and the session is still closed', { skip }, () => {
  const { it, has } = loop('stopped', {});
  assert.match(it.stderr, /You stopped it\./);
  assert.deepEqual([it.status, has('closed'), has('metrics.jsonl')], [1, true, false]);
});
void test('rl also keeps how the prompts went, and free text has no rounds', { skip }, () => {
  const { it, has, steps } = loop('rl', { technique: 'rl', samples: 2, max_tokens: 3, temperature: 1 });
  assert.equal(it.status, 0, it.stderr);
  assert.deepEqual(steps()[0], { step: 1, reward: 1 / 3, all_right: 0, all_wrong: 1 / 3, tokens: 2.5, cut_off: 0.5 });
  assert.equal(has('rounds.json'), false);
});
const practice = { technique: 'rl', samples: 2, max_tokens: 4, temperature: 1, max_steps: 1 };
void test('in rl an answer is right as the test counts it, also in other case or with a full stop', { skip }, () => {
  const { it, steps } = loop('plain', practice, [
    ['one', 'Yes.'],
    ['two', '"NO"'],
    ['six', 'maybe'],
  ]);
  assert.equal(it.status, 0, it.stderr);
  assert.partialDeepStrictEqual(steps()[0], { reward: 1 / 3, all_right: 0, all_wrong: 1 / 3 });
});
const rewarded = (name: string, more: object, ...grades: Array<object>) => {
  mkdirSync(join(DATA, name), { recursive: true });
  writeFileSync(join(DATA, name, 'grades.jsonl'), grades.map((g) => `${JSON.stringify(g)}\n`).join(''));
  return loop(name, { ...practice, graders: ['g'], ...more });
};
void test(
  'in rl the points of graders are the reward, in every step, and an answer without one is left out',
  { skip },
  () => {
    const points = [0.25, 0.75, null, 0.5, 1, 1].map((score) => ({ score })),
      { it, told, steps } = rewarded('points', { max_steps: 2 }, ...points, ...points.map(() => ({ score: 0.5 })));
    assert.equal(it.status, 0, it.stderr);
    assert.deepEqual(
      steps().map((s) => s['reward']),
      [0.7, 0.5],
    );
    const answers = told('answers.json');
    assert.ok(Array.isArray(answers) && answers.length === 12, 'each step adds its answers');
    // "yes" has 3 tokens, so it was cut off here, and no grader is asked about it.
    const cut = rewarded('cut-points', { max_tokens: 3 }, ...[1, 1, 1].map((score) => ({ score })));
    assert.equal(cut.it.status, 0, cut.it.stderr);
    assert.deepEqual(cut.steps()[0]['reward'], 0.5);
  },
);
const picks = { technique: 'rejection_sampling', samples: 4, max_tokens: 4, temperature: 1 };
void test('rejection_sampling keeps each good answer once, and learns from those alone', { skip }, () => {
  const { it, told, steps } = loop('picks', picks);
  assert.equal(it.status, 0, it.stderr);
  // "yes" and "no" come twice each. The third row wants "maybe".
  assert.deepEqual(told('kept.json'), {
    asked: 12,
    passed: 4,
    kept: 2,
    prompts: 3,
    solved: 2,
    cut_off: 0,
    ungraded: 0,
  });
  assert.deepEqual(
    steps().map((s) => s['step']),
    [1, 2, 3, 4, 5],
  );
});
void test('without a good answer nothing is trained, and one that was cut off is none', { skip }, () => {
  // "yes" has 3 tokens and "no" 2, so only "no" comes to its end.
  const cut = loop('cut', { ...picks, max_tokens: 3 });
  assert.deepEqual(
    [cut.it.status, cut.told('kept.json')],
    [0, { asked: 12, passed: 2, kept: 1, prompts: 3, solved: 1, cut_off: 6, ungraded: 0 }],
  );
  const none = loop('none', { ...picks, max_tokens: 2 });
  assert.match(
    none.it.stderr,
    /None of the 12 answers was good enough.*nothing was trained\. 12 were cut off at 2 tokens/,
  );
  assert.deepEqual([none.it.status, none.has('metrics.jsonl'), none.has('closed')], [1, false, true]);
});
void test(
  'graders decide by the threshold, an answer without a grade is not kept, and a broken grader ends it',
  { skip },
  () => {
    const by = { ...picks, graders: ['g'], threshold: 0.7 },
      graded = (name: string, ...grades: Array<object>) => {
        mkdirSync(join(DATA, name), { recursive: true });
        writeFileSync(join(DATA, name, 'grades.jsonl'), grades.map((g) => `${JSON.stringify(g)}\n`).join(''));
        return loop(name, by);
      };
    const { it, told } = graded('judged', ...[0.7, 0.69, null, 1, 0, 0.9].map((score) => ({ score })));
    assert.equal(it.status, 0, it.stderr);
    assert.deepEqual(
      told('answers.json'),
      [0, 1, 2].flatMap((row) => ['yes', 'no'].map((text) => ({ row, said: text }))),
    );
    assert.deepEqual(told('kept.json'), {
      asked: 12,
      passed: 6,
      kept: 3,
      prompts: 3,
      solved: 3,
      cut_off: 0,
      ungraded: 1,
    });
    assert.match(graded('unjudged', { error: 'No login' }).it.stderr, /The answers could not be graded: No login/);
  },
);
void test('the tests on the way count in the most it may cost', { skip }, () => {
  // The two test rows have 6 tokens, and each answer at most 10: 26 tokens a round at $1 a million, before and after $0.000052.
  const priced = { price: { train: 0, prefill: 1, sample: 1 }, most: 0.00006 };
  assert.equal(loop('two', priced).it.status, 0);
  assert.match(loop('six', { ...priced, test_at: [1, 2, 3, 4] }).it.stderr, /more than the .* you agreed to/);
});
function talk(mode: 'ask' | 'score', name: string, input: string, where = 'tinker', more: object = {}) {
  const folder = join(DATA, `saved-${where}-${name}`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, 'settings.json'),
    JSON.stringify({ where, model: 'm', chat: 'm', max_steps: 1, batch_size: 1, seq_len: 64, answer: 10 }),
  );
  writeFileSync(
    join(folder, 'run.json'),
    JSON.stringify({
      made: { name: `tinker://${name}`, sampler: `me/run/${name}`, base: 'm', format: 'plain', ...more },
    }),
  );
  const { stdout, stderr } = spawnSync('python3', ['server/hosted.py', mode, folder], {
    encoding: 'utf8',
    input,
    env: {
      PATH: process.env.PATH,
      FIREWORKS_API_KEY: 'key',
      PYTHONPATH: join(DATA, 'py'),
      PYTHONDONTWRITEBYTECODE: '1',
    },
  });
  return {
    said: stdout ? read(anything, JSON.parse(stdout), 'The answer') : null,
    stderr,
    closed: readFileSync(join(folder, 'closed'), 'utf8'),
  };
}
void test(
  'a saved model at Tinker is asked beside the untrained one, says what it read and wrote, and may be gone',
  { skip },
  () => {
    assert.deepEqual(talk('ask', 'here', 'Hi').said, { before: 'old', after: 'new' });
    const scored = talk('score', 'here', JSON.stringify([[{ role: 'user', content: 'four' }]]));
    assert.ok(Array.isArray(scored.said));
    assert.partialDeepStrictEqual(scored.said, [{ said: 'new', read: 4, wrote: 3 }]);
    const gone = talk('ask', 'gone', 'Hi');
    assert.deepEqual(
      [gone.said, gone.stderr.trim(), gone.closed],
      [null, 'Tinker no longer has this model. Its weights were deleted there or have expired.', 'errored'],
    );
  },
);
void test(
  'a training at Fireworks keeps its last weights, which are asked without a training, and may be gone',
  { skip },
  () => {
    const { it, told } = loop('kept', { where: 'fireworks', free: true, test_at: [2] });
    assert.equal(it.status, 0, it.stderr);
    assert.partialDeepStrictEqual(told('model.json'), { model: 'accounts/me/models/kept', sampler: 'me/run/after' });
    assert.deepEqual(talk('ask', 'here', 'Hi', 'fireworks'), {
      said: { before: 'old', after: 'new' },
      stderr: '',
      closed: 'deleted',
    });
    assert.deepEqual(talk('ask', 'gone', 'Hi', 'fireworks'), {
      said: null,
      stderr: 'Fireworks no longer has this model. Its weights were deleted there or have expired.\n',
      closed: 'deleted',
    });
  },
);
void test(
  'a training goes on from the weights of an earlier one, which then stand for the model before it',
  { skip },
  () => {
    const begun = { path: 'tinker://first', rank: 8, format: 'plain' },
      { it, text, told } = loop('on', { start: begun });
    assert.equal(it.status, 0, it.stderr);
    assert.equal(text('from'), 'tinker://first m', 'the base model is named, so its price stays the one that was said');
    assert.partialDeepStrictEqual(told('model.json'), { start: 'tinker://first', rank: 8 });
    const there = loop('on-fireworks', { where: 'fireworks', free: true, start: { ...begun, path: 'me/run-1/state' } });
    assert.equal(there.it.status, 0, there.it.stderr);
    assert.deepEqual([there.text('from'), there.text('rank')], ['me/run-1/state', '8']);
    assert.partialDeepStrictEqual(there.told('model.json'), {
      start: 'me/run/before',
      sampler: 'me/run/after',
      state: 'me/run-1/state',
    });
    assert.deepEqual(
      talk('ask', 'on', 'Hi', 'tinker', { start: 'tinker://first' }).said,
      { before: 'new', after: 'new' },
      'the untrained model is not asked',
    );
    const gone = loop('lost', { start: { path: 'tinker://gone' } });
    assert.deepEqual([gone.it.status, gone.text('closed')], [1, 'errored']);
    assert.match(gone.it.stderr, /no longer has the model it was to go on from/);
    assert.equal(loop('anew', {}).has('from'), false);
  },
);
void test('on this Mac every row is trained on in every pass', { skip }, () => {
  const source = readFileSync('server/mac.py', 'utf8'),
    from = source.indexOf('def batches('),
    code = source.slice(from, source.indexOf('\nput("progress.json"', from));
  assert.ok(from > 0);
  const out = execFileSync(
    'python3',
    [
      '-c',
      `import json, random
from types import SimpleNamespace
trainer = SimpleNamespace(iterate_batches=lambda rows, size, longest: [rows])
${code}
rows = [([n] * (n + 1), 0) for n in range(30)]
print(json.dumps([[row[0][0] for row in batch] for batch in batches(rows, 8, 512)]))`,
    ],
    { encoding: 'utf8' },
  );
  const some = read(batches, JSON.parse(out), 'The batches');
  assert.deepEqual(
    some.map((b) => b.length),
    [8, 8, 8, 8],
  );
  assert.equal(new Set(some.flat()).size, 30);
});
