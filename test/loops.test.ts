import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { arr, compile, num } from '@earendil-works/pi-schema';
import { anObject, json, read } from '../server/shapes.ts';

const anything = compile(json), batches = compile(arr(arr(num())));
/** hosted.py with stand-ins for the packages of Tinker, and the batches of mac.py without a model. Nothing is trained and nothing leaves this computer. */
const DATA = mkdtempSync(join(tmpdir(), 'groundwork-')), skip = spawnSync('python3', ['--version']).status !== 0;
after(() => rmSync(DATA, { recursive: true, force: true }));
const fake = (path: string, text: string) => { mkdirSync(join(DATA, 'py', path, '..'), { recursive: true }); writeFileSync(join(DATA, 'py', path), text); };
fake('tinker_cookbook/__init__.py', '');
fake('tinker_cookbook/tokenizer_utils.py', 'get_tokenizer = lambda name: None\n');
fake('tinker_cookbook/model_info.py', 'get_recommended_renderer_names = lambda name: ["plain"]\n');
fake('tinker_cookbook/renderers.py', `class Ints(list):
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
`);
fake('tinker.py', `import os, pathlib, signal, sys
from types import SimpleNamespace as It
stop = lambda: sys.argv[1].endswith("stopped") and os.kill(os.getpid(), signal.SIGTERM)
done = lambda value: It(result=lambda: value)
class ModelInput:
    from_ints = staticmethod(lambda tokens: tokens)
TensorData = Datum = SamplingParams = AdamParams = lambda **given: It(**given)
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
class ServiceClient:
    def create_lora_training_client(self, **given): return done(Client())
    def close(self, status):
        stop()
        (pathlib.Path(sys.argv[1]) / "closed").write_text(status)
        return done(None)
`);
const lines = (...rows: Array<[string, string]>) => rows.map(([q, a]) => `${JSON.stringify({ messages: [{ role: 'user', content: q }, { role: 'assistant', content: a }] })}\n`).join('');
function loop(name: string, more: object) {
  const folder = join(DATA, name), text = (file: string) => readFileSync(join(folder, file), 'utf8');
  mkdirSync(join(folder, 'dataset'), { recursive: true });
  writeFileSync(join(folder, 'dataset/train.jsonl'), lines(['one', 'yes'], ['two', 'no'], ['six', 'maybe'])); writeFileSync(join(folder, 'test.jsonl'), lines(['ten', 'yes'], ['ice', 'no']));
  writeFileSync(join(folder, 'settings.json'), JSON.stringify({ where: 'tinker', name, model: 'm', chat: 'm', max_steps: 5, batch_size: 3, seq_len: 64, learning_rate: 1e-4, answer: 10, price: { train: 0, prefill: 0, sample: 0 }, most: 0, ...more }));
  const it = spawnSync('python3', ['server/hosted.py', folder], { encoding: 'utf8', env: { PATH: process.env.PATH, PYTHONPATH: join(DATA, 'py'), PYTHONDONTWRITEBYTECODE: '1' } });
  return { it, has: (file: string) => existsSync(join(folder, file)), told: (file: string) => read(anything, JSON.parse(text(file)), file), steps: () => text('metrics.jsonl').trim().split('\n').map((l) => { const { at, ...rest } = read(anObject, JSON.parse(l), 'A step'); assert.equal(typeof at, 'number'); return rest; }) };
}
const said = (...steps: Array<number>) => steps.map((step) => ({ step, said: ['yes', 'yes'] }));

void test('every step is kept, a number that broke is null, and the test rows are answered on the way', { skip }, () => {
  const { it, told, steps } = loop('sft', { test_at: [1, 2, 3, 4] });
  assert.equal(it.status, 0, it.stderr);
  assert.deepEqual(steps(), [1, 2, 3, 4, 5].map((step) => ({ step, loss: step === 2 ? null : 1 / 3 })));
  assert.deepEqual(told('rounds.json'), said(0, 1, 2, 3, 4, 5));
});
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
void test('the tests on the way count in the most it may cost', { skip }, () => {
  // The two test rows have 6 tokens, and each answer at most 10: 26 tokens a round at $1 a million, before and after $0.000052.
  const priced = { price: { train: 0, prefill: 1, sample: 1 }, most: 0.00006 };
  assert.equal(loop('two', priced).it.status, 0);
  assert.match(loop('six', { ...priced, test_at: [1, 2, 3, 4] }).it.stderr, /more than the .* you agreed to/);
});
void test('on this Mac every row is trained on in every pass', { skip }, () => {
  const source = readFileSync('server/mac.py', 'utf8'), from = source.indexOf('def batches('), code = source.slice(from, source.indexOf('\nput("progress.json"', from));
  assert.ok(from > 0);
  const out = execFileSync('python3', ['-c', `import json, random
from types import SimpleNamespace
trainer = SimpleNamespace(iterate_batches=lambda rows, size, longest: [rows])
${code}
rows = [([n] * (n + 1), 0) for n in range(30)]
print(json.dumps([[row[0][0] for row in batch] for batch in batches(rows, 8, 512)]))`], { encoding: 'utf8' });
  const some = read(batches, JSON.parse(out), 'The batches');
  assert.deepEqual(some.map((b) => b.length), [8, 8, 8, 8]);
  assert.equal(new Set(some.flat()).size, 30);
});
