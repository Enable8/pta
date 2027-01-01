import { createContext, useContext, useEffect, useState } from 'react';
import type { Validator } from '@earendil-works/pi-schema';
import { anObject, messageOf, read, stringIn, updateShape } from '../../server/shapes.ts';
import type { Item, Live } from '../../server/shapes.ts';

export async function api<T>(
  path: string,
  shape: Validator<T>,
  body?: unknown,
  method = body === undefined ? 'GET' : 'POST',
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body === undefined ? null : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const answer: unknown = await response.json().catch(() => ({ error: 'The server did not answer.' }));
  if (!response.ok) {
    throw new Error((anObject.check(answer) ? stringIn(answer, 'error') : undefined) ?? 'Something went wrong.');
  }
  return read(shape, answer, 'The answer of the server');
}
/** For what has no answer but that it was done. */
export async function send(path: string, body?: unknown, method = 'POST'): Promise<void> {
  await api(path, anObject, body, method);
}

/** `every`: read again after that many milliseconds, for lists the agents change. */
export function useApi<T>(
  path: string | null,
  shape: Validator<T>,
  every?: number,
): { data: T | null; error: string | null; reload: () => void } {
  const [state, set] = useState<{ path: string | null; data: T | null; error: string | null }>({
    path,
    data: null,
    error: null,
  });
  const [turn, again] = useState(0);
  useEffect(() => {
    if (path === null) {
      return;
    }
    let on = true,
      busy = false;
    // A public dataset can take longer to read than the time between two questions.
    const load = () => {
      if (busy) {
        return;
      }
      busy = true;
      void api(path, shape)
        .then(
          (data) => on && set({ path, data, error: null }),
          (error: unknown) =>
            on && set((s) => ({ path, data: s.path === path ? s.data : null, error: messageOf(error) })),
        )
        .finally(() => {
          busy = false;
        });
    };
    load();
    const timer = every ? setInterval(load, every) : undefined;
    return () => {
      on = false;
      clearInterval(timer);
    };
  }, [path, shape, every, turn]);
  return { ...(state.path === path ? state : { data: null, error: null }), reload: () => again((n) => n + 1) };
}

const QUIET: Live = { busy: false, jobs: {}, blocks: [], calls: [], note: null, cost: 0 };
export interface Conversation {
  items: Array<Item>;
  live: Live;
  ready: boolean;
}
type Conversations = ReadonlyMap<number | null, Conversation>;
const EMPTY: Conversation = { items: [], live: QUIET, ready: false };
export const Conversations = createContext<Conversations>(new Map());
/** A chat (null) and the work handed out in it, as it happens. The server sends everything on connecting, so a reconnect starts over. Another chat needs another `key`. */
export function useConversations(chat: string): Conversations {
  const [state, set] = useState<Conversations>(new Map());
  useEffect(() => {
    const source = new EventSource(`/api/chats/${chat}/stream`),
      seen = new Set<number | null>();
    source.onopen = () => seen.clear();
    source.onmessage = (event) => {
      const { conversation, items, live } = read(
          updateShape,
          JSON.parse(String(event.data)),
          'The news from the server',
        ),
        start = !seen.has(conversation);
      seen.add(conversation);
      set((all) => {
        const before = all.get(conversation)?.items ?? [];
        return new Map(all).set(conversation, {
          items: start ? items : items.length ? [...before, ...items] : before,
          live,
          ready: true,
        });
      });
    };
    return () => source.close();
  }, [chat]);
  return state;
}
export const useConversation = (conversation: number | null): Conversation =>
  useContext(Conversations).get(conversation ?? Number.NaN) ?? EMPTY;
export const mainOf = (all: Conversations): Conversation => all.get(null) ?? EMPTY;
