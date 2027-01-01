import { Client, SdkHttpError, StreamableHTTPClientTransport, UnauthorizedError } from '@modelcontextprotocol/client';
import { arr, bool, compile, nullable, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static } from '@earendil-works/pi-schema';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { checkAddress, checkHeader, fetchThere, headersWith } from './address.ts';
import { ROOT, freeName, readJson, writeJson } from './files.ts';
import { awaitLogin, beginLogin, login, renewLogin } from './mcp-login.ts';
import type { Login } from './mcp-login.ts';
import { connectionOf, disconnect, linkFor, openSession, worksStill } from './nango.ts';
import {
  anObject,
  connectorsShape,
  fieldAt,
  isObject,
  json,
  mcpEditShape,
  messageOf,
  open,
  read,
  stringIn,
} from './shapes.ts';
import type { Connector, JsonObject, JsonValue, McpLogin, McpServer } from './shapes.ts';
import { me, mine } from './who.ts';

/** The systems on the page Connectors. Each is the MCP server of its vendor, and is saved under the id it has here. */
export const connectors: ReadonlyArray<Connector> =
  readJson(join(ROOT, 'connectors', 'connectors.json'), connectorsShape) ?? [];

/** Servers of tools at a web address. What a server offers is kept, so an agent knows its tools without a connection. */
const FILE = () => mine('mcp.json');
const server = obj({
    id: str(),
    name: str(),
    url: str(),
    header: str(),
    key: opt(str()),
    login: opt(login),
    nango: opt(str()),
    ask: bool(),
    tools: arr(obj({ name: str(), description: str(), schema: json, reads: opt(bool()) }, open)),
    checked: nullable(str()),
    error: nullable(str()),
  }),
  storedShape = compile(arr(server));
export type Stored = Static<typeof server>;
export const servers = (): Array<Stored> => readJson(FILE(), storedShape) ?? [];
const jsonShape = compile(json);
const save = (all: Array<Stored>) => writeJson(FILE(), all, 0o600);
const find = (id: string): Stored => {
  const it = servers().find((s) => s.id === id);
  if (!it) {
    throw new Error('There is no such MCP server.');
  }
  return it;
};
const pageOf = ({ key, login: signed, nango, tools, ...it }: Stored): McpServer => ({
  ...it,
  keyed: Boolean(key),
  signed: Boolean(signed ?? nango),
  nango: nango !== undefined,
  tools: tools.map(({ name, description, schema, reads }) => ({ name, description, schema, reads: reads === true })),
});
export const listMcp = (): Array<McpServer> => servers().map(pageOf);

/** One connection for each person and server, opened when it is first needed. */
const clients = new Map<string, Promise<Client>>();
const nameOf = (id: string) => `${me()}/${id}`;
/** `id` only when it is saved: then its login can be renewed. */
type Place = Pick<Stored, 'name' | 'url' | 'header' | 'key' | 'login' | 'nango'> & { id?: string };
const renewing = new Map<string, Promise<void>>();
/** Calls at the same time share one renewal, because a server may accept the old token only once. */
function renew(id: string, used: string | undefined): Promise<void> {
  const name = nameOf(id),
    going = renewing.get(name),
    it = find(id);
  if (going) {
    return going;
  }
  if (!it.login || it.login.access !== used) {
    return Promise.resolve();
  }
  const old = it.login,
    work = (async () => {
      try {
        put(id, { login: await renewLogin(it.url, old), error: null });
      } catch (error) {
        put(id, { error: AGAIN });
        throw new Error(AGAIN, { cause: error });
      }
    })().finally(() => renewing.delete(name));
  renewing.set(name, work);
  return work;
}
function signedIn(id: string | undefined, first: Login) {
  let used: string | undefined;
  return {
    token: async () => {
      used = id === undefined ? first.access : find(id).login?.access;
      return used;
    },
    ...(id === undefined ? null : { onUnauthorized: () => renew(id, used) }),
  };
}
const throughOf = (id: string | undefined) => {
  const it = connectors.find((c) => c.id === id)?.nango;
  if (!it) {
    throw new Error('Nango does not know this system.');
  }
  return it;
};
/** A session at Nango ends after an hour. Its client goes a little earlier. */
const until = new Map<string, number>(),
  EARLY = 5 * 60_000;
async function connect({ id, url, header, key, login: signed, nango }: Place): Promise<Client> {
  if (nango !== undefined) {
    const { until: end, ...at } = await openSession(throughOf(id), nango);
    until.set(nameOf(id ?? ''), end - EARLY);
    return connect({ name: '', header: 'Authorization', ...at });
  }
  const client = new Client({ name: 'pta', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(
    new StreamableHTTPClientTransport(await checkAddress(url), {
      requestInit: { headers: headersWith(header, key) },
      ...(signed ? { authProvider: signedIn(id, signed) } : null),
      fetch: fetchThere,
    }),
    { timeout: 20_000 },
  );
  return client;
}
async function clientOf(it: Stored): Promise<Client> {
  const name = nameOf(it.id);
  if (it.nango !== undefined && clients.has(name) && (until.get(name) ?? Infinity) < Date.now()) {
    await drop(name);
  }
  const known = clients.get(name);
  if (known) {
    return known;
  }
  const opening = connect(it);
  clients.set(name, opening);
  opening.catch(() => clients.delete(name));
  return opening;
}
async function drop(name: string): Promise<void> {
  const it = clients.get(name);
  clients.delete(name);
  await (await it?.catch(() => undefined))?.close().catch(() => undefined);
}
export const closeMcp = async (): Promise<void> => {
  await Promise.all([...clients.keys()].map(drop));
};
const AGAIN = 'Sign in again.';
const refused = (error: unknown) =>
  error instanceof UnauthorizedError ||
  (error instanceof SdkHttpError && (error.status === 401 || error.status === 403));
const why = (error: unknown, it: Pick<Stored, 'key' | 'login' | 'nango'>) =>
  refused(error) && it.nango === undefined
    ? it.login
      ? AGAIN
      : it.key
        ? 'It does not accept the key.'
        : 'It needs a key.'
    : messageOf(error);

function inputOf(schema: JsonObject): JsonObject {
  const input = fieldAt(schema, 'properties.input'),
    named = stringIn(input, '$ref')?.split('/').at(-1),
    found = named === undefined ? input : fieldAt(schema, `definitions.${named}`);
  return isObject(found)
    ? { ...found, ...(schema['definitions'] === undefined ? null : { definitions: schema['definitions'] }) }
    : { type: 'object' };
}
async function toolsAt(it: Place): Promise<Stored['tools']> {
  const client = await connect(it).catch((error: unknown) => {
    throw new Error(`${it.name} could not be connected: ${why(error, it)}`, { cause: error });
  });
  try {
    const { tools } = await client.listTools(undefined, { timeout: 30_000 });
    // There they are called integration__tool and take what they need as `input`.
    if (it.nango !== undefined) {
      return tools.map((t) => ({
        name: t.name.slice(t.name.indexOf('__') + 2),
        description: t.description ?? '',
        schema: inputOf(read(anObject, t.inputSchema, `The tool ${t.name}`)),
        reads: throughOf(it.id).tools.some((n) => t.name.endsWith(`__${n}`)),
      }));
    }
    return tools.map((t) => ({
      name: t.name,
      description: t.description ?? t.title ?? '',
      schema: read(anObject, t.inputSchema, `The tool ${t.name}`),
      reads: t.annotations?.readOnlyHint === true,
    }));
  } finally {
    await client.close();
  }
}
const put = (id: string, change: Partial<Stored>): McpServer => {
  const it = { ...find(id), ...change };
  save(servers().map((s) => (s.id === id ? it : s)));
  return pageOf(it);
};
async function add(place: Place, ask: boolean, known: Connector | undefined): Promise<McpServer> {
  const tools = await toolsAt(place),
    all = servers();
  if (all.some((s) => s.id === known?.id)) {
    throw new Error(`${place.name} is added already.`);
  }
  const it: Stored = {
    ...place,
    id:
      known?.id ??
      freeName(
        place.name,
        [...all, ...connectors].map((s) => s.id),
        'server',
      ),
    ask,
    tools,
    checked: new Date().toISOString(),
    error: null,
  };
  save([...all, it]);
  return pageOf(it);
}
/** Somebody who signed in there before needs no new login. */
async function addThroughNango(known: Connector): Promise<{ server?: McpServer; login?: McpLogin }> {
  const through = throughOf(known.id);
  const ready = async () => {
    const it = await connectionOf(through);
    return it && !it.broken
      ? add(
          { id: known.id, name: known.name, url: 'https://nango.dev/', header: 'Authorization', nango: it.id },
          false,
          known,
        )
      : undefined;
  };
  const server = await ready();
  if (server) {
    return { server };
  }
  return {
    login: await awaitLogin(await linkFor(through, (await connectionOf(through))?.id), async () =>
      Boolean(await ready()),
    ),
  };
}
/** Saved only once it answered. A server that wants a login gets it first: `back` is where the browser returns to. */
export async function addMcp(body: unknown, back: string): Promise<{ server?: McpServer; login?: McpLogin }> {
  const edit = read(mcpEditShape, body, 'The server'),
    known = connectors.find((c) => c.id === edit.connector);
  if (edit.connector !== undefined && !known) {
    throw new Error('There is no such connector.');
  }
  if (known?.nango) {
    return addThroughNango(known);
  }
  const url = (await checkAddress(known?.url ?? edit.url?.trim() ?? '')).href,
    name = known?.name ?? (edit.name?.trim() || new URL(url).hostname),
    key = edit.key?.trim(),
    app = edit.client_id?.trim(),
    secret = edit.client_secret?.trim();
  // The systems of the directory only read, and the person chose them there. Of others we know nothing.
  const place = { name, url, header: checkHeader(edit.header ?? ''), ...(key ? { key } : null) },
    ask = edit.ask ?? !known;
  const signIn = () =>
    beginLogin(
      url,
      back,
      async (it) => {
        await add({ ...place, login: it }, ask, known);
      },
      {
        scopes: known?.scopes,
        client: app ? { client_id: app, ...(secret ? { client_secret: secret } : null) } : undefined,
      },
    );
  // Some servers show their tools to everybody and want the login only for a call.
  if (app) {
    return { login: await signIn() };
  }
  try {
    return { server: await add(place, ask, known) };
  } catch (error) {
    if (key || !(error instanceof Error) || !refused(error.cause)) {
      throw error;
    }
    // Without a login that works from here, a key is the only way.
    return {
      login: await signIn().catch((error_: unknown) => {
        throw new Error(`${name} needs a key. It offers no login that works from here.`, { cause: error_ });
      }),
    };
  }
}
export async function signInAgain(id: string, back: string): Promise<{ login: McpLogin }> {
  const { url, login: was, nango } = find(id);
  if (nango !== undefined) {
    const through = throughOf(id);
    return {
      login: await awaitLogin(await linkFor(through, (await connectionOf(through))?.id), async () => {
        const it = await connectionOf(through);
        return it !== undefined && !it.broken && (put(id, { nango: it.id }), await refreshMcp(id)).error === null;
      }),
    };
  }
  const known = connectors.find((c) => c.id === id);
  return {
    login: await beginLogin(
      url,
      back,
      async (it) => {
        put(id, { login: it });
        await refreshMcp(id);
      },
      { scopes: known?.scopes, client: was?.own ? was.client : undefined },
    ),
  };
}
export async function editMcp(id: string, body: unknown): Promise<McpServer> {
  const edit = read(mcpEditShape, body, 'The server'),
    { key: was, login: signed, ...old } = find(id),
    key = edit.key === undefined ? was : edit.key.trim();
  const next: Stored = {
    ...old,
    name: edit.name?.trim() || old.name,
    ask: edit.ask ?? old.ask,
    header: edit.header === undefined ? old.header : checkHeader(edit.header),
    url: edit.url === undefined ? old.url : (await checkAddress(edit.url.trim())).href,
    ...(key ? { key } : signed ? { login: signed } : null),
  };
  if (next.login && next.url !== old.url) {
    throw new Error('The login counts only for this address. Add the other one as a new server.');
  }
  // A key belongs to the server it was given for.
  if (new URL(next.url).origin !== new URL(old.url).origin && edit.key === undefined && was) {
    throw new Error('This is another server. Give its key too.');
  }
  if (next.url !== old.url || next.header !== old.header || key !== was) {
    Object.assign(next, { tools: await toolsAt(next), checked: new Date().toISOString(), error: null });
    await drop(nameOf(id));
  }
  save(servers().map((s) => (s.id === id ? next : s)));
  return pageOf(next);
}
/** Nango knows whether a login still works. Its tools are listed either way. */
async function signedThere(id: string, connection: string): Promise<void> {
  if (!(await worksStill(throughOf(id), connection))) {
    throw new Error(AGAIN);
  }
}
export async function refreshMcp(id: string): Promise<McpServer> {
  const it = find(id),
    checked = new Date().toISOString();
  await drop(nameOf(id));
  try {
    if (it.nango !== undefined) {
      await signedThere(id, it.nango);
    }
    return put(id, { tools: await toolsAt(it), checked, error: null });
  } catch (error) {
    return put(id, { checked, error: messageOf(error) });
  }
}
export async function removeMcp(id: string): Promise<void> {
  const { nango } = find(id);
  if (nango !== undefined && (await connectionOf(throughOf(id)))?.id === nango) {
    await disconnect(throughOf(id), nango);
  }
  save(servers().filter((s) => s.id !== id));
  await drop(nameOf(id));
}

/** The names under which the agents call the tools of all servers. Only what a server marks as reading: agents change nothing over there. */
export function toolNames(
  all: ReadonlyArray<Stored>,
): Array<{ server: Stored; tool: Stored['tools'][number]; name: string }> {
  const taken = new Set<string>();
  return all.flatMap((it) =>
    it.tools
      .filter((t) => t.reads)
      .map((tool) => {
        const base = `mcp__${it.id}__${tool.name.replaceAll(/[^\w-]/g, '_')}`;
        let name = base.slice(0, 64);
        for (let n = 2; taken.has(name); n++) {
          name = `${base.slice(0, 60)}_${n}`;
        }
        taken.add(name);
        return { server: it, tool, name };
      }),
  );
}
/** Systems count calls by the minute. When one says it is too much, all calls to it wait, and then try again. */
const AT_ONCE = 8,
  WAITS = [5, 10, 20, 40].map((s) => s * Number(process.env['WAIT_MS'] ?? 1000));
const lanes = new Map<string, { free: number; queue: Array<() => void>; until: number }>();
const tooMuch = (text: string) => /too.many.request|rate.?limit|quota exceeded|resource.exhausted/i.test(text);
type Answer = Awaited<ReturnType<Client['callTool']>>;
const textOf = (it: Answer) =>
  it.content
    .map((c) =>
      c.type === 'text'
        ? c.text
        : c.type === 'resource' && 'text' in c.resource
          ? c.resource.text
          : `[${c.type}, not shown]`,
    )
    .join('\n');
async function patiently(name: string, signal: AbortSignal | undefined, ask: () => Promise<Answer>): Promise<Answer> {
  const lane = lanes.get(name) ?? { free: AT_ONCE, queue: [], until: 0 };
  lanes.set(name, lane);
  if (lane.free > 0) {
    lane.free--;
  } else {
    await new Promise<void>((go) => {
      lane.queue.push(go);
    });
  }
  try {
    for (let n = 0; ; n++) {
      signal?.throwIfAborted();
      while (lane.until > Date.now()) {
        await sleep(lane.until - Date.now(), undefined, { signal });
      }
      const wait = WAITS[n];
      try {
        const it = await ask();
        if (wait === undefined || !it.isError || !tooMuch(textOf(it))) {
          return it;
        }
      } catch (error) {
        if (wait === undefined || !(error instanceof SdkHttpError && error.status === 429)) {
          throw error;
        }
      }
      lane.until = Math.max(lane.until, Date.now() + wait);
    }
  } finally {
    const next = lane.queue.shift();
    if (next) {
      next();
    } else {
      lane.free++;
    }
  }
}
/** `data`: the answer as JSON, when it is JSON. Many servers send that as text. */
export async function resultOf(
  id: string,
  tool: string,
  args: JsonObject,
  signal: AbortSignal | undefined,
): Promise<{ text: string; data: JsonValue | undefined }> {
  const it = servers().find((s) => s.id === id);
  if (!it) {
    throw new Error(`The person has not added "${id}". They can add it on the page Connectors.`);
  }
  if (!it.tools.some((t) => t.name === tool && t.reads)) {
    throw new Error(
      `${it.name} has no reading tool "${tool}". There are: ${it.tools
        .filter((t) => t.reads)
        .map((t) => t.name)
        .join(', ')}.`,
    );
  }
  let result: Answer;
  try {
    result = await patiently(nameOf(id), signal, async () =>
      (await clientOf(it)).callTool(
        it.nango === undefined
          ? { name: tool, arguments: args }
          : {
              name: `${throughOf(id).integration}__${tool}`,
              arguments: { input: args, goal: 'Read records for a dataset', intent: 'Read records' },
            },
        { timeout: 120_000, ...(signal ? { signal } : null) },
      ),
    );
  } catch (error) {
    if (error instanceof SdkHttpError && error.status === 429) {
      throw new Error(`${it.name}: too many calls. Wait a minute, then go on.`, { cause: error });
    }
    // The next call connects again. This one is not repeated: it may have done its work.
    await drop(nameOf(id));
    throw new Error(`${it.name}: ${why(error, it)}`, { cause: error });
  }
  const text =
    textOf(result) ||
    (result.structuredContent === undefined ? 'It gave no text.' : JSON.stringify(result.structuredContent));
  if (result.isError && it.nango !== undefined && !tooMuch(text)) {
    await signedThere(id, it.nango).catch((error: unknown) => {
      put(id, { error: messageOf(error) });
      throw new Error(`${it.name}: ${messageOf(error)}`, { cause: error });
    });
  }
  if (result.isError) {
    throw new Error(text.slice(0, 5000));
  }
  if (it.error !== null) {
    put(id, { error: null });
  }
  let data: unknown = result.structuredContent;
  try {
    data = JSON.parse(text);
  } catch {
    /* Then it is text. */
  }
  return { text, data: anObject.check(data) || Array.isArray(data) ? read(jsonShape, data, 'The answer') : undefined };
}
