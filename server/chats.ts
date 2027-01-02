import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { BACKGROUND_CONTEXT as context } from '@earendil-works/chord/context';
import type { AssistantMessage, Message } from '@earendil-works/pi-ai';
import { arr, compile, lit, map, nullable, num, obj, opt, str, union, unknown } from '@earendil-works/pi-schema';
import { AssistantEntry, Harness, LiveDoc, createRegistry, defineExtension } from '@earendil-works/pi-durable';
import type {
  Conversation,
  ConversationId,
  ConversationView,
  EntryId,
  EntryRecord,
  TaskId,
} from '@earendil-works/pi-durable';
import { openNodeSqliteStorage } from '@earendil-works/pi-durable/storage/sqlite/node';
import { folders, readJson, safeName, writeJson } from './files.ts';
import { effortOf, effortsOf, modelOf, models } from './models.ts';
import { chatShape, json, numberIn, open as more, read, stringIn } from './shapes.ts';
import type { Block, Chat, ChatInfo, Choice, Item, JobState, Live, Update } from './shapes.ts';
import { happened } from './calls.ts';
import { LEAD, roleOr } from './team.ts';
import { forgetRecords } from './records.ts';
import { Approval, Codemode, JobsDoc, LoopDoc, ProjectDoc, Tools, callsOf, inTurn, ownTools, setup } from './tools.ts';
import { file, listRuns, stop as stopRun } from './training.ts';
import { mine } from './who.ts';

interface Open {
  harness: Harness;
  root: Conversation;
  registry: ReturnType<typeof createRegistry>;
}
const own = () => defineExtension({ name: 'pta-own', tools: ownTools().map(inTurn) });
/** What a chat works with: its own agent, or the lead, as they are written today. */
const agentOf = (chat: Chat) =>
  setup(roleOr(chat.agent), chat.model === undefined ? undefined : { model: chat.model, effort: chat.effort });
const HOME = () => mine('chats');
const open = new Map<string, Promise<Open>>();

export const listChats = (): Array<Chat> =>
  folders(HOME())
    .map((id) => readJson(join(HOME(), id, 'chat.json'), chatShape))
    .filter((c) => c !== null)
    .sort((a, b) => b.created.localeCompare(a.created));
export const choice = (id: string): Choice => {
  const { provider, modelId } = modelOf(id);
  return { id, name: models.getModel(provider, modelId)?.name ?? modelId, efforts: effortsOf(id) };
};
/** What the person can choose for the lead of a new chat: `models` in agents/lead.md, its own model first. */
export const choices = (): Array<Choice> => {
  const { model, effort } = roleOr(LEAD.id);
  return [...new Set([model, ...LEAD.models])].map((id) => ({
    ...choice(id),
    ...(id === model && effort !== undefined ? { effort } : null),
  }));
};
export function createChat(
  first: string,
  model?: string,
  from?: { agent: string; trigger: string },
  effort?: string,
): Chat {
  if (model !== undefined && !choices().some((c) => c.id === model)) {
    throw new Error('There is no such model to choose.');
  }
  const line = first.trim().split('\n')[0],
    chat = {
      id: randomUUID(),
      title: line.length > 60 ? `${line.slice(0, 57)}...` : line,
      created: new Date().toISOString(),
      ...(model === undefined
        ? null
        : { model, ...(effort === undefined ? null : { effort: effortOf(model, effort) }) }),
      ...from,
    };
  writeJson(join(HOME(), chat.id, 'chat.json'), chat);
  if (!from) {
    happened({ on: 'project', note: `A new project was started: ${chat.title}` });
  }
  return chat;
}
/** Each chat is one Pi Durable session in one SQLite file: the conversation with the lead and those of the team. */
export function openChat(id: string): Promise<Open> {
  // First whether it is theirs: `open` holds the chats of everybody.
  const home = join(HOME(), safeName(id)),
    chat = readJson(join(home, 'chat.json'), chatShape);
  if (!chat) {
    throw new Error('There is no such chat.');
  }
  const known = open.get(id);
  if (known) {
    return known;
  }
  const opening = (async () => {
    // Tools differ from person to person, so each chat has a registry of its own.
    const registry = createRegistry();
    registry.install(Tools);
    registry.install(Codemode);
    registry.install(own());
    registry.install(callsOf(id, () => roleOr(chat.agent).id, chat.trigger === undefined));
    const harness = await Harness.open(
      await openNodeSqliteStorage(join(home, 'session.sqlite')),
      {
        models,
        registry,
        identity: { attribution: null, client: 'pta' },
        onReport: (report) => console.error(`[${id.slice(0, 8)}]`, report.kind, report.error),
      },
      context,
    );
    const root = await harness.root(context, { agent: agentOf(chat) });
    await root.configure(agentOf(chat), context);
    // Both are there from the start: a document that is not there yet cannot be watched.
    await root.commit(async (tx) => {
      Object.assign(await tx.doc(ProjectDoc, root.id), { chat: id, agent: roleOr(chat.agent).id });
      await tx.doc(JobsDoc, root.id);
    }, context);
    harness.resume();
    return { harness, root, registry };
  })();
  open.set(id, opening);
  opening.catch(() => open.delete(id));
  return opening;
}
/** After the person changed agents, skills or tools: their open chats use them from the next request on. */
export async function refresh(): Promise<void> {
  const mineNow = own();
  await Promise.all(
    listChats().map(async (chat) => {
      const it = await open.get(chat.id);
      if (it) {
        it.registry.install(mineNow);
        await it.root.configure(agentOf(chat), context);
      }
    }),
  );
}
async function stateOf(chat: Chat): Promise<ChatInfo> {
  try {
    const { harness, root } = await openChat(chat.id),
      live = await harness.snapshot(LiveDoc, root.id, context),
      calls = (live?.tools ?? []).filter((t) => t.status !== 'done');
    const handedOut = Object.values((await harness.snapshot(JobsDoc, root.id, context)) ?? {}),
      jobs = handedOut.filter((j) => j.state === 'working');
    // A teammate asks in a conversation of its own.
    const callsIn = async (conversation: ConversationId) =>
      ((await harness.snapshot(LiveDoc, conversation, context))?.tools ?? []).filter((t) => t.status !== 'done');
    // Also of those who are done: the end of a training wakes them, and then they can ask and wait.
    const theirs = (await Promise.all(handedOut.map((j) => callsIn(j.conversation)))).flat(),
      runs = await Promise.all(
        handedOut.map(async (j) => (await harness.snapshot(LiveDoc, j.conversation, context))?.run),
      ),
      handed = theirs.flatMap((t) => {
        const made = t.name === 'delegate' ? numberIn(t.details, 'conversation') : undefined;
        return made !== undefined && isConversation(made) ? [made] : [];
      });
    const helpers = (await Promise.all(handed.map(callsIn))).flat();
    return {
      ...chat,
      // One that waits for another agent sleeps too, but asks the person nothing.
      state: [...calls, ...theirs, ...helpers].some(
        (t) => t.status === 'sleeping' && stringIn(t.details, 'question') !== undefined,
      )
        ? 'asks'
        : live?.run || jobs.length || theirs.length || runs.some(Boolean)
          ? 'working'
          : 'rests',
      agents: jobs.length + handed.length,
    };
  } catch {
    return { ...chat, state: 'rests', agents: 0 };
  }
}
/** For the menu: what each chat is doing now, and how many of the team work for it. */
export const chatStates = (): Promise<Array<ChatInfo>> => Promise.all(listChats().map(stateOf));
export const rests = async (id: string): Promise<boolean> => {
  const chat = listChats().find((c) => c.id === id);
  return !chat || (await stateOf(chat)).state === 'rests';
};
/** Whether an agent is at work in a chat of theirs. One that only waits, for the person or for another agent, is not. */
export async function atWork(): Promise<boolean> {
  const chatting = await Promise.all(listChats().map((c) => open.get(c.id)?.catch(() => undefined)));
  const all = chatting.map(async (chat) => {
    const look = chat ? [chat.root.id] : [],
      seen = new Set<ConversationId>();
    for (const id of look) {
      if (!chat || seen.has(id)) {
        continue;
      }
      seen.add(id);
      const live = await chat.harness.snapshot(LiveDoc, id, context),
        calls = (live?.tools ?? []).filter((t) => t.status !== 'done');
      if (live?.run && (!calls.length || calls.some((t) => t.status !== 'sleeping'))) {
        return true;
      }
      const jobs = Object.values((await chat.harness.snapshot(JobsDoc, id, context)) ?? {});
      look.push(
        ...[...jobs.map((j) => j.conversation), ...calls.map((t) => numberIn(t.details, 'conversation'))].filter(
          (c) => c !== undefined && isConversation(c),
        ),
      );
    }
    return false;
  });
  return (await Promise.all(all)).some(Boolean);
}
export async function closeAll(): Promise<void> {
  const all = [...open.values()];
  open.clear();
  await Promise.allSettled(all.map(async (chat) => (await chat).harness.close(context)));
}
export async function send(id: string, text: string, whenBusy: 'steer' | 'followUp' = 'steer'): Promise<void> {
  await (await openChat(id)).root.submit({ type: 'input', content: text, whenBusy }, context);
}
/** Stops the lead and everybody who works for them, and the trainings that one yes started in a row. */
export const stop = async (id: string): Promise<void> => {
  const { harness, root } = await openChat(id),
    jobs = Object.values((await harness.snapshot(JobsDoc, root.id, context)) ?? {});
  for (const conversation of [root.id, ...jobs.map((j) => j.conversation)]) {
    const loop = (await harness.snapshot(LoopDoc, conversation, context))?.loop;
    if (loop) {
      await root.commit(async (tx) => {
        (await tx.doc(LoopDoc, conversation)).loop = null;
      }, context);
      for (const run of listRuns().filter((r) => loop.runs.includes(r.id))) {
        // Nobody is woken for it: the person stopped them all.
        rmSync(file(run.id, 'listener.json'), { force: true });
        if (run.status === 'running') {
          stopRun(run.id);
        }
      }
    }
  }
  await root.abort(context, { background: true });
};
// Ids are plain numbers with a name in their type. Whether one exists is for the harness to say.
const isTask = (id: number): id is TaskId => Number.isSafeInteger(id);
export const isConversation = (id: number): id is ConversationId => Number.isSafeInteger(id);
export async function approve(id: string, task: number, yes: boolean): Promise<string> {
  if (!isTask(task)) {
    throw new Error('There is no such question.');
  }
  return (await openChat(id)).harness.signal(task, Approval, 'answer', { yes }, context);
}
export async function removeChat(id: string): Promise<void> {
  const chat = await openChat(id);
  await chat.root.abort(context, { background: true });
  await forgetRecords(id);
  await chat.harness.close(context);
  open.delete(id);
  rmSync(join(HOME(), safeName(id)), { recursive: true });
}

// What the page gets

/** The parts of Pi Durable's documents that are shown. */
const part = union([
  obj({ type: lit('text'), text: str() }, more),
  obj({ type: lit('thinking'), thinking: str() }, more),
  obj({ type: lit('toolCall'), id: str(), name: str(), arguments: map(json) }, more),
]);
const liveDoc = compile(
  obj(
    {
      run: opt(unknown()),
      generation: opt(
        obj({ message: opt(obj({ content: arr(part) }, more)), retry: opt(obj({ error: str() }, more)) }, more),
      ),
      tools: opt(arr(obj({ callId: str(), name: str(), taskId: opt(num()), status: str(), details: opt(json) }, more))),
      runFailure: opt(obj({ reason: str(), detail: opt(str()) }, more)),
    },
    more,
  ),
);
const usageDoc = compile(obj({ models: opt(map(obj({ cost: opt(obj({ total: opt(num()) }, more)) }, more))) }, more));

const blocksOf = (message: Pick<AssistantMessage, 'content'>): Array<Block> =>
  message.content.flatMap((c): Array<Block> =>
    c.type === 'text'
      ? [{ type: 'text', text: c.text }]
      : c.type === 'thinking'
        ? c.thinking
          ? [{ type: 'thinking', text: c.thinking }]
          : []
        : c.type === 'toolCall'
          ? [{ type: 'call', id: c.id, name: c.name, args: c.arguments }]
          : [],
  );
const textOf = (content: Message['content']): string =>
  typeof content === 'string' ? content : content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('\n');

/** What an agent answered, by the id of its entry. */
export async function answerIn(root: Conversation, id: EntryId): Promise<string> {
  const entry = await root.commit((tx) => tx.entry(AssistantEntry, id), context),
    message = entry?.model?.[0];
  return message?.role === 'assistant' ? textOf(message.content) : '';
}
const reportShape = compile(obj({ agent: nullable(str()), text: opt(str()), call: opt(str()) }, more));
export function itemOf(entry: EntryRecord): Item | null {
  const message = entry.model?.[0],
    id = entry.id as number;
  if (message?.role === 'user' && entry.kind === 'groundwork.report') {
    const { agent, text, call } = read(reportShape, entry.data, 'The report');
    return {
      id,
      type: 'report',
      agent,
      text: text ?? textOf(message.content),
      ...(call === undefined ? null : { call }),
    };
  }
  if (message?.role === 'user') {
    return { id, type: 'user', text: textOf(message.content) };
  }
  if (message?.role === 'assistant') {
    return {
      id,
      type: 'assistant',
      blocks: blocksOf(message),
      error: message.stopReason === 'error' ? (message.errorMessage ?? 'The model did not answer.') : null,
    };
  }
  if (message?.role === 'toolResult') {
    return {
      id,
      type: 'result',
      call: message.toolCallId,
      text: textOf(message.content).slice(0, 20_000),
      failed: message.isError,
      details: message.details ?? null,
    };
  }
  return null;
}
export function liveOf(view: ConversationView, jobs: Record<string, JobState>): Live {
  const live = read(liveDoc, view.docs['pi.live'] ?? {}, 'The state of the conversation'),
    retry = live.generation?.retry,
    failure = live.runFailure;
  const usage = Object.values(
    read(usageDoc, view.docs['pi.usage'] ?? {}, 'The usage of the conversation').models ?? {},
  );
  return {
    busy: live.run !== undefined,
    jobs,
    blocks: live.generation?.message ? blocksOf(live.generation.message) : [],
    calls: (live.tools ?? [])
      .filter((t) => t.status !== 'done')
      .map((t) => ({ id: t.callId, task: t.taskId ?? null, status: t.status, details: t.details ?? null })),
    note: retry
      ? `Trying again: ${retry.error}`
      : failure && failure.reason !== 'aborted'
        ? (failure.detail ?? failure.reason)
        : null,
    cost: usage.reduce((sum, u) => sum + (u.cost?.total ?? 0), 0),
  };
}
/** Sends all items first, then only what is new. Entries never change, so nothing has to be sent twice. */
export async function follow(
  id: string,
  conversation: number | null,
  push: (update: Update) => Promise<void>,
): Promise<() => Promise<void>> {
  const { harness, root } = await openChat(id);
  const it =
    conversation === null
      ? root
      : isConversation(conversation)
        ? await harness.conversation(conversation, context)
        : undefined;
  if (!it) {
    throw new Error('There is no such conversation.');
  }
  // The view of a conversation holds only the documents of the harness, so ours is watched beside it.
  const watch = await it.watch(context, { min: 5000, max: 10_000 }),
    work = await harness.watchDoc(JobsDoc, it.id, context);
  let last = -1,
    view = watch.value;
  const update = (): Update => {
    const fresh = view.entries.filter((e) => (e.id as number) > last);
    last = (view.entries.at(-1)?.id as number | undefined) ?? last;
    return {
      items: fresh.map(itemOf).filter((i) => i !== null),
      live: liveOf(
        view,
        Object.fromEntries(Object.entries(work?.value ?? {}).map(([call, { state }]) => [call, state])),
      ),
    };
  };
  await push(update());
  watch.start(async (call) => {
    if (call.kind === 'value') {
      view = call.value;
      await push(update());
    }
  });
  work?.start(async (call) => {
    if (call.kind === 'value') {
      await push(update());
    }
  });
  return async () => {
    await Promise.all([watch.stop(), work?.stop()]);
  };
}
/** The chat and all the work handed out in it, over one connection: a browser allows only six to one address. */
export async function followAll(
  id: string,
  push: (update: Update & { conversation: number | null }) => Promise<void>,
): Promise<() => Promise<void>> {
  const stops = new Map<number | null, Promise<() => Promise<void>>>();
  let ended = false;
  const add = (conversation: number | null) => {
    if (ended || stops.has(conversation)) {
      return;
    }
    const stop = follow(id, conversation, async (update) => {
      await push({ ...update, conversation });
      for (const { details } of [...update.items.filter((i) => i.type === 'result'), ...update.live.calls]) {
        const made = numberIn(details, 'conversation');
        if (made !== undefined) {
          add(made);
        }
      }
    });
    stops.set(conversation, stop);
    if (conversation !== null) {
      stop.catch((error: unknown) => console.error('Work cannot be followed:', error));
    }
  };
  add(null);
  await stops.get(null);
  return async () => {
    ended = true;
    await Promise.allSettled([...stops.values()].map(async (stop) => (await stop)()));
  };
}
