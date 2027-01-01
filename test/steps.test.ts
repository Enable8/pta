import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item } from '../server/shapes.ts';
import { STEPS, finishedOf, jobsNow } from '../web/src/steps.ts';
import type { Finished } from '../web/src/steps.ts';

/** The step after the last finished one. */
const currentOf = (done: Finished) => STEPS[STEPS.findLastIndex(([id]) => done[id]) + 1]?.[0] ?? 'try';

let n = 0;
const finish = (
  step: string,
  result: string,
  failed = false,
  name?: string,
  model?: string,
  reopen?: string,
): Array<Item> => {
  const call = `c${++n}`;
  return [
    {
      id: n,
      type: 'assistant',
      error: null,
      blocks: [
        {
          type: 'call',
          id: call,
          name: 'finish_step',
          args: {
            step,
            result,
            ...(name ? { name } : null),
            ...(model ? { model } : null),
            ...(reopen ? { reopen } : null),
          },
        },
      ],
    },
    { id: n, type: 'result', call, text: '', failed, details: null },
  ];
};
void test('steps follow from the conversation', () => {
  assert.equal(currentOf(finishedOf([])), 'goal');
  const goal = finish('goal', 'Sort messages', false, undefined, 'decision'),
    bench = finish('benchmark', '100 rows', false, 'messages-benchmark'),
    data = finish('dataset', '500 rows', false, 'messages');
  assert.equal(
    currentOf(finishedOf([...goal, ...finish('dataset', 'none', true)])),
    'benchmark',
    'a refused step does not count',
  );
  assert.equal(finishedOf(goal).goal?.result, 'A decision model. Sort messages');
  assert.equal(currentOf(finishedOf([...goal, ...bench])), 'dataset');
  assert.deepEqual(finishedOf([...goal, ...data]).dataset, { result: '500 rows', name: 'messages' });
  assert.equal(currentOf(finishedOf([...goal, ...bench, ...data])), 'training');
  assert.equal(currentOf(finishedOf([...goal, ...data])), 'training', 'a project from before the benchmark goes on');
  assert.equal(
    currentOf(
      finishedOf([
        ...goal,
        ...bench,
        ...data,
        ...finish('benchmark', '150 rows', false, 'messages-benchmark', undefined, 'dataset'),
      ]),
    ),
    'dataset',
  );
  const start: Array<Item> = [
    {
      id: 90,
      type: 'assistant',
      error: null,
      blocks: [{ type: 'call', id: 's', name: 'mcp__training__sft', args: { name: 'one' } }],
    },
    { id: 91, type: 'result', call: 's', text: '', failed: false, details: null },
  ];
  assert.equal(finishedOf([...goal, ...data, ...start]).run, 'one');
  const look: Array<Item> = [
    {
      id: 94,
      type: 'assistant',
      error: null,
      blocks: [{ type: 'call', id: 'r', name: 'mcp__training__read_training', args: { run: 'one' } }],
    },
    { id: 95, type: 'result', call: 'r', text: '', failed: false, details: null },
  ];
  assert.equal(finishedOf([...goal, ...data, ...start, ...look]).run, 'one', 'reading a training starts none');
  const handed: Array<Item> = [
    {
      id: 92,
      type: 'assistant',
      error: null,
      blocks: [{ type: 'call', id: 'd', name: 'delegate', args: { agent: 'trainer' } }],
    },
    { id: 93, type: 'result', call: 'd', text: '', failed: false, details: null },
  ];
  assert.equal(
    finishedOf([...goal, ...data, ...handed], (call) => (call === 'd' ? start : [])).run,
    'one',
    'the trainer started it in its own conversation',
  );
  assert.equal(
    finishedOf([...goal, ...data, ...start, ...finish('dataset', '600 rows', false, 'messages', undefined, 'training')])
      .run,
    undefined,
    'the lead asks for a new training',
  );
  assert.equal(
    finishedOf([...goal, ...bench, ...start, ...data]).run,
    'one',
    'a dataset recorded after the training began keeps it',
  );
  const more = finishedOf([
    ...goal,
    ...bench,
    ...data,
    ...start,
    ...finish('benchmark', '150 rows', false, 'messages-benchmark'),
  ]);
  assert.deepEqual(
    [more.benchmark?.result, more.dataset?.result, more.run],
    ['150 rows', '500 rows', 'one'],
    'a larger benchmark keeps the rest',
  );
  assert.equal(
    currentOf(
      finishedOf([...goal, ...data, ...finish('goal', 'Sort emails', false, undefined, 'decision', 'benchmark')]),
    ),
    'benchmark',
    'a new goal can open the later steps again',
  );
});
void test('whoever started a training watches it until it ends', () => {
  const items: Array<Item> = [
    {
      id: 1,
      type: 'assistant',
      error: null,
      blocks: [{ type: 'call', id: 's', name: 'mcp__training__sft', args: { name: 'one' } }],
    },
    { id: 2, type: 'result', call: 's', text: '', failed: false, details: null },
  ];
  const job = { call: 'd', agent: 'trainer', title: '', task: '', conversation: 7, state: 'done' as const },
    run = {
      id: 'one',
      status: 'running' as const,
      settings: { max_steps: 63, learning_rate: 1, batch_size: 1, seq_len: 1 },
      progress: { step: 5, phase: 'training' as const },
    };
  const now = (it: typeof run | { status: 'trained' | 'failed' }, busy = false) => {
    const [{ state, at }] = jobsNow([job], { ...run, ...it }, () => ({ items, live: { busy } }));
    return [state, at];
  };
  assert.deepEqual(now(run), ['watching', 'Step 5 of 63']);
  assert.deepEqual(now(run, true), ['working', undefined], 'woken for a note');
  assert.deepEqual(now({ status: 'trained' }, true), ['working', undefined], 'writing the report');
  assert.deepEqual(
    [now({ status: 'trained' }), now({ status: 'failed' })],
    [
      ['done', undefined],
      ['done', undefined],
    ],
  );
  assert.equal(
    jobsNow([job], { ...run, id: 'other' }, () => ({ items, live: { busy: false } }))[0].state,
    'done',
    'the training of somebody else',
  );
});
