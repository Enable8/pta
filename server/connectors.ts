import { join } from 'node:path';
import { ROOT, readJson, readJsonl, toJsonl, write } from './files.ts';
import { SYSTEMS, connected, disconnect, getter, openSession } from './nango.ts';
import type { Found, Get, System } from './nango.ts';
import { connectorsShape, recordShape } from './shapes.ts';
import type { Connect, Connector, ConnectorPage, RecordRow } from './shapes.ts';
import { mine } from './who.ts';

const HOME = join(ROOT, 'connectors');
export const connectors: ReadonlyArray<Connector> = readJson(join(HOME, 'connectors.json'), connectorsShape) ?? [];
export async function listConnectors(): Promise<Array<ConnectorPage>> {
  const there = await connected();
  return connectors.map((c) => ({ ...c, asks: SYSTEMS[c.id]?.asks ?? [], added: there.some((t) => t.integration === SYSTEMS[c.id]?.integration) }));
}
function systemOf(id: string): System {
  const system = SYSTEMS[id];
  if (!system) { throw new Error(`Unknown system "${id}". There are: ${connectors.map((c) => c.id).join(', ')}.`); }
  return system;
}
/** The browser of the person does the rest, with the login window of the system. */
export const connect = async (id: string): Promise<Connect> => openSession(systemOf(id));
export const remove = async (id: string): Promise<void> => disconnect(systemOf(id).integration);
async function open(id: string): Promise<{ system: System; get: Get }> {
  const system = systemOf(id), connection = (await connected()).find((c) => c.integration === system.integration);
  if (!connection) { throw new Error(`The person has not added ${id}. They can add it on the page Connectors.`); }
  return { system, get: getter(system.integration, connection.id) };
}
/** What the agents have to know before they search it. */
export const hintOf = async (id: string): Promise<string> => { const { system, get } = await open(id); return system.hint(get); };

export interface Query { text?: string | undefined; where?: Record<string, string> | undefined }
/** The system looks for the words of `text`. Every field in `where` has to be equal, or hold the value when it is a list. */
export async function search(id: string, { text = '', where = {} }: Query): Promise<Found> {
  const { system, get } = await open(id), { rows, more } = await system.search(get, text, where);
  return { more, rows: rows.filter((row) => Object.entries(where).every(([field, value]) => { const has = row[field]; return Array.isArray(has) ? has.includes(value) : String(has ?? '') === value; })) };
}

/** Records that rows and tasks rest on. They are kept, so a source can still be read when it changes over there. */
const keptFile = (system: string) => mine('records', `${system}.jsonl`);
const kept = (system: string) => readJsonl(keptFile(system), recordShape);
/** Records in full, by their ids. Those that do not exist are left out. */
export async function full(system: string, ids: ReadonlyArray<string>): Promise<Map<string, RecordRow>> {
  systemOf(system);
  const known = new Map(kept(system).map((r) => [r.id, r])), found = new Map<string, RecordRow>();
  for (const id of ids) { const row = known.get(id); if (row) { found.set(id, row); } }
  const queue = [...new Set(ids)].filter((id) => !found.has(id));
  if (!queue.length) { return found; }
  const { system: it, get } = await open(system);
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try { found.set(id, await it.full(get, id)); } catch (error) { if (!/ answered with (404|422)/.test(String(error))) { queue.length = 0; throw error; } }
    }
  }));
  return found;
}
/** `system:id`, the way every row and task names where it came from. */
export async function find(sources: ReadonlyArray<string>): Promise<Map<string, RecordRow>> {
  const parts = sources.map((source) => { const at = source.indexOf(':'); return { system: source.slice(0, Math.max(at, 0)), id: source.slice(at + 1) }; }), found = new Map<string, RecordRow>();
  for (const [system, some] of Map.groupBy(parts.filter((p) => p.system), (p) => p.system)) { for (const [id, row] of await full(system, some.map((p) => p.id))) { found.set(`${system}:${id}`, row); } }
  return found;
}
export async function checkSources(sources: ReadonlyArray<string>): Promise<void> {
  const found = await find(sources), without = sources.filter((source) => !found.has(source));
  if (without.length) { throw new Error(`These records do not exist: ${without.slice(0, 5).join(', ')}. Name them as system:id.`); }
  for (const [system, some] of Map.groupBy(found, ([source]) => source.slice(0, source.indexOf(':')))) {
    const old = kept(system), ids = new Set(old.map((r) => r.id)), fresh = some.map(([, row]) => row).filter((r) => !ids.has(r.id));
    if (fresh.length) { write(keptFile(system), toJsonl([...old, ...fresh])); }
  }
}
