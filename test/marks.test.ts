import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startOf, tellOf } from '../web/src/marks.ts';

void test('the marks on a sample become a message that names rows by id', () => {
  const seen = ['r1', 'r2', 'r3', 'r10'];
  assert.equal(tellOf('mails', 10, { seen, wrong: {} }), 'In `mails` I looked at 4 of 10 rows. I found nothing wrong.');
  assert.equal(tellOf('mails', 10, { seen, wrong: { r10: '', r3: ' too formal, I never write "Dear" ' } }), 'In `mails` I looked at 4 of 10 rows. Not right: r3 (too formal, I never write "Dear"), r10. The other 2 fit.');
  assert.equal(tellOf('mails', 2, { seen: ['r1', 'r2'], wrong: { r2: '' } }), 'In `mails` I looked at 2 of 2 rows. Not right: r2. The other one fits.');
  assert.equal(tellOf('mails', 1, { seen: ['r1'], wrong: { r1: 'not mine' } }), 'In `mails` I looked at 1 of 1 row. Not right: r1 (not mine).');
  assert.ok(tellOf('mails', 10, { seen, wrong: {} }).startsWith(startOf('mails')));
});
