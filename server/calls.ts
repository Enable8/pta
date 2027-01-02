import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { arr, bool, compile, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static } from '@earendil-works/pi-schema';
import { readJsonl, toJsonl } from './files.ts';
import { open } from './shapes.ts';
import type { Log, TriggerEdit } from './shapes.ts';
import { mine } from './who.ts';

/** What a call did at a place outside, and in a few words what came of it. */
const did = obj({ text: str(), got: opt(str()), ok: opt(bool()) }, open);
export type Did = Static<typeof did>;
/** One line for each call of a tool. `skill` is the one that read_skill was asked for. `on`: the search provider or sandbox it used, as in the address of the page. `refused`: the person said no, so nothing was done. */
const call = obj(
    {
      at: str(),
      tool: str(),
      agent: str(),
      chat: str(),
      ok: bool(),
      skill: opt(str()),
      on: opt(str()),
      did: opt(arr(did)),
      refused: opt(bool()),
    },
    open,
  ),
  callShape = compile(call);
type Call = Static<typeof call>;
const FILE = () => mine('calls.jsonl');
export function noteCall(it: Omit<Call, 'at'>): void {
  mkdirSync(dirname(FILE()), { recursive: true });
  appendFileSync(FILE(), toJsonl([{ at: new Date().toISOString(), ...it }]));
}
export interface Tally {
  calls: number;
  last: string | null;
}
export const NEVER: Tally = { calls: 0, last: null };
/** How often each tool was called, or each skill was read, and when last. */
export function tally(by: 'tool' | 'skill'): Map<string, Tally> {
  const found = new Map<string, Tally>();
  for (const it of readJsonl(FILE(), callShape)) {
    const name = it[by];
    if (name !== undefined) {
      found.set(name, { calls: (found.get(name)?.calls ?? 0) + 1, last: it.at });
    }
  }
  return found;
}

/** The sandbox of everything from before there was a choice. */
export const SANDBOX = 'daytona',
  IN_SANDBOX: ReadonlyArray<string> = ['shell', 'mount_dataset', 'commit_dataset', 'import_file'];
/** Where a call went, and the name of the tool there. The name of a tool of a system says it, and lines from before `on` have only the name. */
function placeOf({ tool, on, refused }: Call): { place: string | undefined; tool: string } {
  const [, system, name] = /^mcp__(.+?)__(.+)$/.exec(tool) ?? [];
  return {
    place: refused
      ? undefined
      : system === undefined
        ? (on ?? (IN_SANDBOX.includes(tool) ? `sandboxes/${SANDBOX}` : undefined))
        : `mcp/${system}`,
    tool: name ?? tool,
  };
}
const PAGE = 50;
/** What the agents did at one place, the newest first. */
export function logOf(place: string, offset: number): Log {
  const all = readJsonl(FILE(), callShape)
    .flatMap((it) => {
      const { place: there, tool } = placeOf(it);
      return there === place
        ? (it.did ?? [{ text: '' }]).map(({ text, got, ok }) => ({
            at: it.at,
            agent: it.agent,
            tool,
            text,
            ok: it.ok && ok !== false,
            ...(got === undefined ? null : { got }),
          }))
        : [];
    })
    .toReversed();
  return { total: all.length, rows: all.slice(offset, offset + PAGE) };
}

/** Something that a trigger can wait for. `note` tells the agent what it was. */
export interface Happened {
  on: Exclude<TriggerEdit['on'], 'schedule'>;
  note: string;
  tool?: string;
}
const listeners = new Set<(it: Happened) => void>();
export const listen = (listener: (it: Happened) => void): void => {
  listeners.add(listener);
};
export const happened = (it: Happened): void => {
  for (const listener of listeners) {
    listener(it);
  }
};
