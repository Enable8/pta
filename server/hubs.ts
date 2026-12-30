import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Static, Validator } from '@earendil-works/pi-schema';
import { arr, compile, map, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import { asyncBufferFromUrl, parquetMetadataAsync, parquetReadObjects } from 'hyparquet';
import type { AsyncBuffer, FileMetaData } from 'hyparquet';
import { compressors } from 'hyparquet-compressors';
import { DATA, folders, readJson, writeJson } from './files.ts';
import { run } from './run.ts';
import { anObject, fieldIn, json, messageOf, open, read, stringIn } from './shapes.ts';
import type { Dataset, From, Hub, HubDataset, JsonObject, JsonValue, Part, Row } from './shapes.ts';

/**
 * Public datasets, from Hugging Face as tables and from Harbor Hub as tasks. Neither needs a login. Kaggle is searched too, but nothing is imported from it. A dataset here is only
 * a pointer to one version. What it holds is read when it is needed: rows into memory, tasks into a folder that goes with the server.
 */
const MOST_ROWS = 10_000, MOST_BYTES = 50_000_000, MOST_READ = 50_000_000, MOST_FILES = 20, MOST_TASKS = 1000, FOUND = 30;
const slug = (text: string, most = 64): string => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replace(/^-/, '').slice(0, most).replace(/-$/, '');
const amount = (n: number) => n.toLocaleString('en-US');

/** Takes a link to a dataset as well as its name. */
function named(hub: Hub, text: string): { hub: Hub; id: string } {
  const face = /huggingface\.co\/datasets\/([\w.-]+(?:\/[\w.-]+)?)/.exec(text), harbor = /hub\.harborframework\.com\/(?:orgs\/([\w.-]+)\/datasets|datasets\/([\w.-]+))\/([\w.-]+)/.exec(text), kaggle = /kaggle\.com\/datasets\/([\w.-]+\/[\w.-]+)/.exec(text);
  return face ? { hub: 'huggingface', id: face[1] } : kaggle ? { hub: 'kaggle', id: kaggle[1] } : harbor ? { hub: 'harbor', id: `${harbor[1] ?? harbor[2]}/${harbor[3]}` } : { hub, id: text.trim() };
}
/** Whether this is the link or the full name of one dataset, and not a search. */
export const isNamed = (text: string): boolean => /^(https?:\/\/\S+|[\w.-]+\/[\w.-]+)$/.test(text);
export async function findDatasets(hub: Hub, text: string): Promise<Array<HubDataset>> {
  const wanted = named(hub, text);
  // The import page opens on Hugging Face, so the slow list of Harbor Hub is on its way before anyone asks for it.
  void tasksListed().catch(() => null);
  return wanted.hub === 'harbor' ? findTasks(wanted.id) : (await (wanted.hub === 'kaggle' ? findKaggle : findTables)(wanted.id)).map(({ it }) => it);
}
export type Pointer = Omit<Dataset, 'created' | 'from'> & { from: From };
/** Fixes the newest version, and reads it once to see that it can be read. */
export async function pointTo(hub: Hub, text: string, part?: string): Promise<Pointer> {
  const wanted = named(hub, text);
  if (!/^[\w.-]+(\/[\w.-]+)?$/.test(wanted.id) || wanted.id.startsWith('-')) { throw new Error('Name the dataset as owner/name, or give the link to it.'); }
  if (wanted.hub === 'kaggle') { throw new Error(`A dataset of Kaggle cannot be imported. It is at https://www.kaggle.com/datasets/${wanted.id}`); }
  return wanted.hub === 'huggingface' ? pointToTable(wanted.id, part) : pointToTasks(wanted.id);
}

interface Contents { rows: Array<Row>; folder: string; sources: Record<string, string>; note: string }
const IDLE = 600_000, held = new Map<string, { at: number; coming: Promise<Contents>; contents: Contents | null }>();
const keyOf = ({ hub, id, version, part }: Omit<From, 'size'>) => JSON.stringify([hub, id, version, part]);
/** Reads what a pointer leads to, unless it is here already. */
export async function load(from: Omit<From, 'size'>): Promise<Contents> {
  // Rows that nobody looks at make room. Folders stay, because a test may be running in one.
  for (const [key, { at, contents }] of held) { if (contents && !contents.folder && Date.now() - at > IDLE) { held.delete(key); } }
  const key = keyOf(from), known = held.get(key), entry = known ?? { at: 0, coming: from.hub === 'huggingface' ? readTable(from) : readTasks(from), contents: null };
  held.set(key, entry);
  try { entry.contents = await entry.coming; } catch (error) { held.delete(key); throw error; }
  entry.at = Date.now();
  return entry.contents;
}
/** What `load` has read. */
export function loaded(from: From): Contents {
  const contents = held.get(keyOf(from))?.contents;
  if (!contents) { throw new Error(`${from.id} is not read yet.`); }
  return contents;
}
/** Takes a share of a list, spread evenly over it, and at least one. */
const spread = <T>(all: ReadonlyArray<T>, share: number): Array<T> => {
  const some = share >= 1 ? [...all] : all.filter((_, n) => Math.floor((n + 1) * share) > Math.floor(n * share));
  return some.length ? some : all.slice(0, 1);
};

// Hugging Face

const ROWS = 'https://datasets-server.huggingface.co';
const table = obj({ id: str(), description: opt(str()), tags: arr(str()) }, open), listShape = compile(arr(table));
const sizeShape = compile(obj({ size: obj({ splits: arr(obj({ config: str(), split: str(), num_rows: num() }, open)) }, open) }, open));
const refsShape = compile(obj({ converts: opt(arr(obj({ ref: str(), targetCommit: str() }, open))) }, open));
const anyJson = compile(json);
const treeShape = compile(arr(obj({ type: str(), path: str(), size: num() }, open)));

async function ask(url: string): Promise<Response> {
  for (let left = 4; ; left--) {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (response.ok) { return response; }
    if (response.status === 429) { throw new Error('Hugging Face takes no more requests from this computer for now. Try again in a few minutes.'); }
    if (left === 0 || response.status < 500) { const answer: unknown = await response.json().catch(() => null); throw new Error(`Hugging Face: ${(anObject.check(answer) ? stringIn(answer, 'error') : undefined) ?? `error ${response.status}`}`); }
    await new Promise((done) => { setTimeout(done, (5 - left) * 1000); });
  }
}
const get = async <T>(url: string, shape: Validator<T>): Promise<T> => read(shape, await (await ask(url)).json(), 'The answer of Hugging Face');
/** A dataset, and the words beyond its description that it is found by: the tags of a table, the README of tasks. */
export interface Entry { it: HubDataset; more: string }
function tableOf({ id, description = '', tags }: Static<typeof table>): Entry {
  const tag = (name: string) => tags.find((t) => t.startsWith(`${name}:`))?.slice(name.length + 1), size = tag('size_categories')?.replace('<n<', ' to ').replace('n<', 'under ').replace('n>', 'over ');
  // The card repeats its headings and ends with a link to itself.
  const about = description.replace(/…? See the full description on the dataset page:.*$/s, '').replaceAll(/Dataset (Card for|Summary|Description)/g, ' ').replaceAll(/\s+/g, ' ').trim(), title = id.slice(id.indexOf('/') + 1).toLowerCase();
  return { it: { hub: 'huggingface', id, description: about.toLowerCase().startsWith(title) ? about.slice(title.length).trim() : about, facts: [...(size ? [`${size} rows`] : []), tag('license') ? `License ${tag('license')}` : 'No license named'] }, more: tags.flatMap((t) => (!t.includes(':') || t.startsWith('task_') ? [t.slice(t.indexOf(':') + 1)] : [])).join(' ') };
}
/** Hugging Face finds a table by the words in its name. */
export async function findTables(text: string): Promise<Array<Entry>> {
  const query = new URLSearchParams({ limit: String(FOUND), sort: text ? 'downloads' : 'trendingScore', ...(text ? { search: text } : null) });
  for (const field of ['description', 'tags']) { query.append('expand[]', field); }
  const found = await get(`https://huggingface.co/api/datasets?${query}`, listShape);
  return found.map(tableOf);
}
/** The tables that are downloaded most, a thousand at a time. */
export async function* topTables(most: number): AsyncGenerator<Array<Entry>> {
  let next: string | undefined = 'https://huggingface.co/api/datasets?sort=downloads&limit=1000&expand[]=description&expand[]=tags';
  for (let got = 0; next !== undefined && got < most;) {
    const response = await ask(next), found = read(listShape, await response.json(), 'The answer of Hugging Face');
    got += found.length; next = /<([^>]+)>;\s*rel="next"/.exec(response.headers.get('link') ?? '')?.[1];
    yield found.map(tableOf);
  }
}
/** The subsets of a dataset, each with columns of its own. Most have one. */
export async function partsOf(text: string): Promise<Array<Part & { splits: Array<{ split: string; rows: number }> }>> {
  const { size } = await get(`${ROWS}/size?${new URLSearchParams({ dataset: named('huggingface', text).id })}`, sizeShape);
  return [...Map.groupBy(size.splits, (s) => s.config)].map(([name, splits]) => ({ name, rows: splits.reduce((sum, s) => sum + s.num_rows, 0), splits: splits.map((s) => ({ split: s.split, rows: s.num_rows })) }));
}
/** Labels are kept as numbers there, with their names beside them. */
const labelled = (value: JsonValue, type: JsonValue | undefined): JsonValue => {
  const names = stringIn(type, '_type') === 'ClassLabel' ? fieldIn(type, 'names') : undefined;
  if (!Array.isArray(names) || typeof value !== 'number') { return value; }
  const list: ReadonlyArray<JsonValue> = names;
  return list[value] ?? null;
};
/** What is trained on is told from what is held back. Other parts, such as languages, say nothing about that. */
const sideOf = (split: string): string | null => (/^train/i.test(split) ? 'train' : /^(test|val|dev|eval)/i.test(split) ? 'test' : null);
/** Large files have numbers and dates that JSON does not know. */
const plain = (value: unknown): JsonValue => read(anyJson, JSON.parse(JSON.stringify(value ?? null, (_, it: unknown) => (typeof it === 'bigint' ? (Number.isSafeInteger(Number(it)) ? Number(it) : String(it)) : it))), 'A cell');

async function pointToTable(id: string, wanted?: string): Promise<Pointer> {
  const parts = await partsOf(id), part = wanted === undefined && parts.length === 1 ? parts[0] : parts.find((p) => p.name === wanted);
  if (!part) { throw new Error(`"${id}" has ${parts.length} parts. Choose one: ${parts.slice(0, 40).map((p) => p.name).join(', ')}${parts.length > 40 ? ', ...' : ''}.`); }
  // Hugging Face keeps every dataset as Parquet files too, on a branch of its own. A commit there never changes.
  const { converts } = await get(`https://huggingface.co/api/datasets/${id}/refs`, refsShape), version = converts?.find((r) => r.ref === 'refs/convert/parquet')?.targetCommit;
  if (version === undefined) { throw new Error(`Hugging Face has no Parquet files of "${id}", so it cannot be read here.`); }
  const from = { hub: 'huggingface' as const, id, version, part: part.name }, { rows, note } = await load(from), some = rows.length < part.rows;
  const description = `${some ? `${amount(rows.length)} of ${amount(part.rows)}` : `All ${amount(rows.length)}`} rows of ${id}${parts.length > 1 ? `, part ${part.name}` : ''}.${some ? ' They are spread evenly over it.' : ''}${note}`;
  return { name: slug(parts.length > 1 ? `${id}-${part.name}` : id), kind: 'table', description, from: { ...from, size: rows.length } };
}

async function filesOf({ id, version, part = '' }: Omit<From, 'size'>): Promise<Array<{ path: string; size: number }>> {
  const files: Array<{ path: string; size: number }> = [];
  let url: string | undefined = `https://huggingface.co/api/datasets/${id}/tree/${version}/${encodeURIComponent(part)}?recursive=true&limit=1000`;
  while (url !== undefined) {
    const answer: Response = await ask(url).catch((error: unknown) => { throw new Error(`Version ${version.slice(0, 7)} of "${id}" cannot be read. ${messageOf(error)}`); });
    files.push(...read(treeShape, await answer.json(), 'The answer of Hugging Face').filter((f) => f.type === 'file' && f.path.endsWith('.parquet')));
    url = /<([^>]+)>;\s*rel="next"/.exec(answer.headers.get('link') ?? '')?.[1];
  }
  return files.sort((a, b) => Number(sideOf(splitOf(b.path)) === 'train') - Number(sideOf(splitOf(a.path)) === 'train') || a.path.localeCompare(b.path));
}
const splitOf = (path: string) => (path.split('/').at(-2) ?? '').replace(/^partial-/, '');
interface Group { file: AsyncBuffer; metadata: FileMetaData; path: string; split: string; start: number; rows: number; bytes: number; columns: Array<string>; types: JsonValue | undefined }
/** The same version always gives the same rows, so their numbers can be relied on. */
async function readTable(from: Omit<From, 'size'>): Promise<Contents> {
  const media = new Set<string>();
  const files = [...Map.groupBy(await filesOf(from), (f) => splitOf(f.path)).values()].flatMap((all, _, splits) => spread(all, MOST_FILES / splits.length / all.length));
  const groups = (await Promise.all(files.map(async ({ path, size }): Promise<Array<Group>> => {
    const url = `https://huggingface.co/datasets/${from.id}/resolve/${from.version}/${path.split('/').map(encodeURIComponent).join('/')}`;
    const whole = size <= 20_000_000 ? await (await ask(url)).arrayBuffer() : null, file = whole ?? await asyncBufferFromUrl({ url, byteLength: size });
    const metadata = await parquetMetadataAsync(file), about = metadata.key_value_metadata?.find((m) => m.key === 'huggingface')?.value;
    const types = about === undefined ? undefined : fieldIn(fieldIn(plain(JSON.parse(about)), 'info'), 'features');
    const columns = topColumns(metadata).filter((c) => { const is = /"_type":"(Image|Audio|Video|Pdf|Nifti)"/.test(JSON.stringify(fieldIn(types, c) ?? null)); if (is) { media.add(c); } return !is; });
    let start = 0;
    return metadata.row_groups.map((g) => {
      const rows = Number(g.num_rows), bytes = g.columns.reduce((sum, c) => sum + (columns.includes(c.meta_data?.path_in_schema[0] ?? '') ? Number(c.meta_data?.total_compressed_size ?? 0) : 0), 0);
      start += rows;
      return { file, metadata, path, split: splitOf(path), start: start - rows, rows, bytes, columns, types };
    });
  }))).flat();
  // Many files are sorted, so what is left out of a large dataset is left out evenly.
  const share = MOST_READ / Math.max(1, groups.reduce((sum, g) => sum + g.bytes, 0)), chosen = [...Map.groupBy(groups, (g) => g.split).values()].flatMap((all) => spread(all, share));
  if (chosen.some((g) => g.bytes > 3 * MOST_READ)) { throw new Error(`The files of "${from.id}" are too large to be read here.`); }
  const sides = new Set(chosen.map((g) => sideOf(g.split))), split = sides.has('train') && sides.has('test'), thin = MOST_ROWS / Math.max(1, chosen.reduce((sum, g) => sum + g.rows, 0));
  const all: Array<{ data: JsonObject; sources: Array<string> }> = [];
  let bytes = 0;
  for (const { file, metadata, path, split: name, start, rows, columns, types } of chosen) {
    const objects = await parquetReadObjects({ file, metadata, columns, rowStart: start, rowEnd: start + rows, compressors });
    for (const { row, n } of spread(objects.map((row, n) => ({ row, n })), thin)) {
      const data: JsonObject = Object.fromEntries(columns.map((c) => [['id', 'sources', 'split'].includes(c) ? `original_${c}` : c, labelled(plain(row[c]), fieldIn(types, c))]));
      all.push({ data: { ...data, ...(split ? { split: sideOf(name) ?? 'train' } : null) }, sources: [`huggingface:${from.id}/${path}#${start + n}`] });
      bytes += Buffer.byteLength(JSON.stringify(data));
    }
  }
  if (!all.length) { throw new Error(`"${from.id}" has no rows that can be read.`); }
  // The page and the agents look at a dataset whole, so long texts mean fewer rows.
  return { rows: spread(all, MOST_BYTES / Math.max(1, bytes)).map(({ data, sources }, n) => ({ id: `r${n + 1}`, ...data, sources })), folder: '', sources: {}, note: media.size ? ` Left out, as it is not text: ${[...media].join(', ')}.` : '' };
}
/** The first level of the schema, which is a list of all levels one after the other. */
function topColumns({ schema }: FileMetaData): Array<string> {
  const names: Array<string> = [];
  const skip = (at: number): number => { let next = at + 1; for (let n = 0; n < (schema[at].num_children ?? 0); n++) { next = skip(next); } return next; };
  for (let at = 1; at < schema.length; at = skip(at)) { names.push(schema[at].name); }
  return names;
}

// Kaggle, through the program kaggle with the login of its owner

const kaggleShape = compile(arr(obj({ ref: str(), title: str(), size: num(), downloadCount: num() }, open)));
const sized = (bytes: number) => (bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${amount(Math.round(bytes / 1e8) / 10)} GB`);
/** Twenty datasets. The program says of each its title, its size and how often it was downloaded, but not its description, tags or license. */
async function kaggleSets(...which: ReadonlyArray<string>): Promise<Array<Entry>> {
  const { code, out } = await run('kaggle', ['datasets', 'list', ...which, '--format', 'json'], { minutes: 1 });
  if (code !== 0) { throw new Error(`Kaggle cannot be read with its program "kaggle": ${out.slice(-300)}`); }
  if (out.includes('No datasets found')) { return []; }
  const found = read(kaggleShape, JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1)), 'The answer of Kaggle');
  return found.map(({ ref, title, size, downloadCount }) => ({ it: { hub: 'kaggle', id: ref, description: title, facts: [sized(size), `${amount(downloadCount)} ${downloadCount === 1 ? 'download' : 'downloads'}`] }, more: '' }));
}
/** Kaggle finds a dataset with its own search. Without a text it gives those that are most looked at now. */
export const findKaggle = (text: string): Promise<Array<Entry>> => kaggleSets(...(text ? [`--search=${text}`] : []));
/**
 * The datasets with the most votes: 500 pages, because Kaggle lists no more. It answers about 120 requests in two minutes and refuses the rest,
 * so this asks at half that pace, which takes 20 minutes, and waits when it is refused all the same. It leaves out the first `from` pages, which an earlier read has.
 */
export async function* topKaggle(from = 0): AsyncGenerator<Array<Entry>> {
  for (let page = from + 1, refused = 0; ;) {
    const found = await kaggleSets('--sort-by', 'votes', '-p', String(page)).catch((error: unknown) => { if (!messageOf(error).includes('Too Many Requests') || ++refused > 5) { throw error; } return null; });
    if (found?.length === 0) { return; }
    if (found) { yield found; page++; refused = 0; }
    await new Promise((done) => { setTimeout(done, found ? 1500 : 140_000); });
  }
}

// Harbor Hub, through the program harbor

const catalogShape = compile(arr(obj({ name: str(), version: str(), description: str(), task_count: num() }, open)));
/** `versions` changes with each new version. */
interface Listed { id: string; description: string; counts: Array<number>; versions?: string }
const LISTED = join(DATA, 'harbor-hub.json'), listedShape = compile(arr(obj({ id: str(), description: str(), counts: arr(num()), versions: opt(str()) }, open)));
let catalog: { at: number; list: Promise<Array<Listed>> } | null = null;
async function readCatalog(): Promise<Array<Listed>> {
  const { code, out } = await run('harbor', ['dataset', 'list', '--json'], { env: { HARBOR_TELEMETRY: '0' }, minutes: 1 });
  if (code !== 0) { throw new Error(`Harbor Hub cannot be read: ${out.slice(-500)}`); }
  // Every version is listed, and which one is the newest is not said.
  const versions = read(catalogShape, JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1)), 'The answer of Harbor Hub');
  return [...Map.groupBy(versions, (v) => v.name)].flatMap(([id, all]) => { const counts = [...new Set(all.map((v) => v.task_count))]; return Math.max(...counts) > 0 ? [{ id, description: all[0].description.replaceAll(/\s+/g, ' '), counts, versions: createHash('sha256').update(all.map((v) => v.version).sort().join()).digest('hex').slice(0, 16) }] : []; });
}
/** Reading the list takes seconds, so the last one is kept on disk, and used while a new one is read. */
function tasksListed(): Promise<Array<Listed>> {
  if (catalog && Date.now() - catalog.at <= 600_000) { return catalog.list; }
  const kept = catalog ? null : readJson(LISTED, listedShape), old = catalog?.list ?? (kept && Promise.resolve(kept));
  const list = readCatalog(), next = { at: Date.now(), list: old ?? list };
  catalog = next;
  list.then((all) => { next.list = list; changes++; writeJson(LISTED, all); void readReadmes(all).catch((error: unknown) => console.error('[harbor]', messageOf(error))); }).catch(() => { if (!old) { catalog = null; } });
  return next.list;
}

/** Many descriptions say little, so the README of each dataset is kept too. Each takes seconds to read, so that is done beside the search, and again only for a new version. */
const READMES = join(DATA, 'harbor-readmes.json'), readmesShape = compile(map(obj({ versions: str(), text: str() }))), MOST_README = 6000;
const readmeShape = compile(obj({ readme: opt(nullable(str())) }, open));
let readmes: Record<string, { versions: string; text: string }> | null = null, reading = false;
const readmesKept = () => (readmes ??= readJson(READMES, readmesShape) ?? {});
async function readReadmes(all: ReadonlyArray<Listed>): Promise<void> {
  if (reading) { return; }
  reading = true;
  try {
    const kept = readmesKept(), queue = all.filter((d) => kept[d.id]?.versions !== d.versions);
    let fresh = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        const { code, out } = await run('harbor', ['version', 'show', d.id, '--json'], { env: { HARBOR_TELEMETRY: '0' }, minutes: 1 });
        // One that cannot be read now is tried again with the next list.
        if (code !== 0) { continue; }
        try { kept[d.id] = { versions: d.versions ?? '', text: (read(readmeShape, JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)), 'The answer of Harbor Hub').readme ?? '').replaceAll(/https?:\/\/\S+|[#*|`>]/g, ' ').replaceAll(/\s+/g, ' ').trim().slice(0, MOST_README) }; } catch { continue; }
        if (++fresh % 50 === 0) { writeJson(READMES, kept); changes++; }
      }
    }));
    if (fresh) { writeJson(READMES, kept); changes++; }
  } finally { reading = false; }
}
const shown = ({ id, description, counts }: Listed): HubDataset => ({ hub: 'harbor', id, description: description || (readmesKept()[id]?.text.slice(0, 200) ?? ''), facts: [counts.length === 1 ? `${amount(counts[0])} ${counts[0] === 1 ? 'task' : 'tasks'}` : 'Tasks differ by version'] });
let changes = 0;
/** All of Harbor Hub, with the READMEs that are read so far. `changes` counts up when either is new. */
export async function harborSets(): Promise<{ changes: number; sets: Array<Entry> }> {
  const all = await tasksListed();
  return { changes, sets: all.map((d) => ({ it: shown(d), more: readmesKept()[d.id]?.text ?? '' })) };
}
async function findTasks(text: string): Promise<Array<HubDataset>> {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean), found = (await tasksListed()).filter((d) => words.every((w) => `${d.id} ${d.description}`.toLowerCase().includes(w)));
  // A name that fits says more than a description that does.
  const inName = (d: Listed) => Number(words.every((w) => d.id.toLowerCase().includes(w)));
  return found.sort((a, b) => inName(b) - inName(a)).slice(0, FOUND).map(shown);
}

const COMPOSE = /(^|\/)(environment|tests)\/docker-compose\.ya?ml$/i;
/** A compose file could mount folders of this computer into the container, and a link could lead to its files. */
const unsafe = (task: string): boolean => readdirSync(task, { recursive: true, encoding: 'utf8' }).some((f) => COMPOSE.test(f) || lstatSync(join(task, f)).isSymbolicLink());

const releaseShape = compile(obj({ content_hash: str(), task_count: num(), description: opt(nullable(str())) }, open));
async function pointToTasks(id: string): Promise<Pointer> {
  const { code, out } = await run('harbor', ['version', 'show', id, '--json'], { env: { HARBOR_TELEMETRY: '0' }, minutes: 1 });
  if (code !== 0) { throw new Error(`Harbor Hub has no public dataset "${id}".`); }
  const { content_hash: version, task_count: count } = read(releaseShape, JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)), 'The answer of Harbor Hub');
  if (count > MOST_TASKS) { throw new Error(`"${id}" has ${amount(count)} tasks. At most ${amount(MOST_TASKS)} can be imported.`); }
  const from = { hub: 'harbor' as const, id, version }, { sources, note } = await load(from), size = Object.keys(sources).length;
  return { name: slug(id), kind: 'harbor', description: `${note ? `${amount(size)} of ${amount(count)}` : `All ${amount(size)}`} tasks of ${id}.${note}`, from: { ...from, size } };
}
const places = new Set<string>();
process.once('exit', () => { for (const folder of places) { rmSync(folder, { recursive: true, force: true }); } });
/** Harbor can only run tasks that lie in a folder. */
async function readTasks({ id, version }: Omit<From, 'size'>): Promise<Contents> {
  const to = mkdtempSync(join(tmpdir(), 'groundwork-'));
  places.add(to);
  const { code, out } = await run('harbor', ['download', `${id}@${version}`, '-o', to], { env: { HARBOR_TELEMETRY: '0' }, minutes: 15 });
  const folder = join(to, id.slice(id.indexOf('/') + 1)), all = folders(folder).filter((t) => existsSync(join(folder, t, 'task.toml')));
  if (code !== 0 || !all.length) { rmSync(to, { recursive: true, force: true }); throw new Error(`Harbor could not read "${id}": ${out.slice(-500)}`); }
  const sources: Record<string, string> = {};
  let left = 0;
  // Out of the way first: a name that is made simpler may be the name of another task.
  renameSync(folder, `${folder}.all`);
  for (const task of all) {
    if (unsafe(join(`${folder}.all`, task))) { left++; continue; }
    const base = slug(task, 58) || 'task';
    let name = base;
    for (let n = 2; name in sources; n++) { name = `${base}-${n}`; }
    sources[name] = `harbor:${id}/${task}`;
  }
  mkdirSync(folder);
  for (const [name, source] of Object.entries(sources)) { renameSync(join(`${folder}.all`, source.slice(`harbor:${id}/`.length)), join(folder, name)); }
  rmSync(`${folder}.all`, { recursive: true });
  if (!Object.keys(sources).length) { throw new Error(`Every task of "${id}" brings its own Docker Compose file or links. Such tasks could reach files of this computer, so they are not imported.`); }
  return { rows: [], folder, sources, note: left ? ` ${amount(left)} could reach files of this computer through Docker Compose or links and were left out.` : '' };
}
