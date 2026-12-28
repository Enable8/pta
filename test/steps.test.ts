import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item } from '../server/shapes.ts';
import { currentOf, finishedOf } from '../web/src/steps.ts';

let n = 0;
const finish = (step: string, result: string, failed = false, name?: string, model?: string): Array<Item> => {
  const call = `c${++n}`;
  return [{ id: n, type: 'assistant', error: null, blocks: [{ type: 'call', id: call, name: 'finish_step', args: { step, result, ...(name ? { name } : null), ...(model ? { model } : null) } }] }, { id: n, type: 'result', call, text: '', failed, details: null }];
};
void test('steps follow from the conversation', () => {
  assert.equal(currentOf(finishedOf([])), 'goal');
  const goal = finish('goal', 'Sort messages', false, undefined, 'decision'), bench = finish('benchmark', '100 rows', false, 'messages-benchmark'), data = finish('dataset', '500 rows', false, 'messages');
  assert.equal(currentOf(finishedOf([...goal, ...finish('dataset', 'none', true)])), 'benchmark', 'a refused step does not count');
  assert.equal(finishedOf(goal).goal?.result, 'A decision model. Sort messages');
  assert.equal(currentOf(finishedOf([...goal, ...bench])), 'dataset');
  assert.deepEqual(finishedOf([...goal, ...data]).dataset, { result: '500 rows', name: 'messages' });
  assert.equal(currentOf(finishedOf([...goal, ...bench, ...data])), 'training');
  assert.equal(currentOf(finishedOf([...goal, ...data])), 'training', 'a project from before the benchmark goes on');
  assert.equal(currentOf(finishedOf([...goal, ...bench, ...data, ...finish('benchmark', '150 rows', false, 'messages-benchmark')])), 'dataset');
  const start: Array<Item> = [{ id: 90, type: 'assistant', error: null, blocks: [{ type: 'call', id: 's', name: 'start_training', args: { training: 'one' } }] }, { id: 91, type: 'result', call: 's', text: '', failed: false, details: null }];
  assert.equal(finishedOf([...goal, ...data, ...start]).run, 'one');
  assert.equal(finishedOf([...goal, ...data, ...start, ...finish('dataset', '600 rows', false, 'messages')]).run, undefined, 'new data needs a new training');
  assert.equal(currentOf(finishedOf([...goal, ...data, ...finish('goal', 'Sort emails')])), 'benchmark', 'a new goal opens the later steps again');
});
