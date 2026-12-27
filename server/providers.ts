import { join } from 'node:path';
import { DATA, ROOT, readJson, readMarkdown, writeJson } from './files.ts';
import { missing } from './mac.ts';
import { texts } from './shapes.ts';
import type { About, Provider as ProviderPage } from './shapes.ts';

/** Where models can be trained. Connecting means: the provider itself accepted the key. */
interface Provider { id: string; name: string; logo: string; keys: string; env: string; check: string; header: 'bearer' | 'x-api-key' }
const PROVIDERS: ReadonlyArray<Provider> = [
  { id: 'prime', name: 'Prime Intellect', logo: 'prime.jpg', keys: 'https://app.primeintellect.ai/dashboard/tokens', env: 'PRIME_API_KEY', check: 'https://api.primeintellect.ai/api/v1/user/whoami', header: 'bearer' },
  { id: 'fireworks', name: 'Fireworks', logo: 'fireworks.svg', keys: 'https://app.fireworks.ai/settings/users/api-keys', env: 'FIREWORKS_API_KEY', check: 'https://api.fireworks.ai/v1/accounts', header: 'bearer' },
  { id: 'together', name: 'Together AI', logo: 'together.svg', keys: 'https://api.together.ai/settings/api-keys', env: 'TOGETHER_API_KEY', check: 'https://api.together.ai/v1/models', header: 'bearer' },
  { id: 'tinker', name: 'Tinker', logo: 'tinker.png', keys: 'https://tinker-console.thinkingmachines.ai/keys', env: 'TINKER_API_KEY', check: 'https://tinker.thinkingmachines.dev/services/tinker-prod/api/v1/get_server_capabilities', header: 'x-api-key' },
];
const FILE = join(DATA, 'provider-keys.json');
const stored = (): Record<string, string> => readJson(FILE, texts) ?? {};
const save = (keys: Record<string, string>) => writeJson(FILE, keys, 0o600);
const find = (id: string): Provider => {
  const it = PROVIDERS.find((p) => p.id === id);
  if (!it) { throw new Error('There is no such provider.'); }
  return it;
};
export const keyOf = (id: string): string | null => stored()[id] ?? (process.env[find(id).env] || null);

/** What a provider can train, and how: the facts on top of its file in `providers/`, and the models below. */
export const IDS = ['local', ...PROVIDERS.map((p) => p.id)];
export const about = (id: string): About => readMarkdown(join(ROOT, 'providers', `${id}.md`));

/** The key itself never goes to the page. */
export const listProviders = (): Array<ProviderPage> => PROVIDERS.map(({ id, name, logo, keys, env }) => ({ id, name, logo, keys, env, about: about(id), connected: stored()[id] ? 'key' as const : process.env[env] ? 'env' as const : null }));

/** This computer. It needs no key, so there is nothing to connect. */
export const local = () => ({ about: about('local'), missing: missing() });

export async function connect(id: string, text: string): Promise<void> {
  const it = find(id), key = text.trim();
  if (!/^[\u0021-\u007e]+$/.test(key)) { throw new Error('Paste the whole key, without spaces.'); }
  let status: number;
  try { status = (await fetch(it.check, { headers: it.header === 'bearer' ? { authorization: `Bearer ${key}` } : { 'x-api-key': key }, redirect: 'error', signal: AbortSignal.timeout(15_000) })).status; } catch { throw new Error(`${it.name} could not be reached. The key was not saved.`); }
  if (status === 401) { throw new Error(`${it.name} does not accept this key.`); }
  if (status === 403) { throw new Error(`${it.name} knows this key, but it lacks the rights to read the account.`); }
  if (status !== 200) { throw new Error(`${it.name} answered with ${status}. The key was not saved.`); }
  save({ ...stored(), [id]: key });
}
export function disconnect(id: string): void {
  const { [find(id).id]: _, ...rest } = stored();
  save(rest);
}
