import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { anObject, read, stringIn } from '../server/shapes.ts';
import type { JsonObject, Update } from '../server/shapes.ts';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
Object.assign(process.env, { DATA_DIR: DATA, DAYTONA_API_KEY: 'test' });
const { LEAD, team } = await import('../server/team.ts'),
  chats = await import('../server/chats.ts'),
  { models } = await import('../server/models.ts');
const faux = fauxProvider(),
  builder = team.find((r) => r.id === 'builder')!;
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
builder.model = 'faux/faux-1';
after(async () => {
  await chats.closeAll();
  rmSync(DATA, { recursive: true, force: true });
});

const wait = (ms: number) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });
/** A stand-in for Daytona. A command takes a while, and notes when it starts and ends. */
const real = globalThis.fetch,
  seen: Array<string> = [];
let boxes = 0;
globalThis.fetch = async (...args: Parameters<typeof fetch>) => {
  const [to, init] = args,
    url = String(to);
  if (!url.includes('daytona')) {
    return real(...args);
  }
  if (url.includes('/processes')) {
    const command = stringIn(read(anObject, JSON.parse(String(init?.body)), 'The command'), 'shellCommand');
    seen.push(`${command} starts`);
    await wait(150);
    seen.push(`${command} ends`);
    return Response.json({ state: 'terminal', exitCode: 0 }, { status: 201 });
  }
  if (init?.method === 'POST' && url.endsWith('/sandboxes')) {
    boxes += 1;
    return Response.json({ id: `box${boxes}`, toolbox_proxy_url: 'https://daytona.test/toolbox' }, { status: 202 });
  }
  return Response.json({ id: 'vol', status: 'running' });
};
const call = (name: string, args: JsonObject, id: string) => fauxToolCall(name, args, { id }),
  shell = (command: string) => call('shell', { command }, command),
  job = (title: string) => call('delegate', { agent: 'builder', title, task: title }, title);
/** One step of the lead with these calls. Each teammate runs one command and reports. Returns what ran when. */
async function step(calls: Array<ReturnType<typeof call>>): Promise<Array<string>> {
  const reply = (context: { messages: ReadonlyArray<{ role: string; content: unknown }> }) => {
    const first = JSON.stringify(context.messages.find((m) => m.role === 'user')?.content),
      worked = context.messages.some((m) => m.role === 'toolResult'),
      mine = /job \w/.exec(first)?.[0];
    if (worked) {
      return fauxAssistantMessage([fauxText('Done.')]);
    }
    return fauxAssistantMessage(mine === undefined ? calls : [shell(mine)], { stopReason: 'toolUse' });
  };
  faux.setResponses(Array.from({ length: 12 }, () => reply));
  seen.length = 0;
  const chat = chats.createChat('Go'),
    news: Array<Update> = [],
    stop = await chats.follow(chat.id, null, async (u) => {
      news.push(u);
    });
  await chats.send(chat.id, 'Go');
  const over = () => {
    const live = news.at(-1)?.live;
    return (
      live?.busy === false && !Object.values(live.jobs).includes('working') && JSON.stringify(news).includes('Done.')
    );
  };
  for (let i = 0; i < 200 && !over(); i++) {
    await wait(25);
  }
  await stop();
  return [...seen];
}

void test('jobs run at the same time, and the lead goes on beside them', async () => {
  const ran = await step([job('job a'), job('job b'), shell('look')]);
  assert.deepEqual(ran.slice(0, 3).sort(), ['job a starts', 'job b starts', 'look starts'], ran.join(', '));
  assert.equal(ran.length, 6);
});
void test('a job that comes after a change waits for it', async () => {
  const ran = await step([shell('save'), job('job a'), job('job b')]);
  assert.deepEqual(ran.slice(0, 2), ['save starts', 'save ends']);
  assert.deepEqual(ran.slice(2, 4).sort(), ['job a starts', 'job b starts'], ran.join(', '));
});
void test('two commands of one agent run one after the other, in one sandbox', async () => {
  const before = boxes;
  assert.deepEqual(await step([shell('one'), shell('two')]), ['one starts', 'one ends', 'two starts', 'two ends']);
  assert.equal(boxes, before + 1);
});
