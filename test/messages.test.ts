import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import type { AssistantMessage } from '@earendil-works/pi-ai';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import type { JsonObject, Update } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
process.env.DATA_DIR = DATA;
const team = await import('../server/team.ts'),
  chats = await import('../server/chats.ts'),
  tools = await import('../server/tools.ts'),
  { models } = await import('../server/models.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
for (const role of team.roles) {
  role.model = 'faux/faux-1';
}
after(async () => {
  await chats.closeAll();
  rmSync(DATA, { recursive: true, force: true });
});
async function until(look: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (await look()) {
      return;
    }
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  throw new Error('It never happened.');
}
const says = (text: string) => fauxAssistantMessage([fauxText(text)]);
let calls = 0;
const call = (name: string, args: JsonObject) => {
    calls += 1;
    return fauxAssistantMessage([fauxToolCall(name, args, { id: `c${calls}` })], { stopReason: 'toolUse' });
  },
  hand = (agent: string, task: string) => call('delegate', { agent, title: task, task }),
  write = (to: string, message: string) => call('send_message', { to, message });
type Heard = { first: string; last: string; all: string };
/** What each agent says next. They are told apart by the task they were given: the lead by "Go". */
function play(parts: Record<string, (heard: Heard) => AssistantMessage | Promise<AssistantMessage>>) {
  faux.setResponses(
    Array.from({ length: 40 }, () => (context: { messages: ReadonlyArray<{ role: string; content: unknown }> }) => {
      const first = JSON.stringify(context.messages.find((m) => m.role === 'user')?.content),
        name = Object.keys(parts).find((k) => first.includes(k));
      return name === undefined
        ? says('I have no part.')
        : parts[name]({
            first,
            last: JSON.stringify(context.messages.at(-1)?.content),
            all: JSON.stringify(context.messages),
          });
    }),
  );
}
async function begin() {
  const chat = chats.createChat('Go');
  let seen: Array<Update & { conversation: number | null }> = [];
  const follow = () =>
    chats.followAll(chat.id, async (u) => {
      seen.push(u);
    });
  let stop = await follow();
  await chats.send(chat.id, 'Go');
  const text = (root = true) =>
    JSON.stringify(seen.filter((u) => (u.conversation === null) === root).flatMap((u) => u.items));
  return {
    chat,
    text,
    jobs: () => Object.values(seen.findLast((u) => u.conversation === null)?.live.jobs ?? {}),
    talks: () => new Set(seen.map((u) => u.conversation)).size,
    waits: () =>
      seen.some((u) => u.conversation !== null && u.live.calls.some((c) => JSON.stringify(c).includes('waitsFor'))),
    state: async () => (await chats.chatStates()).find((c) => c.id === chat.id)?.state,
    restart: async () => {
      await stop();
      await chats.closeAll();
      seen = [];
      stop = await follow();
    },
    end: () => stop(),
  };
}

void test('a teammate writes to the lead, waits also over a restart, and goes on with the answer', async () => {
  play({
    Go: ({ last }) =>
      last.includes('Which column')
        ? says('The trainer asks which column. Which one is it?')
        : last.includes('It is subject')
          ? write('trainer', 'Take subject.')
          : last.includes('has your answer')
            ? says('I told the trainer.')
            : last.includes('Trained on subject')
              ? says('All done.')
              : last.includes('has started')
                ? says('The trainer has started.')
                : hand('trainer', 'Train it'),
    'Train it': ({ last }) =>
      last.includes('Take subject') ? says('Trained on subject.') : write('lead', 'Which column holds the text?'),
  });
  const it = await begin();
  await until(() => it.text().includes('Which one is it?') && it.waits());
  assert.match(it.text(), /"type":"report","agent":"trainer","text":"Which column holds the text\?"/);
  assert.equal(await it.state(), 'working', 'the person is asked nothing by the one who waits');
  assert.deepEqual(it.jobs(), ['working']);
  await it.restart();
  await chats.send(it.chat.id, 'It is subject');
  await until(() => it.text().includes('All done.'));
  assert.match(it.text(false), /The answer of lead, not a message or a yes of the person:\\n\\nTake subject\./);
  assert.deepEqual(it.jobs(), ['done']);
  await it.end();
});

void test('the lead goes on with a teammate who is done, in the same conversation', async () => {
  play({
    Go: ({ last }) =>
      last.includes('Try again')
        ? write('trainer', 'The rows changed. Train again.')
        : last.includes('goes on with your message')
          ? says('It goes on.')
          : last.includes('The second')
            ? says('Twice trained.')
            : last.includes('The first')
              ? says('Once trained.')
              : last.includes('has started')
                ? says('Started.')
                : hand('trainer', 'Train it'),
    'Train it': ({ last, all }) =>
      last.includes('The rows changed') && all.includes('The first try.')
        ? says('The second try.')
        : says('The first try.'),
  });
  const it = await begin();
  await until(() => it.text().includes('Once trained.'));
  await chats.send(it.chat.id, 'Try again');
  await until(() => it.text().includes('Twice trained.'));
  assert.equal(it.talks(), 2, 'no new conversation');
  assert.deepEqual(it.jobs(), ['done']);
  await it.end();
});

void test('only those the person allows can be written to, and an answer is always allowed', async () => {
  assert.deepEqual(tools.agentPage(team.roleOf('trainer')).messages, ['lead']);
  assert.ok(tools.agentPage(team.roleOf('lead')).messages.includes('trainer'));
  team.editRole('lead', { messages: [] });
  team.editRole('builder', { messages: ['reviewer'] });
  play({
    Go: ({ last }) =>
      last.includes('What now')
        ? write('trainer', 'Stop there.')
        : last.includes('has started')
          ? says('Both work.')
          : last.includes('Go')
            ? fauxAssistantMessage(
                [
                  fauxToolCall('delegate', { agent: 'trainer', title: 'a', task: 'Train it' }, { id: 'p1' }),
                  fauxToolCall('delegate', { agent: 'builder', title: 'b', task: 'Build it' }, { id: 'p2' }),
                ],
                { stopReason: 'toolUse' },
              )
            : says('Noted.'),
    'Train it': ({ last }) => (last.includes('Stop there') ? says('I stopped.') : write('lead', 'What now?')),
    'Build it': ({ last }) => (last.includes('Build it') ? write('lead', 'Hello') : says('Refused, so I report.')),
  });
  const it = await begin();
  await until(() => it.jobs().length === 2 && it.jobs().every((j) => j === 'done'));
  assert.match(it.text(false), /cannot write to \\"lead\\".*You can write to: reviewer/);
  assert.match(it.text(false), /The answer of lead.*Stop there/);
  await it.end();
  team.resetRole('lead');
  team.resetRole('builder');
});

void test('teammates write to each other, and two never wait for each other', async () => {
  team.editRole('trainer', { messages: ['lead', 'reviewer'] });
  team.editRole('reviewer', { messages: ['trainer'] });
  let ready = false;
  play({
    Go: ({ last }) =>
      last.includes('Ask now')
        ? hand('trainer', 'Train it')
        : last.includes('Row 3 is wrong')
          ? says('The end.')
          : last.includes('has started')
            ? says('Started.')
            : last.includes('Checked once')
              ? ((ready = true), says('Checked.'))
              : hand('reviewer', 'Check it'),
    'Check it': ({ last }) =>
      last.includes('Which rows')
        ? write('trainer', 'Which ones do you mean?')
        : last.includes('wait for ever')
          ? says('Row 3 is wrong.')
          : says('Checked once.'),
    'Train it': ({ last }) =>
      last.includes('The answer of reviewer')
        ? says(`I heard: Row 3 is wrong.`)
        : write('reviewer', 'Which rows are wrong?'),
  });
  const it = await begin();
  await until(() => ready && it.text().includes('Checked.'));
  await chats.send(it.chat.id, 'Ask now');
  await until(() => it.text().includes('The end.'));
  assert.match(it.text(false), /trainer already waits for you/);
  await it.end();
  team.resetRole('trainer');
  team.resetRole('reviewer');
});

void test('a stop also ends the one who waits, and nobody can be written to who has no work', async () => {
  play({
    Go: ({ last }) =>
      last.includes('Write first')
        ? write('builder', 'Hello')
        : last.includes('has no work')
          ? says('There is no builder.')
          : last.includes('has started')
            ? says('Started.')
            : last.includes('What now')
              ? says('Let me think.')
              : hand('trainer', 'Train it'),
    'Train it': () => write('lead', 'What now?'),
  });
  const it = await begin();
  await until(() => it.text().includes('Let me think.') && it.waits());
  await chats.stop(it.chat.id);
  await until(() => it.jobs().every((j) => j === 'failed'));
  assert.equal(await it.state(), 'rests');
  await chats.send(it.chat.id, 'Write first');
  await until(() => it.text().includes('There is no builder.'));
  await it.end();
});

void test('a message to somebody at work waits in line, and each gets an answer of its own', async () => {
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  play({
    Go: ({ last }) =>
      last.includes('Also this')
        ? write('builder', 'Add a column.')
        : last.includes('gets your message when')
          ? says('It is in line.')
          : last.includes('Column added')
            ? says('Both are done.')
            : last.includes('Ten rows')
              ? says('Rows are there.')
              : last.includes('has started')
                ? says('Started.')
                : hand('builder', 'Build it'),
    'Build it': async ({ last }) => {
      if (last.includes('Add a column')) {
        return says('Column added.');
      }
      await held;
      return says('Ten rows.');
    },
  });
  const it = await begin();
  await until(() => it.text().includes('Started.'));
  await chats.send(it.chat.id, 'Also this');
  await until(() => it.text().includes('It is in line.'));
  assert.doesNotMatch(it.text(false), /Add a column/, 'it does not disturb the work');
  assert.deepEqual(it.jobs(), ['working']);
  release();
  await until(() => it.text().includes('Both are done.'));
  assert.equal((it.text().match(/"type":"report"/g) ?? []).length, 2);
  assert.match(it.text(), /"text":"Ten rows\.".*"text":"Column added\."/);
  assert.deepEqual(it.jobs(), ['done']);
  await it.end();
});

void test('a stop also ends a question in line for the lead', async () => {
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  play({
    Go: async ({ last }) => {
      if (last.includes('has started')) {
        await held;
        return says('Started.');
      }
      return last.includes('And now') ? says('Nothing waits.') : hand('trainer', 'Train it');
    },
    'Train it': () => write('lead', 'What now?'),
  });
  const it = await begin();
  await until(() => it.waits());
  const stopped = chats.stop(it.chat.id);
  release();
  await stopped;
  await chats.send(it.chat.id, 'And now');
  await until(() => it.text().includes('Nothing waits.'));
  assert.equal(it.text().match(/"type":"assistant"/g)?.length, 3, 'nobody acted on the question');
  assert.deepEqual(it.jobs(), ['failed']);
  await it.end();
});

void test('a stop also ends the messages in line for a teammate, and later ones arrive again', async () => {
  const { promise: held, resolve: release } = Promise.withResolvers<void>();
  const heard: Array<string> = [];
  play({
    Go: ({ last }) =>
      last.includes('Also this')
        ? write('builder', 'Add a column.')
        : last.includes('Try again')
          ? write('builder', 'Add a row.')
          : last.includes('has started')
            ? says('Started.')
            : last.includes('Row added')
              ? says('It is there.')
              : last.includes('builder')
                ? says('Sent.')
                : hand('builder', 'Build it'),
    'Build it': async ({ last }) => {
      heard.push(last);
      if (last.includes('Add a row')) {
        return says('Row added.');
      }
      await held;
      return says('Ten rows.');
    },
  });
  const it = await begin();
  await until(() => it.text().includes('Started.'));
  await chats.send(it.chat.id, 'Also this');
  await until(() => it.text().includes('Sent.'));
  const stopped = chats.stop(it.chat.id);
  release();
  await stopped;
  await until(() => it.jobs()[0] === 'failed');
  await chats.send(it.chat.id, 'Try again');
  await until(() => it.text().includes('It is there.'));
  assert.deepEqual(it.jobs(), ['done']);
  assert.equal(
    heard.some((h) => h.includes('Add a column')),
    false,
  );
  await it.end();
});

void test('with two of a kind the lead has to name the one it means', async () => {
  play({
    Go: ({ last, all }) =>
      last.includes('And')
        ? write('builder', 'Add a row.')
        : last.includes('There are several')
          ? says('Which one?')
          : last.includes('has started') && !all.includes('Build two')
            ? hand('builder', 'Build two')
            : last.includes('"Go"')
              ? hand('builder', 'Build one')
              : says('Noted.'),
    'Build one': () => says('One.'),
    'Build two': () => says('Two.'),
  });
  const it = await begin();
  await until(async () => it.jobs().join() === 'done,done' && (await it.state()) === 'rests');
  await chats.send(it.chat.id, 'And');
  await until(() => it.text().includes('Which one?'));
  assert.match(it.text(), /\(Build one\).*\(Build two\)/);
  await it.end();
});
