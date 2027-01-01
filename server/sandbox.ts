import { compile, num, arr, nullable, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { connectionOf, keyFor, removeKey, saveKey } from './providers.ts';
import type { Keyed } from './providers.ts';
import { anObject, open, read, stringIn } from './shapes.ts';
import type { JsonObject, SearchProvider } from './shapes.ts';

/** A computer at Daytona where one agent can run commands. It has internet and the records that the project kept (`records.ts`), but no files and no keys of this computer. */
const API = 'https://api.daytona.com',
  CORES = 1,
  GIB = 2;
/** Minutes until it is deleted, and minutes without a command. Daytona keeps both, so it also ends when this server is gone. */
const MINUTES = 60,
  IDLE = 15;
/** List prices from daytona.com/pricing on 28 December 2026, dollars per hour. It cannot use more than its limits, and its disk is free. */
export const DOLLARS = CORES * 0.0706 + GIB * 0.0113;
/** List price of a volume, dollars for a GiB and month. */
const KEPT_DOLLARS = 0.08;
const MOST_SECONDS = 120,
  MOST_TEXT = 20_000,
  MOST_BYTES = 50_000_000;
const DAYTONA: Keyed = {
  id: 'daytona',
  name: 'Daytona',
  logo: 'daytona.png',
  keys: 'https://app.daytona.com/dashboard/keys',
  env: 'DAYTONA_API_KEY',
};

export const listSandboxes = (): Array<SearchProvider> => [
  {
    ...DAYTONA,
    about: 'A shell for each agent, away from this computer',
    price: `at most $${DOLLARS.toFixed(2)} an hour, $${KEPT_DOLLARS.toFixed(2)} per GB a month for kept records, $100 free to start`,
    connected: connectionOf(DAYTONA),
  },
];
const known = (id: string) => {
  if (id !== DAYTONA.id) {
    throw new Error('There is no such sandbox provider.');
  }
};
const ask = (key: string, url: string, method = 'GET', body?: unknown, seconds = 30, form?: FormData) =>
  fetch(url, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(body === undefined ? null : { 'content-type': 'application/json' }),
    },
    ...(form ? { body: form } : body === undefined ? null : { body: JSON.stringify(body) }),
    redirect: 'error',
    signal: AbortSignal.timeout(seconds * 1000),
  });
export async function connectSandbox(id: string, text: string): Promise<void> {
  known(id);
  await saveKey(DAYTONA, text, async (key) => (await ask(key, `${API}/api-keys/current`)).status);
}
export function disconnectSandbox(id: string): void {
  known(id);
  removeKey(DAYTONA.id);
}

function keyNow(): string {
  const key = keyFor(DAYTONA);
  if (!key) {
    throw new Error('Daytona is not connected. The person can connect it on the page Connectors.');
  }
  return key;
}

const createdShape = compile(obj({ id: str(), toolbox_proxy_url: str() }, open)),
  stateShape = compile(obj({ status: str() }, open));
const ranShape = compile(
  obj(
    {
      state: str(),
      exitCode: opt(nullable(num())),
      reason: opt(nullable(str())),
      logs: opt(nullable(obj({ frames: arr(obj({ data: str() }, open)) }, open))),
    },
    open,
  ),
);
async function answer<T>(response: Response, shape: Validator<T>): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      `Daytona: ${(anObject.check(body) ? stringIn(body, 'message') : undefined) ?? 'no reason given'} (${response.status})`,
    );
  }
  return read(shape, body, 'The answer of Daytona');
}

export type Sandbox = { id: string; url: string };
export async function openSandbox(more: JsonObject): Promise<Sandbox> {
  const key = keyNow();
  const { id, toolbox_proxy_url: url } = await answer(
    await ask(key, `${API}/sandboxes`, 'POST', {
      cpu: 0.5,
      cores_max: CORES,
      memory_mib: 1024,
      memory_max_mib: GIB * 1024,
      persistent: false,
      labels: { app: 'pta' },
      create_timeout_seconds: 120,
      lifecycle_policy: {
        timeout_seconds: MINUTES * 60,
        on_timeout: 'delete',
        idle_expiry_seconds: IDLE * 60,
        on_idle_timeout: 'delete',
      },
      ...more,
    }),
    createdShape,
  );
  try {
    // The key goes along to this address.
    if (!url.startsWith('https://')) {
      throw new Error('Daytona named an address that is not encrypted.');
    }
    const { status } = await answer(
      await ask(key, `${API}/sandboxes/${encodeURIComponent(id)}?wait=running&timeout_ms=60000`, 'GET', undefined, 70),
      stateShape,
    );
    if (status !== 'running') {
      throw new Error(`The sandbox did not start. Daytona says: ${status}.`);
    }
  } catch (error) {
    await ask(key, `${API}/sandboxes/${encodeURIComponent(id)}`, 'DELETE').catch(() => null);
    throw error;
  }
  return { id, url };
}
export async function isOpen({ id }: Sandbox): Promise<boolean> {
  const response = await ask(keyNow(), `${API}/sandboxes/${encodeURIComponent(id)}`);
  return response.status !== 404 && (await answer(response, stateShape)).status === 'running';
}
export async function runIn({ id, url }: Sandbox, command: string, seconds = 60): Promise<string> {
  const most = Math.min(Math.max(seconds, 1), MOST_SECONDS) * 1000;
  const { state, exitCode, reason, logs } = await answer(
    await ask(
      keyNow(),
      `${url}/${encodeURIComponent(id)}/processes?waitMs=${most + 2000}&logs=text`,
      'POST',
      { shellCommand: command, timeoutMs: most },
      most / 1000 + 15,
    ),
    ranShape,
  );
  const text = logs?.frames.map((f) => f.data).join('') ?? '',
    end =
      state !== 'terminal'
        ? 'Still running'
        : reason === 'timed_out'
          ? `Stopped after ${most / 1000} seconds`
          : `Exit code ${exitCode ?? 'unknown'}`;
  return `${end}\n${text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT / 2)}\n[... ${text.length - MOST_TEXT} characters left out ...]\n${text.slice(-MOST_TEXT / 2)}` : text}`;
}
/** A file as it is, without a model in between. */
export async function fileIn({ id, url }: Sandbox, path: string): Promise<string> {
  const response = await ask(
    keyNow(),
    `${url}/${encodeURIComponent(id)}/files/download?path=${encodeURIComponent(path)}`,
    'GET',
    undefined,
    MOST_SECONDS,
  );
  if (!response.ok) {
    await answer(response, anObject);
  }
  const parts: Array<Uint8Array> = [];
  let bytes = 0;
  for await (const part of response.body ?? []) {
    bytes += part.length;
    if (bytes > MOST_BYTES) {
      throw new Error(`The file is larger than ${MOST_BYTES / 1_000_000} MB. Write smaller ones.`);
    }
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}
export async function putFile({ id, url }: Sandbox, path: string, text: string): Promise<void> {
  const form = new FormData();
  form.append('file', new Blob([text]), 'file');
  const response = await ask(
    keyNow(),
    `${url}/${encodeURIComponent(id)}/files/upload?path=${encodeURIComponent(path)}`,
    'POST',
    undefined,
    MOST_SECONDS,
    form,
  );
  if (!response.ok) {
    await answer(response, anObject);
  }
}

// Volumes. A bucket one, because there every sandbox sees the same files at once.

const volumeShape = compile(obj({ id: str() }, open)),
  at = (id: string) => `${API}/volumes/${encodeURIComponent(id)}`;
export async function openVolume(name: string): Promise<string> {
  const key = keyNow(),
    made = await ask(key, `${API}/volumes`, 'POST', { name, type: 'bucket' });
  // Made before, and this server ended before it could note the id.
  return (await answer(made.status === 409 ? await ask(key, at(name)) : made, volumeShape)).id;
}
/** One that is gone already is as good as deleted. */
const gone = async (response: Response) => {
  if (!response.ok && response.status !== 404) {
    await answer(response, anObject);
  }
};
export async function deleteSandbox(id: string): Promise<void> {
  const url = `${API}/sandboxes/${encodeURIComponent(id)}`,
    there = await ask(keyNow(), url);
  if (there.status === 404 || (await answer(there, stateShape)).status === 'deleted') {
    return;
  }
  await gone(await ask(keyNow(), url, 'DELETE'));
}
export async function deleteVolume(id: string): Promise<void> {
  // It takes a few seconds until Daytona has let go of the sandboxes that had it.
  for (let turn = 0; turn < 10; turn++) {
    const response = await ask(keyNow(), at(id), 'DELETE');
    if (response.status !== 409) {
      return gone(response);
    }
    await new Promise((later) => {
      setTimeout(later, 2000);
    });
  }
  throw new Error('Daytona has not let go of the records of this project yet. Delete it again in a minute.');
}
