import { join } from 'node:path';
import { arr, compile, nullable, obj, opt, str } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { ROOT, readJson, readMarkdown, writeJson } from './files.ts';
import { missing } from './mac.ts';
import { awaitLogin } from './mcp-login.ts';
import { open, read, texts } from './shapes.ts';
import type { About, McpLogin, Provider as ProviderPage } from './shapes.ts';
import { LOGIN, mine } from './who.ts';

/** Where models can be trained. Connecting means: the provider itself accepted the key. */
export interface Keyed {
  id: string;
  name: string;
  logo: string;
  keys: string;
  env: string;
}
/** `signIn`: the person can also approve in the browser, and the provider hands the key over itself. */
interface Provider extends Keyed {
  check: string;
  header: 'bearer' | 'x-api-key';
  signIn?: true;
}
const PROVIDERS: ReadonlyArray<Provider> = [
  {
    id: 'prime',
    name: 'Prime Intellect',
    logo: 'prime.jpg',
    keys: 'https://app.primeintellect.ai/dashboard/tokens',
    env: 'PRIME_API_KEY',
    check: 'https://api.primeintellect.ai/api/v1/user/whoami',
    header: 'bearer',
  },
  {
    id: 'fireworks',
    name: 'Fireworks',
    logo: 'fireworks.svg',
    keys: 'https://app.fireworks.ai/settings/users/api-keys',
    env: 'FIREWORKS_API_KEY',
    check: 'https://api.fireworks.ai/v1/accounts',
    header: 'bearer',
  },
  {
    id: 'together',
    name: 'Together AI',
    logo: 'together.svg',
    keys: 'https://api.together.ai/settings/api-keys',
    env: 'TOGETHER_API_KEY',
    check: 'https://api.together.ai/v1/models',
    header: 'bearer',
  },
  {
    id: 'runpod',
    name: 'RunPod',
    logo: 'runpod.png',
    keys: 'https://console.runpod.io/user/settings',
    env: 'RUNPOD_API_KEY',
    check: 'https://api.runpod.io/v2/account',
    header: 'bearer',
    signIn: true,
  },
  {
    id: 'tinker',
    name: 'Tinker',
    logo: 'tinker.png',
    keys: 'https://tinker-console.thinkingmachines.ai/keys',
    env: 'TINKER_API_KEY',
    check: 'https://tinker.thinkingmachines.dev/services/tinker-prod/api/v1/get_server_capabilities',
    header: 'x-api-key',
  },
];
const FILE = () => mine('provider-keys.json');
const stored = (): Record<string, string> => readJson(FILE(), texts) ?? {};
const save = (keys: Record<string, string>) => writeJson(FILE(), keys, 0o600);
const find = (id: string): Provider => {
  const it = PROVIDERS.find((p) => p.id === id);
  if (!it) {
    throw new Error('There is no such provider.');
  }
  return it;
};
/** A key in the environment is that of the owner, so nobody who signs in may spend from it. */
const fromEnv = (env: string): string | null => (LOGIN ? null : process.env[env] || null);
type Place = Pick<Keyed, 'id' | 'env'>;
export const keyFor = ({ id, env }: Place): string | null => stored()[id] ?? fromEnv(env);
export const connectionOf = ({ id, env }: Place) =>
  stored()[id] ? ('key' as const) : fromEnv(env) ? ('env' as const) : null;
export const keyOf = (id: string): string | null => keyFor(find(id));

/** What a provider can train, and how: the facts on top of its file in `providers/`, and the models below. */
export const IDS = ['local', ...PROVIDERS.map((p) => p.id)];
export const about = (id: string): About => readMarkdown(join(ROOT, 'providers', `${id}.md`));

/** The key itself never goes to the page. */
export const listProviders = (): Array<ProviderPage> =>
  PROVIDERS.map(({ id, name, logo, keys, env, signIn }) => ({
    id,
    name,
    logo,
    keys,
    env,
    signIn: signIn === true,
    about: about(id),
    connected: connectionOf({ id, env }),
  }));

/** This computer. It needs no key, so there is nothing to connect. */
export const local = () => ({ about: about('local'), missing: missing() });

/** `ask` sends the provider something that costs nothing, and says with which status it answered. */
export async function saveKey(it: Keyed, text: string, ask: (key: string) => Promise<number>): Promise<void> {
  const key = text.trim();
  if (!/^[\u0021-\u007e]+$/.test(key)) {
    throw new Error('Paste the whole key, without spaces.');
  }
  let status: number;
  try {
    status = await ask(key);
  } catch {
    throw new Error(`${it.name} could not be reached. The key was not saved.`);
  }
  if (status === 401) {
    throw new Error(`${it.name} does not accept this key.`);
  }
  if (status === 403) {
    throw new Error(`${it.name} knows this key, but it lacks the rights to read the account.`);
  }
  if (status !== 200) {
    throw new Error(`${it.name} answered with ${status}. The key was not saved.`);
  }
  save({ ...stored(), [it.id]: key });
}
export function removeKey(id: string): void {
  const { [id]: _, ...rest } = stored();
  save(rest);
}
export async function connect(id: string, text: string): Promise<void> {
  const it = find(id);
  await saveKey(
    it,
    text,
    async (key) =>
      (
        await fetch(it.check, {
          headers: it.header === 'bearer' ? { authorization: `Bearer ${key}` } : { 'x-api-key': key },
          redirect: 'error',
          signal: AbortSignal.timeout(15_000),
        })
      ).status,
  );
}
export const disconnect = (id: string): void => removeKey(find(id).id);

// Signing in at RunPod in the browser, the way its own `flash login` does: a request is made, the person approves it on RunPod's page, and RunPod hands the key over once.

const RUNPOD = 'https://api.runpod.io/graphql',
  APPROVE = 'https://console.runpod.io/flash/login?request=';
const startedShape = compile(obj({ data: obj({ createFlashAuthRequest: obj({ id: str() }, open) }, open) }, open));
const askedShape = compile(
  obj(
    { data: obj({ flashAuthRequestStatus: obj({ status: str(), apiKey: opt(nullable(str())) }, open) }, open) },
    open,
  ),
);
const refusedShape = compile(obj({ errors: arr(obj({ message: str() }, open), { minItems: 1 }) }, open));
/** Null when RunPod has no answer now: no network, too many questions, or a fault of its own. */
async function runpod<T>(
  shape: Validator<T>,
  query: string,
  variables: Record<string, string> = {},
): Promise<T | null> {
  const response = await fetch(RUNPOD, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!response || response.status === 429 || response.status >= 500) {
    return null;
  }
  const body: unknown = await response.json().catch(() => null);
  if (refusedShape.check(body)) {
    throw new Error(`RunPod: ${body.errors[0]?.message ?? 'no reason given'}`);
  }
  return read(shape, body, 'The answer of RunPod');
}
/** Where the person approves, and the state that the page asks about (`loginState`). The request stays here, because whoever has it gets the key. */
export async function signIn(id: string): Promise<{ login: McpLogin }> {
  const it = find(id);
  if (!it.signIn) {
    throw new Error(`${it.name} has no sign-in in the browser. Paste a key.`);
  }
  const started = await runpod(startedShape, 'mutation { createFlashAuthRequest { id } }');
  if (!started) {
    throw new Error(`${it.name} could not be reached.`);
  }
  const request = started.data.createFlashAuthRequest.id;
  return {
    login: await awaitLogin(APPROVE + encodeURIComponent(request), async () => {
      const asked = await runpod(
        askedShape,
        'query($id: String!) { flashAuthRequestStatus(flashAuthRequestId: $id) { status apiKey } }',
        { id: request },
      );
      // Without an answer the page asks again, until this server forgets the sign-in.
      if (!asked) {
        return false;
      }
      const { status, apiKey } = asked.data.flashAuthRequestStatus;
      // RunPod made this key itself, so it is saved without asking again.
      if (apiKey && (status === 'APPROVED' || status === 'CONSUMED')) {
        save({ ...stored(), [it.id]: apiKey });
        return true;
      }
      if (status === 'DENIED') {
        throw new Error(`The sign-in was refused at ${it.name}.`);
      }
      if (status === 'EXPIRED' || status === 'CONSUMED') {
        throw new Error(`The sign-in at ${it.name} ran out. Start it again.`);
      }
      return false;
    }),
  };
}
