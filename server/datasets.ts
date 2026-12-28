import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'smol-toml';
import { load, loaded, pointTo } from './hubs.ts';
import { folders, inside, readJson, readJsonl, safeName, toJsonl, write, writeJson } from './files.ts';
import { aboutTaskShape, anObject, checksShape, datasetShape, fieldAt, keptRecordShape, rowShape, stringLists } from './shapes.ts';
import type { Changes, Check, Dataset, Hub, JsonObject, Kind, RecordRow, Row, Spread, Task, TaskPage, Version } from './shapes.ts';
import { changesIn, keep, versionsOf } from './versions.ts';
import { everyone, mine } from './who.ts';

const HOME = () => mine('datasets');
export const TASK_FILES = ['README.md', 'instruction.md', 'task.toml', 'environment/Dockerfile', 'tests/test.sh', 'solution/solve.sh'];
const amount = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const home = (name: string) => join(HOME(), safeName(name));
const rowsFile = (name: string) => join(home(name), 'rows.jsonl');
/** The tasks of a public dataset lie in a folder that is gone when the server ends. */
const tasksHome = (name: string): string => { const { from } = getDataset(name); return from ? loaded(from).folder : join(home(name), 'tasks'); };
export const taskHome = (name: string, task: string): string => join(tasksHome(name), safeName(task));

export function getDataset(name: string, kind?: Kind): Dataset {
  const dataset = readJson(join(home(name), 'dataset.json'), datasetShape);
  if (!dataset) { throw new Error(`There is no dataset "${name}".`); }
  if (kind && dataset.kind !== kind) { throw new Error(`"${name}" is a ${dataset.kind} dataset, not a ${kind} dataset.`); }
  return dataset;
}
export function createDataset(name: string, kind: Kind, description: string): Dataset {
  if (existsSync(home(name))) { throw new Error(`A dataset "${name}" exists already.`); }
  const dataset = { name, kind, description, created: new Date().toISOString() };
  writeJson(join(home(name), 'dataset.json'), dataset);
  keep(home(name), 'Created');
  return dataset;
}
export function deleteDataset(name: string): void { getDataset(name); rmSync(home(name), { recursive: true }); }
/** A public dataset stays where it is. Here is only a pointer to one version of it. */
export async function importDataset(hub: Hub, id: string, part?: string): Promise<Dataset> {
  const dataset = { ...await pointTo(hub, id, part), created: new Date().toISOString() }, folder = home(dataset.name);
  if (existsSync(folder)) { throw new Error(`A dataset "${dataset.name}" exists already.`); }
  writeJson(join(folder, 'dataset.json'), dataset);
  keep(folder, `Points to ${dataset.from.id}, version ${dataset.from.version.replace('sha256:', '').slice(0, 7)}`);
  return dataset;
}
/** Has to be awaited before the rows or tasks of a dataset are read, because those of a public one lie elsewhere. */
export async function ready(name: string): Promise<void> { const { from } = getDataset(name); if (from) { await load(from); } }
function own(name: string): void {
  const { from } = getDataset(name);
  if (from) { throw new Error(`"${name}" only points to ${from.id}, so what it holds cannot be changed.`); }
}
/** The page asks for the list every few seconds, so the rows are counted without reading what is in them. */
function countRows(name: string): number {
  if (!existsSync(rowsFile(name))) { return 0; }
  const bytes = readFileSync(rowsFile(name));
  let rows = 0;
  for (let at = bytes.indexOf(10); at >= 0; at = bytes.indexOf(10, at + 1)) { rows++; }
  return rows;
}
export const listDatasets = (): Array<Dataset & { size: number }> =>
  folders(HOME()).filter((name) => existsSync(join(HOME(), name, 'dataset.json'))).map((name) => {
    const dataset = getDataset(name);
    return { ...dataset, size: dataset.from?.size ?? (dataset.kind === 'table' ? countRows(name) : folders(tasksHome(name)).length) };
  });

// Tables

export function readRows(name: string): Array<Row> {
  const { from } = getDataset(name, 'table');
  if (!from) { return readJsonl(rowsFile(name), rowShape); }
  const { rows } = loaded(from);
  if (!from.split) { return rows; }
  const rule = JSON.stringify(from.split), known = halved.get(rows);
  if (known?.rule === rule) { return known.rows; }
  const made = sidesOf(rows, from.split.share, from.split.group_by);
  halved.set(rows, { rule, rows: made });
  return made;
}
const halved = new WeakMap<Array<Row>, { rule: string; rows: Array<Row> }>();
export const columnsOf = (rows: ReadonlyArray<Row>): Array<string> => [...new Set(rows.flatMap((row) => Object.keys(row)))].filter((c) => c !== 'id' && c !== 'sources');

/** How often each value occurs, for the columns that hold a short list of values. */
export const spreadOf = (rows: ReadonlyArray<Row>): Array<Spread> => columnsOf(rows).flatMap((column) => {
  const counts = new Map<string, number>();
  for (const row of rows) { const v = row[column] ?? ''; counts.set(typeof v === 'string' ? v : JSON.stringify(v), (counts.get(typeof v === 'string' ? v : JSON.stringify(v)) ?? 0) + 1); }
  return counts.size > 1 && counts.size <= 20 && counts.size < rows.length ? [{ column, values: [...counts].sort((a, b) => b[1] - a[1]) }] : [];
});
/** The columns a model can be scored on: a short list of short values. Conversations have no one right answer. */
export function answerColumns(rows: ReadonlyArray<Row>): Array<string> {
  if (rows.some(({ sources: _, ...row }) => Object.values(row).some(Array.isArray))) { return []; }
  return spreadOf(rows).flatMap(({ column, values }) => (column !== 'split' && values.every(([value]) => value.length <= 60) ? [column] : []));
}
export interface NewRow { data: JsonObject; sources: Array<string> }
/** By their source, such as `linear:ENG-1`. */
export type Records = ReadonlyMap<string, RecordRow>;
export async function addRows(name: string, added: ReadonlyArray<NewRow>, records: Records = new Map()): Promise<Array<Row>> {
  own(name);
  saveRecords(name, added.flatMap((row) => row.sources), records);
  return append(name, added);
}
/** The records behind rows and tasks lie beside them, so they can still be read when the project that kept them is gone. */
const recordsFile = (name: string) => join(home(name), 'records.jsonl');
export const recordsIn = (name: string): Map<string, RecordRow> => new Map(readJsonl(recordsFile(name), keptRecordShape).map(({ source, record }) => [source, record]));
function saveRecords(name: string, sources: ReadonlyArray<string>, records: Records): void {
  const known = recordsIn(name), without = sources.filter((source) => !records.has(source) && !known.has(source));
  if (without.length) { throw new Error(`These records are not here: ${without.slice(0, 5).join(', ')}.`); }
  const fresh = [...new Set(sources)].flatMap((source) => { const record = records.get(source); return record && !known.has(source) ? [{ source, record }] : []; });
  if (fresh.length) { write(recordsFile(name), toJsonl([...[...known].map(([source, record]) => ({ source, record })), ...fresh])); }
}
function append(name: string, added: ReadonlyArray<NewRow>): Array<Row> {
  // Read only now: a teammate may have added rows in the meantime.
  const rows = readRows(name);
  for (const { data } of added) {
    if ('id' in data || 'sources' in data) { throw new Error('"id" and "sources" are kept by the system. Choose other column names.'); }
  }
  let next = rows.reduce((most, row) => Math.max(most, Number(row.id.slice(1))), 0);
  const made = added.map(({ data, sources }): Row => ({ id: `r${++next}`, ...data, sources }));
  write(rowsFile(name), toJsonl([...rows, ...made]));
  keep(home(name), `Added ${amount(made.length, 'row')}`);
  return made;
}

/** `{field}` in a template stands for a field. Nothing comes back when one of them is empty. */
function fill(record: JsonObject | undefined, columns: Record<string, string>): Record<string, string> | null {
  let empty = record === undefined;
  const data = Object.fromEntries(Object.entries(columns).map(([column, template]) => [column, template.replaceAll(/\{([\w.]+)\}/g, (_, field: string) => {
    const value = fieldAt(record, field);
    if (value === undefined || value === null || value === '') { empty = true; return ''; }
    return typeof value === 'string' ? value : JSON.stringify(value);
  })]));
  return empty ? null : data;
}
/** The records and links behind the rows or tasks of a dataset. */
export const sourcesBehind = (name: string): Array<string> => (getDataset(name).kind === 'table' ? readRows(name).flatMap((row) => row.sources) : Object.values(sourcesOf(name)).flat());
const usedIn = (name: string, besides?: string) => new Set([...sourcesBehind(name), ...(besides === undefined ? [] : sourcesBehind(besides))]);
/** A file with one JSON object per line. Empty lines do not count. */
const linesOf = (text: string): Array<[number: number, line: JsonObject]> => text.split('\n').flatMap((line, n) => {
  if (!line.trim()) { return []; }
  let it: unknown;
  try { it = JSON.parse(line); } catch { /* Said below. */ }
  if (!anObject.check(it)) { throw new Error(`Line ${n + 1} is not a JSON object. Nothing was added.`); }
  return [[n + 1, it]];
});
export interface Imported { added: Array<Row>; skipped: number; more: boolean }
/** Rows from a file of public data. The source of a row is a public link, and each link gives one row. */
export function importLines(name: string, text: string, columns: Record<string, string>, source: string, limit: number, besides?: string): Imported {
  own(name);
  const used = usedIn(name, besides), added: Array<NewRow> = [];
  let skipped = 0, more = false;
  for (const [n, line] of linesOf(text)) {
    const data = fill(line, columns), link = fill(line, { source })?.['source'];
    if (!data || link === undefined || used.has(link)) { skipped++; continue; }
    if (!URL.canParse(link) || new URL(link).protocol !== 'https:') { throw new Error(`Line ${n} has no https link as its source: "${link.slice(0, 100)}". Nothing was added.`); }
    if (added.length >= limit) { more = true; break; }
    used.add(link);
    added.push({ data, sources: [link] });
  }
  return { added: added.length ? append(name, added) : [], skipped, more };
}
/** Rows from records. The file only says which ones: the columns are filled from the records themselves, as the system gave them. */
export async function importRecords(name: string, text: string, columns: Record<string, string>, source: string, limit: number, besides: string | undefined, load: (sources: Array<string>) => Promise<Records>): Promise<Imported> {
  own(name);
  const lines = linesOf(text).map(([, line]) => fill(line, { source })?.['source']), before = usedIn(name, besides);
  const fresh = [...new Set(lines)].filter((it) => it !== undefined).filter((it) => !before.has(it)), chosen = fresh.slice(0, limit), records = await load(chosen);
  // A teammate may have taken some of them in the meantime.
  const used = usedIn(name, besides), added = chosen.flatMap((it): Array<NewRow> => { const data = used.has(it) ? null : fill(records.get(it), columns); return data ? [{ data, sources: [it] }] : []; });
  return { added: added.length ? await addRows(name, added, records) : [], skipped: lines.length - fresh.length + chosen.length - added.length, more: fresh.length > limit };
}
export function updateRows(name: string, changes: ReadonlyArray<{ id: string; data: JsonObject }>): number {
  own(name);
  const rows = readRows(name), byId = new Map(rows.map((row) => [row.id, row]));
  for (const { id, data } of changes) {
    const row = byId.get(id);
    if (!row) { throw new Error(`There is no row ${id}.`); }
    if ('id' in data || 'sources' in data) { throw new Error('"id" and "sources" cannot be changed.'); }
    Object.assign(row, data);
  }
  write(rowsFile(name), toJsonl(rows));
  keep(home(name), `Changed ${amount(changes.length, 'row')}`);
  return changes.length;
}
export function removeRows(name: string, ids: ReadonlyArray<string>): number {
  own(name);
  const rows = readRows(name), gone = new Set(ids), left = rows.filter((row) => !gone.has(row.id));
  write(rowsFile(name), toJsonl(left));
  keep(home(name), `Removed ${amount(rows.length - left.length, 'row')}`);
  return rows.length - left.length;
}

/** Rows that share a source or a group stay together, so the test never holds something the model was trained on. */
function sidesOf(rows: ReadonlyArray<Row>, share: number, groupBy?: string): Array<Row> {
  const parent = new Map<string, string>(), testing = new Set<string>();
  const top = (x: string): string => { const up = parent.get(x) ?? x; if (up === x) { return x; } const root = top(up); parent.set(x, root); return root; };
  for (const row of rows) { for (const mark of [...row.sources, ...(groupBy ? [`=${JSON.stringify(row[groupBy] ?? row.id)}`] : [])]) { parent.set(top(row.id), top(mark)); } }
  const groups = Map.groupBy(rows, (row) => top(row.id));
  // Ordered by a hash, so the same rows are split the same way each time.
  const mixed = [...groups].sort(([a], [b]) => hash(a).localeCompare(hash(b)));
  let test = 0;
  for (const [, members] of mixed) {
    const held = test + members.length <= Math.round(rows.length * share);
    if (held) { test += members.length; }
    if (held) { for (const row of members) { testing.add(row.id); } }
  }
  return rows.map((row) => ({ ...row, split: testing.has(row.id) ? 'test' : 'train' }));
}
export function split(name: string, share: number, groupBy?: string): { train: number; test: number } {
  const dataset = getDataset(name, 'table'), { from } = dataset, rows = sidesOf(readRows(name), share, groupBy), test = rows.filter((row) => row['split'] === 'test').length;
  if (from) { writeJson(join(home(name), 'dataset.json'), { ...dataset, from: { ...from, split: { share, ...(groupBy === undefined ? null : { group_by: groupBy }) } } }); } else { write(rowsFile(name), toJsonl(rows)); }
  keep(home(name), `Split into ${rows.length - test} to train and ${test} to test`);
  return { train: rows.length - test, test };
}

/** What code can see without a model: empty cells, exact copies, personal data, how values are spread. */
export function profile(name: string): string {
  const rows = readRows(name), lines = [`${rows.length} rows`];
  const PERSONAL: Record<string, RegExp> = { 'email address': /[\w.+-]+@[\w-]+\.[\w.]+/, 'phone number': /\+?\d[\d ().-]{8,}\d/, 'card number': /\b(?:\d[ -]?){15,16}\b/ };
  for (const column of columnsOf(rows)) {
    const values = rows.map((row) => row[column]), texts = values.map((v) => (typeof v === 'string' ? v : JSON.stringify(v) ?? ''));
    const counts = new Map<string, number>();
    for (const text of texts) { counts.set(text, (counts.get(text) ?? 0) + 1); }
    const lengths = texts.map((t) => t.length).sort((a, b) => a - b);
    lines.push(`\n${column}: ${counts.size} different values, ${texts.filter((t) => !t).length} empty, length median ${lengths[lengths.length >> 1] ?? 0}, longest ${lengths.at(-1) ?? 0}`);
    if (counts.size <= 30) { lines.push(...[...counts].sort((a, b) => b[1] - a[1]).map(([value, n]) => `  ${n} x ${value.slice(0, 80)}`)); }
    for (const [what, pattern] of Object.entries(PERSONAL)) {
      const hits = rows.filter((_, i) => pattern.test(texts[i]));
      if (hits.length) { lines.push(`  possible ${what} in ${hits.length} rows, for example ${hits.slice(0, 5).map((r) => r.id).join(', ')}`); }
    }
  }
  const seen = new Map<string, string>(), copies: Array<string> = [];
  for (const { id, sources: _, ...data } of rows) {
    const key = JSON.stringify(data).toLowerCase().replaceAll(/\s+/g, ' '), first = seen.get(key);
    if (first) { copies.push(`${id} = ${first}`); } else { seen.set(key, id); }
  }
  lines.push(`\nexact copies: ${copies.length}${copies.length ? ` (${copies.slice(0, 10).join(', ')})` : ''}`, `rows without a source: ${rows.filter((r) => !r.sources.length).length}`);
  return lines.join('\n');
}

// Harbor tasks

const checksFile = (name: string) => join(home(name), 'checks.json');
const checksOf = (name: string): Record<string, Check> => readJson(checksFile(name), checksShape) ?? {};
const sourcesFile = (name: string) => join(home(name), 'sources.json');
function sourcesOf(name: string): Record<string, Array<string>> {
  const { from } = getDataset(name);
  return from ? Object.fromEntries(Object.entries(loaded(from).sources).map(([task, source]) => [task, [source]])) : readJson(sourcesFile(name), stringLists) ?? {};
}
/** What task.toml says the task is, and its steps in order. Empty when the file is missing, says nothing, or is half written. */
function aboutTask(folder: string): { description: string; steps: Array<string> } {
  try {
    const settings: unknown = parse(readFileSync(join(folder, 'task.toml'), 'utf8'));
    if (aboutTaskShape.check(settings)) { return { description: settings.task?.description?.trim() ?? '', steps: settings.steps?.map((s) => s.name) ?? [] }; }
  } catch { /* As good as empty. */ }
  return { description: '', steps: [] };
}
export function listTasks(name: string): Array<Task> {
  getDataset(name, 'harbor');
  const checks = checksOf(name);
  return folders(tasksHome(name)).map((task) => {
    const readme = join(taskHome(name, task), 'README.md');
    const title = existsSync(readme) ? /^#\s+(.+)$/m.exec(readFileSync(readme, 'utf8'))?.[1] : undefined;
    return { name: task, title: title ?? task, description: aboutTask(taskHome(name, task)).description, check: checks[task] ?? null };
  });
}
const filesIn = (folder: string): Array<string> =>
  existsSync(folder) ? readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter((f) => statSync(join(folder, f)).isFile()).sort() : [];
export const missingFiles = (name: string, task: string): Array<string> => TASK_FILES.filter((f) => !existsSync(join(taskHome(name, task), f)));

export function readTask(name: string, task: string): TaskPage {
  getDataset(name, 'harbor');
  const folder = taskHome(name, task);
  if (!existsSync(folder)) { throw new Error(`There is no task "${task}" in "${name}".`); }
  const text = (file: string) => (existsSync(join(folder, file)) ? readFileSync(join(folder, file), 'utf8') : '');
  const { description, steps } = aboutTask(folder), files = filesIn(folder);
  // A step is named by others, so its file is read only when it is one of this task.
  const told = (step: string, file: string) => ({ step, text: files.includes(file) ? text(file) : '' });
  const instructions = steps.length ? steps.map((step) => told(step, `steps/${step}/instruction.md`)) : [told('', 'instruction.md')];
  return { name: task, description, readme: text('README.md'), instructions, files, sources: sourcesOf(name)[task] ?? [], check: checksOf(name)[task] ?? null };
}
export function readTaskFile(name: string, task: string, file: string): string {
  readTask(name, task);
  const bytes = readFileSync(inside(taskHome(name, task), file));
  return bytes.subarray(0, 8000).includes(0) ? `Not a text file. ${bytes.length.toLocaleString('en-US')} bytes.` : bytes.toString('utf8');
}
export async function writeTask(name: string, task: string, files: ReadonlyArray<{ path: string; content: string }>, sources: ReadonlyArray<string>, records: Records = new Map()): Promise<void> {
  getDataset(name, 'harbor');
  own(name);
  const folder = taskHome(name, task);
  // A compose file could mount folders of this computer into the container.
  if (files.some((file) => /compose[^/]*\.ya?ml$/i.test(file.path))) { throw new Error('Compose files are not allowed. Use environment/Dockerfile.'); }
  const targets = files.map((file) => ({ to: inside(folder, file.path), content: file.content }));
  saveRecords(name, sources, records);
  for (const { to, content } of targets) { write(to, content); }
  const known = sourcesOf(name);
  writeJson(sourcesFile(name), { ...known, [task]: [...new Set([...(known[task] ?? []), ...sources])] });
  // The task is another one now, so what was said about the old one does not hold.
  const { [task]: _, ...checks } = checksOf(name);
  writeJson(checksFile(name), checks);
  keep(home(name), `Wrote the task ${task}`);
}
/** Written by others, so our own rules on form do not apply. */
export const isImported = (name: string, task: string): boolean => (sourcesOf(name)[task] ?? []).some((s) => s.startsWith('harbor:'));
export function saveCheck(name: string, task: string, check: Check): void {
  // It may have been deleted while the check ran.
  getDataset(name);
  writeJson(checksFile(name), { ...checksOf(name), [task]: check });
}
export function removeTask(name: string, task: string): void {
  own(name);
  readTask(name, task);
  rmSync(taskHome(name, task), { recursive: true });
  keep(home(name), `Removed the task ${task}`);
}

// Versions

export const datasetVersions = (name: string): Array<Version> => { getDataset(name); return versionsOf(home(name)); };
export const datasetChanges = (name: string, id: string): Changes => changesIn(home(name), getDataset(name).kind, id);
export const scoresFile = (name: string): string => join(home(name), 'scores.json');
// Datasets from before there were versions, and files that somebody changed by hand.
everyone(() => { for (const { name } of listDatasets()) { keep(home(name), existsSync(join(home(name), '.git')) ? 'Changed outside Groundwork' : 'As it was when versions began'); } });
