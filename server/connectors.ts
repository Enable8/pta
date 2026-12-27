import { join } from 'node:path';
import { DATA, ROOT, readJson, readJsonl, writeJson } from './files.ts';
import { connectorsShape, recordShape, strings } from './shapes.ts';
import type { Connector, ConnectorPage, RecordRow } from './shapes.ts';

const HOME = join(ROOT, 'connectors');
export const connectors: ReadonlyArray<Connector> = readJson(join(HOME, 'connectors.json'), connectorsShape) ?? [];
/** What the person took away. Everything else the agents may read. */
const REMOVED = join(DATA, 'removed-connectors.json');
const removed = () => readJson(REMOVED, strings) ?? [];
export const listConnectors = (): Array<ConnectorPage> => { const gone = removed(); return connectors.map((c) => ({ ...c, added: !gone.includes(c.id) })); };
export function setAdded(id: string, added: boolean): void {
  if (!connectors.some((c) => c.id === id)) { throw new Error('There is no such connector.'); }
  writeJson(REMOVED, [...removed().filter((r) => r !== id), ...(added ? [] : [id])]);
}
const loaded = new Map<string, Array<RecordRow>>();

/**
 * The only place that knows where records come from. Today every system answers from a sample file.
 * A real one replaces the inside of this function for its id.
 */
export function records(system: string): Array<RecordRow> {
  if (!connectors.some((c) => c.id === system)) { throw new Error(`Unknown system "${system}". There are: ${connectors.map((c) => c.id).join(', ')}.`); }
  if (removed().includes(system)) { throw new Error(`The person has not added ${system}. They can add it on the page Connectors.`); }
  let rows = loaded.get(system);
  if (!rows) { loaded.set(system, (rows = readJsonl(join(HOME, 'records', `${system}.jsonl`), recordShape))); }
  return rows;
}

export interface Query { text?: string | undefined; where?: Record<string, string> | undefined }
/** Every word of `text` has to occur somewhere in the record, and every field in `where` has to be equal. */
export function search(system: string, { text = '', where = {} }: Query): Array<RecordRow> {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return records(system).filter((row) => {
    if (Object.entries(where).some(([field, value]) => String(row[field] ?? '') !== value)) { return false; }
    if (!words.length) { return true; }
    const all = JSON.stringify(row).toLowerCase();
    return words.every((word) => all.includes(word));
  });
}

/** `system:id`, the way every row and task names where it came from. */
export function find(source: string): RecordRow | undefined {
  const at = source.indexOf(':');
  return at < 0 ? undefined : records(source.slice(0, at)).find((row) => row.id === source.slice(at + 1));
}
export function checkSources(sources: ReadonlyArray<string>): void {
  const missing = sources.filter((source) => !find(source));
  if (missing.length) { throw new Error(`These records do not exist: ${missing.slice(0, 5).join(', ')}. Name them as system:id.`); }
}
