import { DAYTONA } from './daytona.ts';
import { DOCKER } from './docker.ts';
import { connectionOf, keyFor, removeKey, saveKey } from './providers.ts';
import type { Keyed } from './providers.ts';
import type { SearchProvider } from './shapes.ts';
import { compile, obj, str } from '@earendil-works/pi-schema';
import { readJson, writeJson } from './files.ts';
import { mine } from './who.ts';

/**
 * A computer where one agent can run commands. It has internet and the records that the project kept (`records.ts`), but
 * no files and no keys of this computer. Who gives it is a `Provider`: a new one is a file like `daytona.ts`, its logo in
 * `providers/logos`, and its name in PROVIDERS.
 */
export type Box = {
  id: string;
  /** Where its commands go, if the provider has an address for each. */ url: string;
};
/** Every function gets the key of the person first. */
export interface Provider extends Keyed {
  about: string;
  price: string;
  /** At most, for an hour. */ dollars: number;
  /** It runs on this computer and has no key. Nothing that goes into it leaves. */ here?: true;
  /** Costs nothing, and gives the status of the answer: 401 is a wrong key. */
  check: (key: string) => Promise<number>;
  /** Waits until it runs. It has to end by itself after about an hour. The files of a volume stand at `path`, and every box that has it sees the same. */
  open: (key: string, volume?: { id: string; path: string }) => Promise<Box>;
  isOpen: (key: string, box: Box) => Promise<boolean>;
  /** `end`: the exit code, or null when it is not known. `text`: what it printed, errors too. */
  run: (
    key: string,
    box: Box,
    command: string,
    seconds: number,
  ) => Promise<{ end: number | 'running' | 'stopped' | null; text: string }>;
  /** Null when the file has more than `most` bytes. */
  read: (key: string, box: Box, path: string, most: number) => Promise<string | null>;
  /** Makes the folders above it too. */
  write: (key: string, box: Box, path: string, text: string) => Promise<void>;
  /** Gives the one with this name when it is there already. */
  openVolume: (key: string, name: string) => Promise<string>;
  /** These two are content when it is gone already. */
  remove: (key: string, id: string) => Promise<void>;
  removeVolume: (key: string, id: string) => Promise<void>;
}
const PROVIDERS: ReadonlyArray<Provider> = [DOCKER, DAYTONA];
/** Where everything was before there was a choice. */
const BEFORE = DAYTONA.id;
/** `at`: the provider. */
export type Sandbox = Box & { at?: string };

const MOST_SECONDS = 120,
  MOST_TEXT = 20_000,
  MOST_BYTES = 50_000_000;

export const listSandboxes = (): Array<SearchProvider> =>
  PROVIDERS.map((it) => ({
    id: it.id,
    name: it.name,
    logo: it.logo,
    keys: it.keys,
    env: it.env,
    about: it.about,
    price: it.price,
    connected: connectionOf(it),
    used: keyFor(it) !== null && it.id === nextPlace(),
    ...(it.here ? { here: true } : null),
  }));
function known(id: string): Provider {
  const it = PROVIDERS.find((p) => p.id === id);
  if (!it) {
    throw new Error('There is no such sandbox provider.');
  }
  return it;
}
export async function connectSandbox(id: string, text: string): Promise<void> {
  const it = known(id),
    alone = !connected().some((p) => p.id !== id);
  if (it.here) {
    // Before saveKey, which would not say what is missing.
    await it.check('');
    await saveKey(it, 'here', () => Promise.resolve(200));
  } else {
    await saveKey(it, text, it.check);
  }
  // One that is added later changes nothing until the person picks it.
  if (alone) {
    pickSandbox(id);
  }
}
export const disconnectSandbox = (id: string): void => removeKey(known(id).id);

function withKey(id: string = BEFORE): { it: Provider; key: string } {
  const it = known(id),
    key = keyFor(it);
  if (!key) {
    throw new Error(`${it.name} is not connected. The person can connect it on the page Connectors.`);
  }
  return { it, key };
}
const connected = () => PROVIDERS.filter((it) => keyFor(it) !== null);
const CHOICE = () => mine('sandbox.json'),
  choiceShape = compile(obj({ at: str() }));
/** The person picks where new projects work. */
export function pickSandbox(id: string): void {
  withKey(id);
  writeJson(CHOICE(), { at: id });
}
/** Where a new project works: what the person picked, as long as it is connected. */
export function nextPlace(): string {
  const all = connected().map((it) => it.id),
    picked = readJson(CHOICE(), choiceShape)?.at ?? BEFORE;
  return all.includes(picked) ? picked : (all[0] ?? BEFORE);
}
/** Said before a yes: where something may go that runs in a sandbox, and what that costs in an hour. None when it stays on this computer. */
export function awayAt(): { name: string; dollars: number } | null {
  const all = connected(),
    away = all.length ? all.find((it) => !it.here) : known(BEFORE);
  return away ? { name: away.name, dollars: away.dollars } : null;
}

export async function openSandbox(volume?: { id: string; path: string; at: string }): Promise<Required<Sandbox>> {
  if (!connected().length) {
    throw new Error('No sandbox is connected. The person can connect one on the page Connectors.');
  }
  const at = volume?.at ?? nextPlace(),
    { it, key } = withKey(at);
  return { ...(await it.open(key, volume && { id: volume.id, path: volume.path })), at };
}
export async function isOpen(box: Sandbox): Promise<boolean> {
  const { it, key } = withKey(box.at);
  return it.isOpen(key, box);
}
export async function runIn(box: Sandbox, command: string, seconds = 60): Promise<string> {
  const { it, key } = withKey(box.at),
    most = Math.min(Math.max(seconds, 1), MOST_SECONDS),
    { end, text } = await it.run(key, box, command, most),
    says =
      end === 'running'
        ? 'Still running'
        : end === 'stopped'
          ? `Stopped after ${most} seconds`
          : `Exit code ${end ?? 'unknown'}`;
  return `${says}\n${text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT / 2)}\n[... ${text.length - MOST_TEXT} characters left out ...]\n${text.slice(-MOST_TEXT / 2)}` : text}`;
}
/** A file as it is, without a model in between. */
export async function fileIn(box: Sandbox, path: string): Promise<string> {
  const { it, key } = withKey(box.at),
    text = await it.read(key, box, path, MOST_BYTES);
  if (text === null) {
    throw new Error(`The file is larger than ${MOST_BYTES / 1_000_000} MB. Write smaller ones.`);
  }
  return text;
}
export async function putFile(box: Sandbox, path: string, text: string): Promise<void> {
  const { it, key } = withKey(box.at);
  await it.write(key, box, path, text);
}
export async function openVolume(name: string): Promise<{ id: string; at: string }> {
  const at = nextPlace(),
    { it, key } = withKey(at);
  return { id: await it.openVolume(key, name), at };
}
/** What is on this computer can be deleted after the person took it off the page, too. */
const toDelete = (at: string = BEFORE) => (known(at).here ? { it: known(at), key: '' } : withKey(at));
export async function deleteSandbox(id: string, at?: string): Promise<void> {
  const { it, key } = toDelete(at);
  await it.remove(key, id);
}
export async function deleteVolume(id: string, at?: string): Promise<void> {
  const { it, key } = toDelete(at);
  await it.removeVolume(key, id);
}
