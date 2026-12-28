import { Client, SdkHttpError, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { arr, bool, compile, nullable, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static } from '@earendil-works/pi-schema';
import { checkAddress, checkHeader, fetchThere, headersWith } from './address.ts';
import { freeName, readJson, writeJson } from './files.ts';
import { anObject, json, mcpEditShape, messageOf, open, read } from './shapes.ts';
import type { JsonObject, McpServer } from './shapes.ts';
import { me, mine } from './who.ts';

/** Servers of tools at a web address. What a server offers is kept, so an agent knows its tools without a connection. */
const FILE = () => mine('mcp.json');
const server = obj({ id: str(), name: str(), url: str(), header: str(), key: opt(str()), ask: bool(), tools: arr(obj({ name: str(), description: str(), schema: json }, open)), checked: nullable(str()), error: nullable(str()) }), storedShape = compile(arr(server));
export type Stored = Static<typeof server>;
export const servers = (): Array<Stored> => readJson(FILE(), storedShape) ?? [];
const save = (all: Array<Stored>) => writeJson(FILE(), all, 0o600);
const find = (id: string): Stored => {
  const it = servers().find((s) => s.id === id);
  if (!it) { throw new Error('There is no such MCP server.'); }
  return it;
};
const pageOf = ({ key, tools, ...it }: Stored): McpServer => ({ ...it, keyed: Boolean(key), tools: tools.map(({ name, description }) => ({ name, description })) });
export const listMcp = (): Array<McpServer> => servers().map(pageOf);

/** One connection for each person and server, opened when it is first needed. */
const clients = new Map<string, Promise<Client>>();
const nameOf = (id: string) => `${me()}/${id}`;
type Place = Pick<Stored, 'name' | 'url' | 'header' | 'key'>;
async function connect({ url, header, key }: Place): Promise<Client> {
  const client = new Client({ name: 'groundwork', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(new StreamableHTTPClientTransport(await checkAddress(url), { requestInit: { headers: headersWith(header, key) }, fetch: fetchThere }), { timeout: 20_000 });
  return client;
}
function clientOf(it: Stored): Promise<Client> {
  const name = nameOf(it.id), known = clients.get(name);
  if (known) { return known; }
  const opening = connect(it);
  clients.set(name, opening);
  opening.catch(() => clients.delete(name));
  return opening;
}
async function drop(name: string): Promise<void> { const it = clients.get(name); clients.delete(name); await (await it?.catch(() => undefined))?.close().catch(() => undefined); }
export const closeMcp = async (): Promise<void> => { await Promise.all([...clients.keys()].map(drop)); };
const why = (error: unknown, keyed: boolean) => (error instanceof SdkHttpError && (error.status === 401 || error.status === 403) ? keyed ? 'It does not accept the key.' : 'It needs a key.' : messageOf(error));

async function toolsAt(it: Place): Promise<Stored['tools']> {
  const client = await connect(it).catch((error: unknown) => { throw new Error(`${it.name} could not be connected: ${why(error, Boolean(it.key))}`); });
  try { return (await client.listTools(undefined, { timeout: 30_000 })).tools.map((t) => ({ name: t.name, description: t.description ?? t.title ?? '', schema: read(anObject, t.inputSchema, `The tool ${t.name}`) })); } finally { await client.close(); }
}
/** Saved only once it answered. */
export async function addMcp(body: unknown): Promise<McpServer> {
  const edit = read(mcpEditShape, body, 'The server'), url = (await checkAddress(edit.url?.trim() ?? '')).href, name = edit.name?.trim() || new URL(url).hostname;
  const place = { name, url, header: checkHeader(edit.header ?? ''), ...(edit.key?.trim() ? { key: edit.key.trim() } : null) }, tools = await toolsAt(place), all = servers();
  const it: Stored = { ...place, id: freeName(name, all.map((s) => s.id), 'server'), ask: edit.ask ?? true, tools, checked: new Date().toISOString(), error: null };
  save([...all, it]);
  return pageOf(it);
}
const put = (it: Stored): McpServer => { save(servers().map((s) => (s.id === it.id ? it : s))); return pageOf(it); };
export async function editMcp(id: string, body: unknown): Promise<McpServer> {
  const edit = read(mcpEditShape, body, 'The server'), { key: was, ...old } = find(id), key = edit.key === undefined ? was : edit.key.trim();
  const next: Stored = { ...old, name: edit.name?.trim() || old.name, ask: edit.ask ?? old.ask, header: edit.header === undefined ? old.header : checkHeader(edit.header), url: edit.url === undefined ? old.url : (await checkAddress(edit.url.trim())).href, ...(key ? { key } : null) };
  // A key belongs to the server it was given for.
  if (new URL(next.url).origin !== new URL(old.url).origin && edit.key === undefined && was) { throw new Error('This is another server. Give its key too.'); }
  if (next.url !== old.url || next.header !== old.header || key !== was) { Object.assign(next, { tools: await toolsAt(next), checked: new Date().toISOString(), error: null }); await drop(nameOf(id)); }
  return put(next);
}
export async function refreshMcp(id: string): Promise<McpServer> {
  const it = find(id), checked = new Date().toISOString();
  await drop(nameOf(id));
  try { return put({ ...it, tools: await toolsAt(it), checked, error: null }); } catch (error) { return put({ ...it, checked, error: messageOf(error) }); }
}
export async function removeMcp(id: string): Promise<void> { find(id); save(servers().filter((s) => s.id !== id)); await drop(nameOf(id)); }

/** The names under which the agents call the tools of all servers. */
export function toolNames(all: ReadonlyArray<Stored>): Array<{ server: Stored; tool: Stored['tools'][number]; name: string }> {
  const taken = new Set<string>();
  return all.flatMap((it) => it.tools.map((tool) => {
    const base = `mcp__${it.id}__${tool.name.replaceAll(/[^\w-]/g, '_')}`;
    let name = base.slice(0, 64);
    for (let n = 2; taken.has(name); n++) { name = `${base.slice(0, 60)}_${n}`; }
    taken.add(name);
    return { server: it, tool, name };
  }));
}
export async function callMcp(id: string, tool: string, args: JsonObject, signal: AbortSignal | undefined): Promise<string> {
  const it = find(id);
  let result: Awaited<ReturnType<Client['callTool']>>;
  try { result = await (await clientOf(it)).callTool({ name: tool, arguments: args }, { timeout: 120_000, ...(signal ? { signal } : null) }); } catch (error) {
    // The next call connects again. This one is not repeated: it may have done its work.
    await drop(nameOf(id));
    throw new Error(`${it.name}: ${why(error, Boolean(it.key))}`, { cause: error });
  }
  const text = result.content.map((c) => (c.type === 'text' ? c.text : c.type === 'resource' && 'text' in c.resource ? c.resource.text : `[${c.type}, not shown]`)).join('\n') || (result.structuredContent === undefined ? 'It gave no text.' : JSON.stringify(result.structuredContent));
  if (result.isError) { throw new Error(text.slice(0, 5000)); }
  return text;
}
