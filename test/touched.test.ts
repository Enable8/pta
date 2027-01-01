import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Item, JsonValue } from '../server/shapes.ts';
import { kindOf, touchedBy, touchedIn } from '../web/src/touched.ts';

const call = (name: string, args: Record<string, JsonValue> = {}, id = 'c') => ({
  type: 'call' as const,
  id,
  name,
  args,
});
void test('the map knows what a call works with', () => {
  assert.deepEqual(touchedBy(call('mcp__github__search_code', { q: 'x' })), [{ name: 'GitHub', dataset: false }]);
  assert.deepEqual(
    touchedBy(
      call('codemode', {
        code: 'await tools.mcp__gmail__list_messages({}); await tools.mcp__gmail__get({}); await tools.mcp__acme__x({})',
      }),
    ),
    [
      { name: 'Gmail', dataset: false },
      { name: 'acme', dataset: false },
    ],
  );
  assert.deepEqual(touchedBy(call('create_dataset', { name: 'mails', kind: 'table' })), [
    { name: 'mails', dataset: true },
  ]);
  assert.deepEqual(touchedBy(call('import_dataset', { hub: 'harbor', id: 'a/b' })), [
    { name: 'Harbor Hub', dataset: false },
  ]);
  assert.deepEqual(touchedBy(call('mcp__training__sft', { name: 'one', dataset: 'mails' })), [
    { name: 'mails', dataset: true },
  ]);
  assert.deepEqual(touchedBy(call('shell', { command: 'ls' })), []);
  assert.deepEqual(
    ['commit_dataset', 'shell', 'web_search'].map((n) => kindOf(call(n))),
    ['write', 'test', 'read'],
  );
  assert.deepEqual(
    [kindOf(call('codemode', { code: 'tools.mcp__gmail__x()' })), kindOf(call('codemode', { code: 'store(1)' }))],
    ['read', 'test'],
  );
});
void test('a call that failed reached nothing', () => {
  const items: Array<Item> = [
    {
      id: 1,
      type: 'assistant',
      error: null,
      blocks: [
        call('mount_dataset', { dataset: 'mails' }, 'a'),
        call('mount_dataset', { dataset: 'gone' }, 'b'),
        call('commit_dataset', { dataset: 'mails' }, 'd'),
      ],
    },
    { id: 2, type: 'result', call: 'b', text: '', failed: true, details: null },
  ];
  assert.deepEqual(touchedIn(items), [{ name: 'mails', dataset: true }]);
});
