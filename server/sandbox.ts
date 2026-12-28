import { compile, num, arr, nullable, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { connectionOf, keyFor, removeKey, saveKey } from './providers.ts';
import type { Keyed } from './providers.ts';
import { anObject, open, read, stringIn } from './shapes.ts';
import type { SearchProvider } from './shapes.ts';

/** A computer at Daytona where one agent can run commands. Nothing of this computer is on it: no files, no keys, no records. */
const API = 'https://api.daytona.com', CORES = 1, GIB = 2;
/** Minutes until it is deleted, and minutes without a command. Daytona keeps both, so it also ends when this server is gone. */
const MINUTES = 60, IDLE = 15;
/** List prices from daytona.com/pricing on 28 December 2026, dollars per hour. It cannot use more than its limits, and its disk is free. */
const DOLLARS = CORES * 0.0706 + GIB * 0.0113;
const MOST_SECONDS = 120, MOST_TEXT = 20_000, MOST_BYTES = 50_000_000;
const DAYTONA: Keyed = { id: 'daytona', name: 'Daytona', logo: 'daytona.png', keys: 'https://app.daytona.com/dashboard/keys', env: 'DAYTONA_API_KEY' };

export const listSandboxes = (): Array<SearchProvider> => [{ ...DAYTONA, about: 'A shell for each agent, away from this computer', price: `at most $${DOLLARS.toFixed(2)} an hour, $100 free to start`, connected: connectionOf(DAYTONA) }];
const known = (id: string) => { if (id !== DAYTONA.id) { throw new Error('There is no such sandbox provider.'); } };
const ask = (key: string, url: string, method = 'GET', body?: unknown, seconds = 30) => fetch(url, { method, headers: { authorization: `Bearer ${key}`, ...(body === undefined ? null : { 'content-type': 'application/json' }) }, ...(body === undefined ? null : { body: JSON.stringify(body) }), redirect: 'error', signal: AbortSignal.timeout(seconds * 1000) });
export async function connectSandbox(id: string, text: string): Promise<void> { known(id); await saveKey(DAYTONA, text, async (key) => (await ask(key, `${API}/api-keys/current`)).status); }
export function disconnectSandbox(id: string): void { known(id); removeKey(DAYTONA.id); }

function keyNow(): string {
  const key = keyFor(DAYTONA);
  if (!key) { throw new Error('Daytona is not connected. The person can connect it on the page Sandboxes.'); }
  return key;
}
export function sandboxQuestion(command: string): string {
  keyNow();
  return `Open a sandbox at Daytona for this agent? It costs at most about $${DOLLARS.toFixed(2)} at list prices and is deleted after ${MINUTES} minutes, or after ${IDLE} without a command. It can run commands there without asking again, and the sandbox can reach the internet. The first command: ${command}`;
}

const createdShape = compile(obj({ id: str(), toolbox_proxy_url: str() }, open)), stateShape = compile(obj({ status: str() }, open));
const ranShape = compile(obj({ state: str(), exitCode: opt(nullable(num())), reason: opt(nullable(str())), logs: opt(nullable(obj({ frames: arr(obj({ data: str() }, open)) }, open))) }, open));
async function answer<T>(response: Response, shape: Validator<T>): Promise<T> {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) { throw new Error(`Daytona: ${(anObject.check(body) ? stringIn(body, 'message') : undefined) ?? 'no reason given'} (${response.status})`); }
  return read(shape, body, 'The answer of Daytona');
}

export type Sandbox = { id: string; url: string };
export async function openSandbox(): Promise<Sandbox> {
  const key = keyNow();
  const { id, toolbox_proxy_url: url } = await answer(await ask(key, `${API}/sandboxes`, 'POST', {
    cpu: 0.5, cores_max: CORES, memory_mib: 1024, memory_max_mib: GIB * 1024, persistent: false, labels: { app: 'groundwork' }, create_timeout_seconds: 120,
    lifecycle_policy: { timeout_seconds: MINUTES * 60, on_timeout: 'delete', idle_expiry_seconds: IDLE * 60, on_idle_timeout: 'delete' },
  }), createdShape);
  try {
    // The key goes along to this address.
    if (!url.startsWith('https://')) { throw new Error('Daytona named an address that is not encrypted.'); }
    const { status } = await answer(await ask(key, `${API}/sandboxes/${encodeURIComponent(id)}?wait=running&timeout_ms=60000`, 'GET', undefined, 70), stateShape);
    if (status !== 'running') { throw new Error(`The sandbox did not start. Daytona says: ${status}.`); }
  } catch (error) { await ask(key, `${API}/sandboxes/${encodeURIComponent(id)}`, 'DELETE').catch(() => null); throw error; }
  return { id, url };
}
export async function isOpen({ id }: Sandbox): Promise<boolean> {
  const response = await ask(keyNow(), `${API}/sandboxes/${encodeURIComponent(id)}`);
  return response.status !== 404 && (await answer(response, stateShape)).status === 'running';
}
export async function runIn({ id, url }: Sandbox, command: string, seconds = 60): Promise<string> {
  const most = Math.min(Math.max(seconds, 1), MOST_SECONDS) * 1000;
  const { state, exitCode, reason, logs } = await answer(await ask(keyNow(), `${url}/${encodeURIComponent(id)}/processes?waitMs=${most + 2000}&logs=text`, 'POST', { shellCommand: command, timeoutMs: most }, most / 1000 + 15), ranShape);
  const text = logs?.frames.map((f) => f.data).join('') ?? '', end = state !== 'terminal' ? 'Still running' : reason === 'timed_out' ? `Stopped after ${most / 1000} seconds` : `Exit code ${exitCode ?? 'unknown'}`;
  return `${end}\n${text.length > MOST_TEXT ? `${text.slice(0, MOST_TEXT / 2)}\n[... ${text.length - MOST_TEXT} characters left out ...]\n${text.slice(-MOST_TEXT / 2)}` : text}`;
}
/** A file as it is, without a model in between. */
export async function fileIn({ id, url }: Sandbox, path: string): Promise<string> {
  const response = await ask(keyNow(), `${url}/${encodeURIComponent(id)}/files/download?path=${encodeURIComponent(path)}`, 'GET', undefined, MOST_SECONDS);
  if (!response.ok) { await answer(response, anObject); }
  const parts: Array<Uint8Array> = [];
  let bytes = 0;
  for await (const part of response.body ?? []) {
    bytes += part.length;
    if (bytes > MOST_BYTES) { throw new Error(`The file is larger than ${MOST_BYTES / 1_000_000} MB. Write smaller ones.`); }
    parts.push(part);
  }
  return Buffer.concat(parts).toString('utf8');
}
