import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { bool, compile, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static } from '@earendil-works/pi-schema';
import { readJsonl, toJsonl } from './files.ts';
import { open } from './shapes.ts';
import type { TriggerEdit } from './shapes.ts';
import { mine } from './who.ts';

/** One line for each call of a tool. `skill` is the one that read_skill was asked for. */
const call = obj({ at: str(), tool: str(), agent: str(), chat: str(), ok: bool(), skill: opt(str()) }, open), callShape = compile(call);
type Call = Static<typeof call>;
const FILE = () => mine('calls.jsonl');
export function noteCall(it: Omit<Call, 'at'>): void {
  mkdirSync(dirname(FILE()), { recursive: true });
  appendFileSync(FILE(), toJsonl([{ at: new Date().toISOString(), ...it }]));
}
export interface Tally { calls: number; last: string | null }
export const NEVER: Tally = { calls: 0, last: null };
/** How often each tool was called, or each skill was read, and when last. */
export function tally(by: 'tool' | 'skill'): Map<string, Tally> {
  const found = new Map<string, Tally>();
  for (const it of readJsonl(FILE(), callShape)) { const name = it[by]; if (name !== undefined) { found.set(name, { calls: (found.get(name)?.calls ?? 0) + 1, last: it.at }); } }
  return found;
}

/** Something that a trigger can wait for. `note` tells the agent what it was. */
export interface Happened { on: Exclude<TriggerEdit['on'], 'schedule'>; note: string; tool?: string }
const listeners = new Set<(it: Happened) => void>();
export const listen = (listener: (it: Happened) => void): void => { listeners.add(listener); };
export const happened = (it: Happened): void => { for (const listener of listeners) { listener(it); } };
