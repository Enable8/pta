import { randomUUID } from 'node:crypto';
import { arr, compile, obj, str } from '@earendil-works/pi-schema';
import { listen } from './calls.ts';
import type { Happened } from './calls.ts';
import { createChat, listChats, rests, send } from './chats.ts';
import { readJson, writeJson } from './files.ts';
import { messageOf, read, triggerEditShape, triggersShape } from './shapes.ts';
import type { Trigger, TriggerEdit } from './shapes.ts';
import { roleOf, roster } from './team.ts';
import { mine } from './who.ts';

/** Agents that start without a message from the person. What costs money still waits for a yes in the chat they start. */
const FILE = () => mine('triggers.json'),
  sinceShape = compile(arr(obj({ id: str(), since: str() }, { open: true }))),
  LEAST = 15;
const all = (): Array<Trigger> => readJson(FILE(), triggersShape) ?? [];
/** `since` is when it was last written. A schedule counts from there until it ran. */
const sinceOf = (id: string): string => (readJson(FILE(), sinceShape) ?? []).find((t) => t.id === id)?.since ?? '';
const save = (list: Array<Trigger>) => writeJson(FILE(), list, 0o600);
export const listTriggers = (agent: string): Array<Trigger> => {
  roleOf(agent);
  return all().filter((t) => t.agent === agent);
};
function editOf(body: unknown): TriggerEdit {
  const edit = read(triggerEditShape, body, 'The trigger');
  if (!edit.message.trim()) {
    throw new Error('Write what the agent should do.');
  }
  if (edit.on === 'schedule' && !(Number.isInteger(edit.minutes) && edit.minutes >= LEAST)) {
    throw new Error(`A schedule can run every ${LEAST} minutes at most.`);
  }
  if (edit.on === 'call' && !edit.tools.length) {
    throw new Error('Choose at least one tool.');
  }
  return edit;
}
const now = () => new Date().toISOString();
export function addTrigger(agent: string, body: unknown): void {
  roleOf(agent);
  save([...all(), { ...editOf(body), id: randomUUID(), agent, last: null, chat: null, since: now() } as Trigger]);
}
export function editTrigger(id: string, body: unknown): void {
  const edit = editOf(body),
    list = all();
  if (!list.some((t) => t.id === id)) {
    throw new Error('There is no such trigger.');
  }
  save(list.map((t) => (t.id === id ? { ...t, ...edit, since: now() } : t)));
}
export const removeTrigger = (id: string): void => save(all().filter((t) => t.id !== id));
/** When an agent is deleted. One that only went back to how it came keeps its triggers. */
export function forget(agent: string): void {
  if (!roster().some((r) => r.id === agent)) {
    save(all().filter((t) => t.agent !== agent));
  }
}

async function fire(it: Trigger, note: string): Promise<void> {
  const text = `${it.message}\n\n${note}`,
    kept = it.where === 'one' ? listChats().find((c) => c.id === it.chat) : undefined;
  const chat = kept ?? createChat(it.message, undefined, { agent: it.agent, trigger: it.id });
  // Before anything waits, so that a second event finds the same project.
  save(all().map((t) => (t.id === it.id ? { ...t, last: now(), chat: chat.id } : t)));
  await send(chat.id, text, 'followUp');
}
const failed = (error: unknown) => console.error('A trigger did not start:', messageOf(error));
listen((it: Happened) => {
  for (const t of all()) {
    if (t.enabled && t.on === it.on && (it.on !== 'call' || t.tools.includes(it.tool ?? ''))) {
      fire(t, it.note).catch(failed);
    }
  }
});
/** Each minute. A schedule whose last run still works, or waits for the person, is left alone. */
export async function tick(at = Date.now()): Promise<void> {
  for (const t of all()) {
    if (
      !t.enabled ||
      t.on !== 'schedule' ||
      at < Date.parse([t.last ?? '', sinceOf(t.id)].sort()[1]) + t.minutes * 60_000
    ) {
      continue;
    }
    if (t.chat === null || (await rests(t.chat))) {
      await fire(t, `This runs every ${t.minutes} minutes.`).catch(failed);
    }
  }
}
