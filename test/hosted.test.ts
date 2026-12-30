import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

/** A stand-in for uv. "job" is a job at Together that loses our process once, "bad" breaks. */
const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
writeFileSync(join(DATA, 'uv'), `#!/bin/bash
folder="\${@: -1}"
echo "$FIREWORKS_API_KEY$TOGETHER_API_KEY" > "$folder/key.txt"
case "$folder" in
  *job*) if [ -f "$folder/job.json" ]; then echo '{"model":"me/job","job":"ft-1","rank":16}' > "$folder/model.json"; else echo '{"id":"ft-1"}' > "$folder/job.json"; fi;;
  *bad*) echo "It could cost more" >&2; exit 1;;
  *) echo '[]' > "$folder/tests.json"; echo '{"model":"accounts/me/models/good","job":"session-1","rank":16,"format":"qwen"}' > "$folder/model.json";;
esac
`);
chmodSync(join(DATA, 'uv'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}`, FIREWORKS_API_KEY: 'key-f', TOGETHER_API_KEY: 'key-t', TINKER_API_KEY: '' });
const sets = await import('../server/datasets.ts'), training = await import('../server/training.ts'), hosted = await import('../server/hosted.ts');
after(() => rmSync(DATA, { recursive: true, force: true }));
async function until(look: () => boolean) { for (let i = 0; i < 200; i++) { if (look()) { return; } await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('It never happened.'); }

sets.createDataset('rows', 'table', 'Rows');
await sets.addRows('rows', [{ data: { q: 'one', a: '1', split: 'train' }, sources: [] }, { data: { q: 'two', a: '2', split: 'test' }, sources: [] }]);
const prepare = (name: string, where: 'fireworks' | 'together' | 'tinker', base_model: string) => training.prepare({ name, where, dataset: 'rows', base_model, prompt_column: 'q', answer_column: 'a', system_prompt: 'Count.', settings: { max_steps: 3, learning_rate: 1e-4, batch_size: 8, seq_len: 512 } });

void test('the question names the most it can cost, and the trained model is found', async () => {
  prepare('good', 'fireworks', 'Qwen/Qwen4-35B-A3B');
  assert.match(await training.question('good'), /at Fireworks\? It sends 1 examples.*test rows.*at most \$0\.\d\d/);
  await training.start('good');
  await until(() => training.getRun('good').status === 'trained');
  assert.equal(training.getRun('good').provider_run, 'accounts/me/models/good');
  assert.deepEqual(training.getRun('good').made, {
    name: 'accounts/me/models/good', base: 'accounts/fireworks/models/qwen4-35b-a3b', lora: { rank: 16 }, format: 'qwen', system: 'Count.',
    trainings: [{
      run: 'good', where: 'fireworks', job: 'session-1', dataset: 'rows', version: { id: sets.datasetVersions('rows')[0].id, number: 2 }, examples: 1,
      settings: { max_steps: 3, learning_rate: 1e-4, batch_size: 8, seq_len: 512 }, finished: training.getRun('good').finished, programs: [...hosted.NEEDS.fireworks],
    }],
  });
  assert.equal(readFileSync(join(DATA, 'runs/good/key.txt'), 'utf8').trim(), 'key-f');
  prepare('free', 'fireworks', 'thinkingmachines/Inkling-2-Small');
  assert.match(await training.question('free'), /costs nothing/);
});
void test('a job at Together costs at least $4, and is watched again rather than started again', async () => {
  prepare('job', 'together', 'Qwen/Qwen3.5-4B');
  assert.match(await training.question('job'), /24 passes and costs at most \$4\.00/);
  await training.start('job');
  await until(() => existsSync(join(DATA, 'runs/job/job.json')));
  await new Promise((r) => { setTimeout(r, 200); });
  assert.equal(readFileSync(join(DATA, 'runs/job/key.txt'), 'utf8').trim(), 'key-t');
  assert.equal(training.getRun('job').status, 'running');
  await training.refresh();
  await until(() => training.getRun('job').status === 'trained');
  assert.deepEqual([training.getRun('job').made?.name, training.getRun('job').made?.trainings[0]?.job], ['me/job', 'ft-1']);
});
void test('a wrong model or a missing key is said, and a broken training says why', async () => {
  prepare('wrong', 'together', 'a/b');
  await assert.rejects(training.question('wrong'), /cannot train "a\/b" from here/);
  prepare('unconnected', 'tinker', 'Qwen/Qwen3.5-4B');
  await assert.rejects(training.start('unconnected'), /Tinker is not connected/);
  prepare('bad', 'fireworks', 'Qwen/Qwen4-35B-A3B');
  await training.question('bad');
  await training.start('bad');
  await until(() => training.getRun('bad').status === 'failed');
  assert.match(training.getRun('bad').error!, /could cost more/);
});
/** 40 rows of 160 tokens each as the plan counts them, and 10 test rows. */
async function told(where: 'fireworks' | 'together', base: string, more: object, testAt?: Array<number>) {
  const todo = await hosted.plan(where, 'x', base, { examples: 40, characters: 12_000, tests: 10, testCharacters: 3000, testAt, settings: { max_steps: 10, learning_rate: 1e-5, batch_size: 8, seq_len: 512, ...more } });
  return { todo, says: hosted.question(where, todo) };
}
void test('rl and opd say what a step does, and every answer counts in the most it can cost', async () => {
  const free = await told('fireworks', 'thinkingmachines/Inkling-2-Small', { technique: 'rl' });
  assert.match(free.says, /for 10 steps\. In each step it answers 8 prompts 4 times with at most 256 tokens, and learns from the answers that equal the one in the row\. It costs nothing/);
  assert.deepEqual([free.todo.samples, free.todo.max_tokens, free.todo.temperature], [4, 256, 1]);
  // 640 answers, each (160 × $0.12 + 100 × $0.96 + 260 × $0.65) a million, and the test rows twice: $0.2015.
  assert.equal((await told('fireworks', 'Qwen/Qwen4-35B-A3B', { technique: 'rl', samples: 8, max_tokens: 100 })).todo.most, 0.21);
  // The teacher reads each answer after its own 10 tokens of instructions, at $1.86 a million: $0.3214 more.
  const taught = await told('fireworks', 'Qwen/Qwen4-35B-A3B', { technique: 'opd', samples: 8, max_tokens: 100, teacher_model: 'Qwen/Qwen3.8-27B', teacher_prompt: 'x'.repeat(30) });
  assert.match(taught.says, /learns from how Qwen\/Qwen3\.8-27B grades them\. It costs at most \$0\.53/);
  assert.equal(taught.todo.teacher?.model, 'accounts/fireworks/models/qwen3p8-27b');
  const alone = await told('fireworks', 'thinkingmachines/Inkling-2-Small', { technique: 'opd', teacher_prompt: 'Answer in one word.' });
  assert.match(alone.says, /how the untrained model with the teacher's instructions grades them\. It costs nothing/);
  assert.equal(alone.todo.teacher, undefined);
  await assert.rejects(told('fireworks', 'thinkingmachines/Inkling-2-Small', { technique: 'opd' }), /needs a teacher/);
  await assert.rejects(told('fireworks', 'thinkingmachines/Inkling-2-Small', { technique: 'opd', teacher_model: 'a/b' }), /has no "a\/b" to be the teacher/);
  await assert.rejects(told('fireworks', 'zai-org/GLM-5.3-Flash', { technique: 'opd', teacher_model: 'thinkingmachines/Inkling-2-Small' }), /free only while it is the model being trained/);
  await assert.rejects(told('together', 'Qwen/Qwen3.5-4B', { technique: 'rl' }), /only on rows with their answers/);
});
void test('each test on the way is in the question and in the price', async () => {
  const twice = await told('fireworks', 'Qwen/Qwen4-35B-A3B', {}), six = await told('fireworks', 'Qwen/Qwen4-35B-A3B', {}, [2, 4, 6, 8]);
  // One round: 1600 tokens read at $0.12 and 10 answers of at most 1000 at $0.96 a million, $0.0098. Before and after it is $0.0282 with the training, with four more $0.0674.
  assert.deepEqual([twice.todo.most, six.todo.most, six.todo.test_at], [0.03, 0.07, [2, 4, 6, 8]]);
  assert.match(six.says, /for 10 steps\. It answers the test rows before, 4 times on the way, and after\. It costs at most \$0\.07/);
  assert.doesNotMatch(twice.says, /on the way/);
});
void test('agent_rl says what a step does, counts every try as the longest it may get, and needs Harbor and Docker here', async () => {
  for (const program of ['harbor', 'docker']) { writeFileSync(join(DATA, program), ''); }
  const free = await told('fireworks', 'thinkingmachines/Inkling-2-Small', { technique: 'agent_rl', batch_size: 2 });
  assert.match(free.says, /for 10 steps\. In each step it works on 2 tasks 4 times each, with at most 10 answers of 256 tokens for a try, and learns from the tries that went better than the others\. It costs nothing/);
  assert.deepEqual([free.todo.samples, free.todo.max_turns], [4, 10]);
  // 12 tries of at most 5 turns. A turn reads 2000 tokens at $0.12 and writes 100 at $0.96 a million, and is trained on at $0.65: $0.0982. The 10 test tasks are tried 2 times before and after: $0.0672 more.
  assert.equal((await told('fireworks', 'Qwen/Qwen4-35B-A3B', { technique: 'agent_rl', max_steps: 3, batch_size: 2, samples: 2, max_turns: 5, max_tokens: 100, seq_len: 2000 })).todo.most, 0.17);
  await assert.rejects(told('together', 'Qwen/Qwen3.5-4B', { technique: 'agent_rl' }), /only on rows with their answers/);
  const path = process.env.PATH;
  process.env.PATH = join(DATA, 'nowhere');
  try { await assert.rejects(told('fireworks', 'thinkingmachines/Inkling-2-Small', { technique: 'agent_rl' }), /Harbor and Docker are not installed here/); } finally { process.env.PATH = path; }
});
