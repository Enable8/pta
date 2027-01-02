import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { serve } from '@hono/node-server';
import { Client, StreamableHTTPClientTransport, isInputRequiredResult } from '@modelcontextprotocol/client';
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events';
import { anObject, fieldAt, read, strings } from '../server/shapes.ts';
import type { JsonObject } from '../server/shapes.ts';

/** A stand-in for uv: the last argument is the folder of the run. It takes two steps, then answers the test row. asked.txt keeps what it was asked to run. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
writeFileSync(
  join(DATA, 'uv'),
  `#!/bin/bash
folder="\${@: -1}"
echo "$@" > "$folder/asked.txt"
echo '{"step":1,"phase":"training","loss":0.5}' > "$folder/progress.json"; sleep 1.3
echo '{"step":2,"phase":"training","loss":0.25}' > "$folder/progress.json"; sleep 1.3
echo '[{"prompt":"q","right":"a","before":"b","after":"a"}]' > "$folder/tests.json"
`,
);
// agent_rl runs its tasks with Harbor in Docker. These stand in, so the test needs neither on this computer.
for (const program of ['uv', 'harbor', 'docker']) {
  if (program !== 'uv') {
    writeFileSync(join(DATA, program), '#!/bin/bash\n');
  }
  chmodSync(join(DATA, program), 0o755);
}
Object.assign(process.env, {
  DATA_DIR: DATA,
  PATH: `${DATA}:${process.env.PATH}`,
  FIREWORKS_API_KEY: 'key-f',
});
for (const name of ['GOOGLE_CLIENT_ID', 'GITHUB_CLIENT_ID']) {
  delete process.env[name];
}
const sets = await import('../server/datasets.ts'),
  training = await import('../server/training.ts'),
  { handler } = await import('../server/training-mcp.ts'),
  graders = await import('../server/graders.ts'),
  grading = await import('../server/grading.ts'),
  { MODELS } = await import('../server/mac.ts'),
  { LEAD } = await import('../server/team.ts');

/** The server at an address of this computer, and a client as somebody else would write it. */
const at = await new Promise<{ port: number; close: () => void }>((ready) => {
  const it = serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => handler.fetch(request) }, ({ port }) =>
    ready({ port, close: () => it.close() }),
  );
});
const events = new EventsClientExtension(),
  client = new Client(
    { name: 'test', version: '1.0.0' },
    {
      versionNegotiation: { mode: 'auto' },
      capabilities: { elicitation: { form: {} } },
      inputRequired: { autoFulfill: false },
      extensions: [events],
    },
  );
await client.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${at.port}/api/training`)));
after(async () => {
  await client.close();
  await handler.close();
  at.close();
  rmSync(DATA, { recursive: true, force: true });
});

sets.createDataset('rows', 'table', 'Rows');
await sets.addRows('rows', [
  { data: { q: 'one', a: '1', split: 'train' }, sources: [] },
  { data: { q: 'two', a: '2', split: 'test' }, sources: [] },
]);
const every = (name: string) => ({
  name,
  dataset: 'rows',
  prompt_column: 'q',
  answer_column: 'a',
  max_steps: 2,
  learning_rate: 5e-5,
  seq_len: 512,
});
const order = (name: string): JsonObject => ({
  ...every(name),
  where: 'mac',
  base_model: 'mlx-community/gemma-4-e4b-it-4bit',
  batch_size: 4,
});
const sampled = (name: string): JsonObject => ({
  ...every(name),
  where: 'fireworks',
  base_model: 'thinkingmachines/Inkling-2-Small',
  prompts_per_step: 4,
  samples: 2,
  max_tokens: 16,
});
const practice = (name: string, benchmark?: string): JsonObject => ({
  name,
  where: 'fireworks',
  base_model: 'thinkingmachines/Inkling-2-Small',
  dataset: 'jobs',
  ...(benchmark ? { benchmark } : null),
  max_steps: 2,
  learning_rate: 1e-5,
  tasks_per_step: 2,
  samples: 4,
  max_turns: 6,
  max_tokens: 256,
  seq_len: 4096,
});
/** One round: the question, or what the tool said. */
async function call(tool: string, args: JsonObject, answer?: 'accept' | 'decline') {
  const result = await client.callTool(
    { name: tool, arguments: args, ...(answer ? { inputResponses: { start: { action: answer } } } : null) },
    { allowInputRequired: true },
  );
  if (!isInputRequiredResult(result)) {
    return {
      said: result.content.map((c) => (c.type === 'text' ? c.text : '')).join(''),
      failed: result.isError === true,
    };
  }
  const asks = result.inputRequests?.['start'];
  return { question: asks?.method === 'elicitation/create' ? asks.params.message : '' };
}
const started = (name: string) => existsSync(join(DATA, 'runs', name, 'log.txt'));

void test('each technique is a tool, and its parameters are what it needs', async () => {
  const { tools } = await client.listTools(),
    named = (name: string) => read(anObject, tools.find((t) => t.name === name)?.inputSchema, name),
    needs = (name: string) => read(strings, named(name)['required'], name);
  assert.deepEqual(
    tools.map((t) => t.name),
    ['sft', 'rl', 'opd', 'agent_rl', 'rejection_sampling', 'read_training'],
  );
  assert.deepEqual(fieldAt(named('sft'), 'properties.where.enum'), ['mac', 'prime', 'fireworks', 'together', 'tinker']);
  assert.deepEqual(fieldAt(named('rl'), 'properties.where.enum'), ['mac', 'tinker', 'fireworks']);
  assert.deepEqual(fieldAt(named('opd'), 'properties.where.enum'), ['tinker', 'fireworks']);
  assert.ok(needs('sft').includes('batch_size') && !needs('rl').includes('batch_size'));
  assert.ok(
    ['prompts_per_step', 'samples', 'max_tokens'].every((p) => needs('rl').includes(p)) &&
      !needs('rl').includes('temperature'),
  );
  assert.ok(needs('opd').includes('teacher_model') && fieldAt(named('rl'), 'properties.teacher_model') === undefined);
  assert.deepEqual(
    [fieldAt(named('agent_rl'), 'properties.where.enum'), needs('agent_rl')],
    [
      ['mac', 'tinker', 'fireworks'],
      [
        'name',
        'where',
        'dataset',
        'base_model',
        'max_steps',
        'learning_rate',
        'tasks_per_step',
        'samples',
        'max_turns',
        'max_tokens',
        'seq_len',
      ],
    ],
  );
  assert.ok(
    ['prompt_column', 'answer_column', 'system_prompt'].every(
      (p) => fieldAt(named('agent_rl'), `properties.${p}`) === undefined,
    ),
  );
  assert.ok(
    ['opd', 'agent_rl'].every((tool) =>
      Object.values(read(anObject, named(tool)['properties'], tool)).every(
        (p) => typeof fieldAt(p, 'description') === 'string',
      ),
    ),
  );
  assert.deepEqual(
    (await events.list()).events.map((e) => e.name),
    ['training.progress'],
  );
  await assert.rejects(
    events.subscribe({ name: 'training.progress', arguments: { run: '../x' } }),
    /must match pattern/,
  );
});
void test('a call asks first, a yes starts it, and a subscriber hears of every step until it is trained', async () => {
  const first = await call('sft', order('good'));
  assert.match(
    first.question ?? '',
    /Train "good" on this Mac\? It teaches mlx-community\/gemma-4-e4b-it-4bit.*1 examples.*costs nothing.*5\.2 GB/,
  );
  assert.equal((await call('sft', order('good'))).question, first.question, 'the same call asks again');
  assert.deepEqual(
    [training.listRuns().map((r) => `${r.id} ${r.status}`), started('good')],
    [['good prepared'], false],
  );
  const heard: Array<JsonObject> = [],
    news = await events.subscribe({ name: 'training.progress', arguments: { run: 'good' }, cursor: '0' });
  const listening = (async () => {
    for await (const event of news) {
      heard.push(read(anObject, event.data, 'The event'));
      if (event.data['status'] === 'trained') {
        break;
      }
    }
  })();
  assert.match((await call('sft', order('good'), 'accept')).said ?? '', /^Started "good" on this Mac\./);
  assert.deepEqual(await call('sft', order('good'), 'accept'), { said: '"good" was started already.', failed: true });
  await listening;
  await news.cancel();
  assert.deepEqual(heard[0], { run: 'good', status: 'prepared', of: 2 });
  assert.ok(
    heard.some((e) => e['status'] === 'running' && e['phase'] === 'training' && e['step'] === 1 && e['loss'] === 0.5),
    JSON.stringify(heard),
  );
  assert.deepEqual(heard.at(-1), { run: 'good', status: 'trained', of: 2, phase: 'training', step: 2, loss: 0.25 });
  assert.equal(training.detailsOf('good').tests?.length, 1);
});
const curve = (step: number) =>
  `${JSON.stringify({ step, at: 1000 + step, loss: step === 77 ? null : step === 50 ? -1 : step })}\n`;
void test('read_training asks nobody, thins a long curve and still names where it was lowest and where it broke', async () => {
  writeFileSync(
    join(DATA, 'runs/good/metrics.jsonl'),
    `${Array.from({ length: 200 }, (_, n) => curve(n + 1)).join('')}{"step":201,"lo`,
  );
  const it = read(anObject, JSON.parse((await call('read_training', { run: 'good' })).said ?? ''), 'The numbers'),
    loss = read(anObject, fieldAt(it, 'metrics.loss'), 'loss');
  assert.deepEqual(
    [it['status'], it['step'], it['of'], loss['first'], loss['last'], loss['min'], loss['not_a_number_at']],
    ['trained', 200, 2, { step: 1, value: 1 }, { step: 200, value: 200 }, { step: 50, value: -1 }, [77]],
  );
  assert.equal(Object.keys(loss['points'] ?? {}).length, 40);
  assert.deepEqual(
    fieldAt(
      JSON.parse((await call('read_training', { run: 'good', from_step: 10, to_step: 11 })).said ?? ''),
      'metrics.loss.points',
    ),
    [
      [10, 10],
      [11, 11],
    ],
  );
  assert.match((await call('read_training', { run: 'nobody' })).said ?? '', /no training "nobody"/);
});
void test('a no starts nothing, and a yes counts only for the training that was asked about', async () => {
  assert.ok((await call('sft', order('no'))).question);
  assert.deepEqual(await call('sft', order('no'), 'decline'), {
    said: 'The person said no. Nothing was started.',
    failed: false,
  });
  assert.match(
    (await call('sft', { ...order('no'), max_steps: 9 }, 'accept')).said ?? '',
    /A training "no" exists already/,
  );
  assert.ok((await call('sft', order('unasked'), 'accept')).question, 'a yes to a question that was never asked');
  assert.deepEqual(
    [training.getRun('no').status, training.getRun('unasked').status, started('no'), started('unasked')],
    ['prepared', 'prepared', false, false],
  );
  assert.match(
    (await call('sft', { ...order('away'), where: 'tinker', base_model: 'Qwen/Qwen3-4B' })).said ?? '',
    /Tinker is not connected/,
  );
  assert.match(
    (await call('sft', { ...order('away'), base_model: 'Qwen/Qwen3-4B' })).said ?? '',
    /This Mac cannot train "Qwen\/Qwen3-4B"\. It trains .*gemma-4-e4b/,
  );
  assert.throws(() => training.getRun('away'), /no training/);
});
void test('what rl and opd ask for arrives as the settings of the run', async () => {
  const rest = { max_steps: 2, learning_rate: 5e-5, seq_len: 512, batch_size: 4, samples: 2, max_tokens: 16 };
  await call('rl', sampled('practice'));
  assert.deepEqual(training.getRun('practice').settings, { ...rest, temperature: 1, technique: 'rl' });
  await call('opd', { ...sampled('taught'), temperature: 0.7, teacher_model: 'Qwen/Qwen4-35B-A3B' });
  assert.deepEqual(training.getRun('taught').settings, {
    ...rest,
    temperature: 0.7,
    technique: 'opd',
    teacher_model: 'Qwen/Qwen4-35B-A3B',
  });
  assert.match(
    (await call('opd', { ...sampled('here'), where: 'mac', teacher_model: MODELS[0].id })).said ?? '',
    /where/,
  );
  assert.match((await call('rl', order('rows'))).said ?? '', /prompts_per_step/);
});
void test('rl on this Mac sends nothing away, keeps the instructions for later, and runs in the loop of hosted.py', async () => {
  const mine = {
      ...sampled('mine'),
      where: 'mac',
      base_model: 'mlx-community/gemma-4-e4b-it-4bit',
      system_prompt: 'Say the number.',
    },
    file = (name: string) => readFileSync(join(DATA, 'runs/mine', name), 'utf8');
  const asks = (await call('rl', mine)).question ?? '';
  assert.match(
    asks,
    /^Train "mine" on this Mac\? It practises on 1 examples from rows, trains mlx-community\/gemma-4-e4b-it-4bit for 2 steps\. In each step it answers 4 prompts 2 times with at most 16 tokens, and learns from the answers that equal the one in the row.* costs nothing, and no record leaves this computer\. .*5\.2 GB\.$/,
  );
  assert.equal((await call('rl', mine)).question, asks, 'the same call asks again');
  const used = read(anObject, JSON.parse(file('settings.json')), 'settings.json');
  assert.deepEqual(
    [used['where'], typeof used['revision'], used['technique'], used['samples'], used['most'], used['system']],
    ['mac', 'string', 'rl', 2, 0, [{ role: 'system', content: 'Say the number.' }]],
  );
  assert.match(
    (await call('rl', { ...mine, name: 'decides-rl', base_model: 'jaredpalmer/kev-0.8b' })).said ?? '',
    /A decision model picks an answer and writes none/,
  );
  while (training.trainsHere()) {
    await new Promise((later) => {
      setTimeout(later, 200);
    });
  }
  assert.match((await call('rl', mine, 'accept')).said ?? '', /^Started "mine" on this Mac\./);
  while (!existsSync(join(DATA, 'runs/mine/asked.txt')) || !file('asked.txt')) {
    await new Promise((later) => {
      setTimeout(later, 100);
    });
  }
  assert.match(file('asked.txt'), /server\/hosted\.py train /);
});
const good = (name: string, more: JsonObject = {}): JsonObject => ({
  ...order(name),
  base_model: MODELS[0].id,
  samples: 4,
  max_tokens: 100,
  ...more,
});
void test('rejection_sampling is asked for with graders or an answer column, and the question says who grades and what that sends', async () => {
  const { answer_column: _, ...without } = good('free-text'),
    by = { graders: ['short', 'kind'], threshold: 0.7 };
  assert.match(
    (await call('rejection_sampling', good('exact'))).question ?? '',
    /learns from 1 prompts from rows\. Before that it answers every prompt 4 times with at most 100 tokens, and it learns only from the answers that equal the one in the row\. .*It costs nothing and no record leaves this computer/,
  );
  assert.match((await call('rejection_sampling', without)).said ?? '', /Name the answer_column, or graders/);
  assert.match((await call('rejection_sampling', { ...without, ...by })).said ?? '', /no grader "short"/);
  graders.saveGrader('short', {
    name: 'short',
    description: 'Short',
    script: 'function grade(prompt, generated, row) { return 1; }',
  });
  graders.saveGrader('kind', {
    name: 'kind',
    description: 'Kind',
    model: LEAD.model,
    prompt: 'Is this kind? {generated}',
    questions: { kind: { type: 'noul', instructions: 'Is it kind?' } },
  });
  assert.match((await call('rejection_sampling', { ...without, graders: ['kind'] })).said ?? '', /a threshold above 0/);
  const asked = (await call('rejection_sampling', { ...without, ...by })).question ?? '';
  assert.match(
    asked,
    /get at least 0\.7 of 1 from short, kind\. The training itself costs nothing and runs on this computer\..*graded by short \(code\), kind \(.+\)\. That costs at most about \$\d\.\d\d at list prices on top, and sends the prompts and the answers to anthropic\./,
  );
  assert.doesNotMatch(asked, /no record leaves/);
  assert.match(
    (await call('rejection_sampling', good('decides', { base_model: 'jaredpalmer/kev-0.8b' }))).said ?? '',
    /decision model picks an answer and writes none/,
  );
  assert.match(
    (
      await call('rejection_sampling', {
        ...good('there', by),
        where: 'fireworks',
        base_model: 'thinkingmachines/Inkling-2-Small',
      })
    ).question ?? '',
    /It sends 1 prompts from rows and its test rows, .* get at least 0\.7 of 1 from short, kind\. It costs nothing.* graded by short/,
  );
});
void test('rl takes graders in place of the answer column, and then no longer says that nothing leaves this computer', async () => {
  const without: JsonObject = { ...sampled('points'), where: 'mac', base_model: MODELS[0].id };
  delete without['answer_column'];
  assert.match((await call('rl', without)).said ?? '', /Name the answer_column, or graders/);
  assert.match((await call('rl', { ...without, graders: [] })).said ?? '', /at least one grader/);
  const asked = (await call('rl', { ...without, graders: ['short', 'kind'] })).question ?? '';
  assert.match(
    asked,
    /learns from the points that short, kind give them\. .*costs nothing by itself\. .*graded by short \(code\), kind \(.+\)\. That costs at most about \$\d\.\d\d at list prices on top, and sends the prompts and the answers to anthropic\. PTA has to stay open until the training is over\./,
  );
  assert.doesNotMatch(asked, /no record leaves/);
  assert.deepEqual(training.getRun('points').settings.graders, ['short', 'kind']);
  // A script runs on this computer.
  assert.match(
    (await call('rl', { ...without, name: 'stays', graders: ['short'] })).question ?? '',
    /costs nothing, and no record leaves this computer\..*graded by short \(code\)\. That costs nothing more and sends nothing away\./,
  );
});
const home = (name: string, file: string) => join(DATA, 'runs', name, file);
const grades = (name: string) =>
  readFileSync(home(name, 'grades.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((line) => read(anObject, JSON.parse(line), 'A grade'));
const shortIs = (body: string) =>
  graders.saveGrader('short', {
    name: 'short',
    description: 'Changed since',
    script: `function grade(prompt, generated, row) { ${body} }`,
  });
const waits = (name: string, said: Array<string>, technique: 'rejection_sampling' | 'rl' = 'rejection_sampling') => {
  training.prepare({
    name,
    where: 'fireworks',
    dataset: 'rows',
    base_model: 'a/b',
    prompt_column: 'q',
    settings: {
      max_steps: 1,
      learning_rate: 1,
      batch_size: 1,
      seq_len: 99,
      technique,
      samples: 1,
      max_tokens: 9,
      graders: ['short'],
      threshold: 0.5,
    },
  });
  grading.keepGraders(name, grading.gradersFor(training.getRun(name).settings, 'fireworks'));
  writeFileSync(home(name, 'answers.json'), JSON.stringify(said.map((text) => ({ row: 0, said: text }))));
  // A process that lives and has the folder in its command, as the training would.
  const lives = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 20000)', home(name, '')], { stdio: 'ignore' });
  writeFileSync(
    home(name, 'run.json'),
    JSON.stringify({ ...training.getRun(name), status: 'running', provider_run: String(lives.pid) }),
  );
  return lives;
};
void test('a waiting training gets a grade for each answer, by the graders the person was told of, also after a restart or a grader that fails', async () => {
  shortIs("return prompt === 'one' && row.a === '1' ? generated.length / 4 : 0;");
  const one = waits('graded', ['a', 'bb', 'ccc']);
  shortIs("if (generated === 'a') throw new Error('no');");
  const two = waits('broken', ['a']);
  try {
    writeFileSync(home('graded', 'grades.jsonl'), '{"score":1}\n');
    shortIs('return 0;');
    await grading.gradeWaiting();
    assert.deepEqual(
      grades('graded'),
      [{ score: 1 }, { score: 0.5 }, { score: 0.75 }],
      'the first one was graded before',
    );
    assert.match(String(grades('broken')[0]['error']), /The grader short: It failed on row r1/);
  } finally {
    one.kill();
    two.kill();
  }
});
void test('in rl each step brings new answers, and they are graded until the training ends', async () => {
  shortIs('return generated.length / 4;');
  const lives = waits('steps', ['a'], 'rl'),
    until = async (count: number) => {
      while (!existsSync(home('steps', 'grades.jsonl')) || grades('steps').length < count) {
        await new Promise((later) => {
          setTimeout(later, 50);
        });
      }
    };
  const over = grading.gradeWaiting();
  try {
    await until(1);
    writeFileSync(home('steps', 'answers.json'), JSON.stringify(['a', 'bb'].map((said) => ({ row: 0, said }))));
    await until(2);
    assert.deepEqual(grades('steps'), [{ score: 0.25 }, { score: 0.5 }]);
  } finally {
    lives.kill();
  }
  await over;
  assert.equal(grades('steps').length, 2);
});
void test('agent_rl practises on Harbor tasks that passed their check, and the tasks of the benchmark are its test', async () => {
  const task = (set: string, name: string, checked = true) => {
    mkdirSync(join(DATA, 'datasets', set, 'tasks', name), { recursive: true });
    writeFileSync(join(DATA, 'datasets', set, 'tasks', name, 'instruction.md'), `Do ${name}`);
    if (checked) {
      sets.saveCheck(set, name, { passed: true, report: '', at: '2026-12-29T00:00:00.000Z' });
    }
  };
  sets.createDataset('jobs', 'harbor', 'Jobs');
  sets.createDataset('exam', 'harbor', 'Exam');
  task('jobs', 'one');
  task('jobs', 'two');
  task('exam', 'three');
  const home = join(DATA, 'runs/agent'),
    tasks = (name: string) =>
      read(anObject, JSON.parse(readFileSync(join(DATA, 'runs', name, 'tasks.json'), 'utf8')), 'tasks.json');
  assert.match(
    (await call('agent_rl', practice('agent', 'exam'))).question ?? '',
    /^Start training "agent" at Fireworks\? It runs 2 tasks from jobs and 1 test task in Docker on this computer, sends their instructions and what their commands print to Fireworks, /,
  );
  assert.deepEqual(
    [training.getRun('agent').examples, training.getRun('agent').settings],
    [
      2,
      {
        max_steps: 2,
        learning_rate: 1e-5,
        seq_len: 4096,
        batch_size: 2,
        samples: 4,
        max_turns: 6,
        max_tokens: 256,
        temperature: 1,
        technique: 'agent_rl',
      },
    ],
  );
  assert.deepEqual(tasks('agent'), {
    train: ['one', 'two'].map((name) => ({ name, folder: join(home, 'tasks/train', name) })),
    test: [{ name: 'three', folder: join(home, 'tasks/test/three') }],
  });
  assert.deepEqual(
    [
      readFileSync(join(home, 'tasks/test/three/instruction.md'), 'utf8'),
      existsSync(join(home, 'dataset')),
      existsSync(join(home, 'test.jsonl')),
      started('agent'),
    ],
    ['Do three', false, false, false],
  );
  assert.match(
    (await call('agent_rl', practice('alone'))).question ?? '',
    /It runs 2 tasks from jobs in Docker on this computer, sends/,
  );
  assert.deepEqual(fieldAt(tasks('alone'), 'test'), []);
  assert.match(
    (await call('agent_rl', { ...practice('table'), dataset: 'rows' })).said ?? '',
    /"rows" is a table dataset, not a harbor dataset/,
  );
  assert.match(
    (await call('sft', { ...order('tasks-as-rows'), dataset: 'jobs' })).said ?? '',
    /"jobs" is a harbor dataset, not a table dataset/,
  );
  assert.match(
    (await call('agent_rl', practice('same', 'jobs'))).said ?? '',
    /2 tasks of jobs are also in the benchmark jobs: one, two\. Remove them first/,
  );
  task('exam', 'raw', false);
  assert.match(
    (await call('agent_rl', practice('unchecked', 'exam'))).said ?? '',
    /These tasks of exam have not passed their check: raw/,
  );
  assert.throws(() => training.getRun('unchecked'), /no training/);
  assert.match(
    (await call('agent_rl', practice('agent', 'exam'), 'accept')).said ?? '',
    /^Started "agent" at Fireworks\./,
  );
  assert.deepEqual([training.getRun('agent').status, started('agent')], ['running', true]);

  // The same on this Mac, where nothing is sent away. mac.py asks the trained model later, so the settings name its files.
  const here = { ...practice('here'), where: 'mac', base_model: 'mlx-community/gemma-4-e4b-it-4bit' },
    file = (name: string) => readFileSync(join(DATA, 'runs/here', name), 'utf8');
  assert.match(
    (await call('agent_rl', here)).question ?? '',
    /^Train "here" on this Mac\? It runs 2 tasks from jobs in Docker on this computer, trains mlx-community\/gemma-4-e4b-it-4bit for 2 steps\. In each step it works on 2 tasks 4 times each, with at most 6 answers of 256 tokens for a try, .* It costs nothing, and no record leaves this computer\. This computer has to stay awake until it is done\. First it downloads the open model, 5\.2 GB\.$/,
  );
  const used = read(anObject, JSON.parse(file('settings.json')), 'settings.json');
  assert.deepEqual(
    [
      used['where'],
      used['model'],
      typeof used['revision'],
      used['system'],
      used['price'],
      used['most'],
      used['technique'],
      used['samples'],
      used['max_turns'],
    ],
    [
      'mac',
      'mlx-community/gemma-4-e4b-it-4bit',
      'string',
      [],
      { train: 0, prefill: 0, sample: 0 },
      0,
      'agent_rl',
      4,
      6,
    ],
  );
  assert.match(
    (await call('agent_rl', { ...here, name: 'decides', base_model: 'jaredpalmer/kev-0.8b' })).said ?? '',
    /A decision model picks an answer and writes none, so it learns only from rows with their answers \(sft\)/,
  );
  // One model at a time trains here, so an earlier test must have ended.
  while (training.trainsHere()) {
    await new Promise((later) => {
      setTimeout(later, 200);
    });
  }
  assert.match((await call('agent_rl', here, 'accept')).said ?? '', /^Started "here" on this Mac\./);
  while (!existsSync(join(DATA, 'runs/here/asked.txt')) || !file('asked.txt')) {
    await new Promise((later) => {
      setTimeout(later, 100);
    });
  }
  assert.match(file('asked.txt'), /server\/hosted\.py train /);
});
void test('a client of the protocol before 2026-07-28 sees the tools, and its call prepares nothing', async () => {
  const old = new Client({ name: 'old', version: '1.0.0' });
  await old.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${at.port}/api/training`)));
  assert.equal((await old.listTools()).tools.length, 6);
  const result = await old.callTool({ name: 'sft', arguments: order('old') });
  assert.match(JSON.stringify(result.content), /needs an MCP client that speaks the protocol 2026-07-28/);
  assert.throws(() => training.getRun('old'), /no training/);
  await old.close();
});
