import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import type { Update } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
process.env.DATA_DIR = DATA;
const { LEAD, team } = await import('../server/team.ts'), chats = await import('../server/chats.ts'), { models } = await import('../server/models.ts');
const faux = fauxProvider(), builder = team.find((r) => r.id === 'builder')!;
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1'; builder.model = 'faux/faux-1';
after(async () => { finish(); await chats.closeAll(); rmSync(DATA, { recursive: true, force: true }); });
async function until(look: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) { if (look()) { return; } await new Promise((r) => { setTimeout(r, 25); }); }
  throw new Error('It never happened.');
}

/** The builder works until `finish`. The lead says back what it was told last. */
let finish = () => {}, asked = 0;
const says = (text: string) => fauxAssistantMessage([fauxText(text)]);
async function start() {
  const done = new Promise<void>((r) => { finish = r; });
  faux.setResponses(Array.from({ length: 12 }, () => async (context: { messages: ReadonlyArray<{ role: string; content: unknown }> }, options?: { signal?: AbortSignal }) => {
    const all = JSON.stringify(context.messages), last = JSON.stringify(context.messages.at(-1)?.content);
    if (JSON.stringify(context.messages.find((m) => m.role === 'user')?.content).includes('Collect rows')) { asked += 1; await Promise.race([done, new Promise((r) => { options?.signal?.addEventListener('abort', r); })]); return says('Ten rows.'); }
    if (last.includes('Go')) { return fauxAssistantMessage([fauxToolCall('delegate', { agent: 'builder', title: 'Rows', task: 'Collect rows' }, { id: 'one' })], { stopReason: 'toolUse' }); }
    return says(last.includes('How is it') ? `It is under way.${all.includes('stopped this work') ? ' It was stopped.' : ''}` : last.includes('Ten rows.') ? 'The builder made ten rows.' : 'The builder has started.');
  }));
  asked = 0;
  const chat = chats.createChat('Go'), seen: Array<Update> = [], follow = async () => chats.follow(chat.id, null, async (u) => { seen.push(u); });
  const stop = await follow();
  await chats.send(chat.id, 'Go');
  const live = () => seen.at(-1)!.live, text = () => JSON.stringify(seen.flatMap((u) => u.items)), state = async () => (await chats.chatStates()).find((c) => c.id === chat.id);
  await until(() => !live().busy && text().includes('has started.') && asked === 1);
  return { chat, seen, live, text, state, stop, follow };
}

void test('the lead talks while a teammate works, and the report comes by itself, once', async () => {
  const { chat, seen, live, text, state, stop } = await start();
  assert.deepEqual([live().jobs, (await state())?.state, (await state())?.agents, await chats.rests(chat.id)], [{ one: 'working' }, 'working', 1, false]);
  await chats.send(chat.id, 'How is it?');
  await until(() => !live().busy && text().includes('It is under way.'));
  assert.deepEqual(live().jobs, { one: 'working' }, 'a question does not disturb the work');
  finish();
  await until(() => !live().busy && text().includes('The builder made ten rows.'));
  assert.deepEqual(seen.flatMap((u) => u.items).filter((i) => i.type === 'report').map(({ agent, text: said, call }) => ({ agent, said, call })), [{ agent: 'builder', said: 'Ten rows.', call: 'one' }]);
  assert.deepEqual([live().jobs, (await state())?.state], [{ one: 'done' }, 'rests']);
  await stop();
});
void test('stop ends the work of the team, and the lead knows of it without being woken', async () => {
  const { chat, live, text, state, stop } = await start();
  await chats.stop(chat.id);
  await until(() => live().jobs['one'] === 'failed');
  assert.deepEqual([live().busy, (await state())?.state], [false, 'rests']);
  finish();
  await chats.send(chat.id, 'How is it?');
  await until(() => !live().busy && text().includes('It was stopped.'));
  assert.doesNotMatch(text(), /Ten rows/);
  await stop();
});
void test('work goes on after a restart, and is told once', async () => {
  const { chat, seen, live, text, stop, follow } = await start();
  await stop();
  await chats.closeAll();
  finish(); seen.length = 0;
  const again = await follow();
  await until(() => !live().busy && text().includes('The builder made ten rows.'));
  assert.equal(seen.flatMap((u) => u.items).filter((i) => i.type === 'report').length, 1);
  assert.deepEqual(live().jobs, { one: 'done' });
  assert.equal((await chats.chatStates()).find((c) => c.id === chat.id)?.agents, 0);
  await again();
});
