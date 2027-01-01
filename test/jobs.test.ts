import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import type { Update } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
const { LEAD, team } = await import('../server/team.ts'),
  chats = await import('../server/chats.ts'),
  { models } = await import('../server/models.ts');
const faux = fauxProvider(),
  builder = team.find((r) => r.id === 'builder')!,
  planner = team.find((r) => r.id === 'planner')!;
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
builder.model = 'faux/faux-1';
planner.model = 'faux/faux-1';
after(async () => {
  finish();
  await chats.closeAll();
  rmSync(DATA, { recursive: true, force: true });
});
async function until(look: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (look()) {
      return;
    }
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  throw new Error('It never happened.');
}

/** The builder works until `finish`. The lead says back what it was told last. */
let finish = () => {},
  asked = 0;
const says = (text: string) => fauxAssistantMessage([fauxText(text)]);
async function start() {
  const done = new Promise<void>((r) => {
    finish = r;
  });
  faux.setResponses(
    Array.from(
      { length: 12 },
      () =>
        async (
          context: { messages: ReadonlyArray<{ role: string; content: unknown }> },
          options?: { signal?: AbortSignal },
        ) => {
          const all = JSON.stringify(context.messages),
            last = JSON.stringify(context.messages.at(-1)?.content);
          if (JSON.stringify(context.messages.find((m) => m.role === 'user')?.content).includes('Collect rows')) {
            asked += 1;
            await Promise.race([
              done,
              new Promise((r) => {
                options?.signal?.addEventListener('abort', r);
              }),
            ]);
            return says('Ten rows.');
          }
          if (last.includes('Go')) {
            return fauxAssistantMessage(
              [fauxToolCall('delegate', { agent: 'builder', title: 'Rows', task: 'Collect rows' }, { id: 'one' })],
              { stopReason: 'toolUse' },
            );
          }
          return says(
            last.includes('How is it')
              ? `It is under way.${all.includes('stopped this work') ? ' It was stopped.' : ''}`
              : last.includes('Ten rows.')
                ? 'The builder made ten rows.'
                : 'The builder has started.',
          );
        },
    ),
  );
  asked = 0;
  const chat = chats.createChat('Go'),
    seen: Array<Update> = [],
    follow = async () =>
      chats.follow(chat.id, null, async (u) => {
        seen.push(u);
      });
  const stop = await follow();
  await chats.send(chat.id, 'Go');
  const live = () => seen.at(-1)!.live,
    text = () => JSON.stringify(seen.flatMap((u) => u.items)),
    state = async () => (await chats.chatStates()).find((c) => c.id === chat.id);
  await until(() => !live().busy && text().includes('has started.') && asked === 1);
  return { chat, seen, live, text, state, stop, follow };
}

void test('the lead talks while a teammate works, and the report comes by itself, once', async () => {
  const { chat, seen, live, text, state, stop } = await start();
  assert.deepEqual(
    [live().jobs, (await state())?.state, (await state())?.agents, await chats.rests(chat.id)],
    [{ one: 'working' }, 'working', 1, false],
  );
  await chats.send(chat.id, 'How is it?');
  await until(() => !live().busy && text().includes('It is under way.'));
  assert.deepEqual(live().jobs, { one: 'working' }, 'a question does not disturb the work');
  finish();
  await until(() => !live().busy && text().includes('The builder made ten rows.'));
  assert.deepEqual(
    seen
      .flatMap((u) => u.items)
      .filter((i) => i.type === 'report')
      .map(({ agent, text: said, call }) => ({ agent, said, call })),
    [{ agent: 'builder', said: 'Ten rows.', call: 'one' }],
  );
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
  finish();
  seen.length = 0;
  const again = await follow();
  await until(() => !live().busy && text().includes('The builder made ten rows.'));
  assert.equal(seen.flatMap((u) => u.items).filter((i) => i.type === 'report').length, 1);
  assert.deepEqual(live().jobs, { one: 'done' });
  assert.equal((await chats.chatStates()).find((c) => c.id === chat.id)?.agents, 0);
  await again();
});
const calls = (...some: Array<[agent: string, task: string]>) =>
  fauxAssistantMessage(
    some.map(([agent, task]) => fauxToolCall('delegate', { agent, title: task, task }, { id: task })),
    { stopReason: 'toolUse' },
  );
/** The lead hands to the planner, who hands to two builders at once. A builder that tries to hand on is refused. */
async function planned() {
  const done = new Promise<void>((r) => {
      finish = r;
    }),
    given: Array<string> = [];
  faux.setResponses(
    Array.from(
      { length: 20 },
      () =>
        async (
          context: { messages: ReadonlyArray<{ role: string; content: unknown }> },
          options?: { signal?: AbortSignal },
        ) => {
          const first = JSON.stringify(context.messages.find((m) => m.role === 'user')?.content),
            results = context.messages.filter((m) => m.role === 'toolResult').map((m) => JSON.stringify(m.content)),
            last = JSON.stringify(context.messages.at(-1)?.content);
          if (first.includes('Piece')) {
            if (!results.length) {
              return calls(['reviewer', 'Hand on']);
            }
            given.push(results[0]);
            await Promise.race([
              done,
              new Promise((r) => {
                options?.signal?.addEventListener('abort', r);
              }),
            ]);
            return says(`Built ${/Piece \w/.exec(first)?.[0]}.`);
          }
          if (first.includes('Plan it')) {
            return results.length
              ? says(`Joined: ${results.join(' ')}`)
              : calls(['builder', 'Piece A'], ['builder', 'Piece B']);
          }
          return last.includes('Go')
            ? calls(['planner', 'Plan it'])
            : says(last.includes('Joined') ? 'All is built.' : 'The planner has started.');
        },
    ),
  );
  const chat = chats.createChat('Go'),
    seen: Array<Update & { conversation: number | null }> = [],
    stop = await chats.followAll(chat.id, async (u) => {
      seen.push(u);
    });
  await chats.send(chat.id, 'Go');
  await until(() => given.length === 2);
  const state = async () => {
    const it = (await chats.chatStates()).find((c) => c.id === chat.id);
    return [it?.state, it?.agents];
  };
  return { chat, seen, given, state, stop, talks: () => new Set(seen.map((u) => u.conversation)).size };
}
void test('the planner hands pieces to builders at the same time, and reports once', async () => {
  // An agent can be given the tool on its page. It still cannot pass on what a teammate gave it.
  builder.tools.push('delegate');
  const { seen, given, state, stop, talks } = await planned();
  assert.ok(
    given.every((text) => text.includes('do it yourself')),
    'a builder cannot hand it on',
  );
  assert.deepEqual(await state(), ['working', 3]);
  await until(() => talks() === 4);
  finish();
  await until(() => JSON.stringify(seen).includes('All is built.'));
  const reports = seen
    .filter((u) => u.conversation === null)
    .flatMap((u) => u.items)
    .flatMap((i) => (i.type === 'report' ? [i] : []));
  assert.deepEqual(
    reports.map((r) => r.agent),
    ['planner'],
  );
  assert.match(reports[0].text, /Built Piece A.*Built Piece B/);
  assert.deepEqual(await state(), ['rests', 0]);
  await stop();
});
void test('stop reaches the builders of the planner', async () => {
  const { chat, seen, state, stop } = await planned();
  await chats.stop(chat.id);
  await until(() => seen.findLast((u) => u.conversation === null)?.live.jobs['Plan it'] === 'failed');
  assert.deepEqual(await state(), ['rests', 0]);
  await until(() =>
    [...new Set(seen.map((u) => u.conversation))].every(
      (c) => seen.findLast((u) => u.conversation === c)?.live.busy === false,
    ),
  );
  finish();
  await stop();
});
