import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { checkSources, search } from './connectors.ts';
import type { Query } from './connectors.ts';
import { DATA, folders, inside, readJson, readJsonl, safeName, toJsonl, write, writeJson } from './files.ts';
import { checksShape, datasetShape, rowShape, stringLists } from './shapes.ts';
import type { Changes, Check, Dataset, JsonObject, Kind, Row, Spread, Task, TaskPage, Version } from './shapes.ts';
import { changesIn, keep, versionsOf } from './versions.ts';

const HOME = join(DATA, 'datasets');
export const TASK_FILES = ['README.md', 'instruction.md', 'task.toml', 'environment/Dockerfile', 'tests/test.sh', 'solution/solve.sh'];
const amount = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const home = (name: string) => join(HOME, safeName(name));
const rowsFile = (name: string) => join(home(name), 'rows.jsonl');
export const taskHome = (name: string, task: string) => join(home(name), 'tasks', safeName(task));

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
export const listDatasets = (): Array<Dataset & { size: number }> =>
  folders(HOME).filter((name) => existsSync(join(HOME, name, 'dataset.json'))).map((name) => {
    const dataset = getDataset(name);
    return { ...dataset, size: dataset.kind === 'table' ? readRows(name).length : folders(join(home(name), 'tasks')).length };
  });

// Tables

export const readRows = (name: string): Array<Row> => { getDataset(name, 'table'); return readJsonl(rowsFile(name), rowShape); };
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
export function addRows(name: string, added: ReadonlyArray<NewRow>): Array<Row> {
  const rows = readRows(name);
  for (const { data, sources } of added) {
    checkSources(sources);
    if ('id' in data || 'sources' in data) { throw new Error('"id" and "sources" are kept by the system. Choose other column names.'); }
  }
  let next = rows.reduce((most, row) => Math.max(most, Number(row.id.slice(1))), 0);
  const made = added.map(({ data, sources }): Row => ({ id: `r${++next}`, ...data, sources }));
  write(rowsFile(name), toJsonl([...rows, ...made]));
  keep(home(name), `Added ${amount(made.length, 'row')}`);
  return made;
}

/** Fills columns straight from records, so nothing is retyped or made up by a model. `{field}` in a template stands for a field. */
export function importRecords(name: string, system: string, query: Query & { ids?: Array<string> | undefined }, columns: Record<string, string>, limit: number): { added: Array<Row>; skipped: number } {
  const used = new Set(readRows(name).flatMap((row) => row.sources));
  const wanted = query.ids && new Set(query.ids);
  let skipped = 0;
  const added: Array<NewRow> = [];
  for (const record of search(system, query)) {
    if (added.length >= limit) { break; }
    if (wanted && !wanted.has(record.id)) { continue; }
    const source = `${system}:${record.id}`;
    let empty = used.has(source);
    const data = Object.fromEntries(Object.entries(columns).map(([column, template]) => [column, template.replaceAll(/\{(\w+)\}/g, (_, field: string) => {
      const value = record[field];
      if (value === undefined || value === null || value === '') { empty = true; return ''; }
      return typeof value === 'string' ? value : JSON.stringify(value);
    })]));
    if (empty) { skipped++; }
    else { added.push({ data, sources: [source] }); }
  }
  return { added: addRows(name, added), skipped };
}
export function updateRows(name: string, changes: ReadonlyArray<{ id: string; data: JsonObject }>): number {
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
  const rows = readRows(name), gone = new Set(ids), left = rows.filter((row) => !gone.has(row.id));
  write(rowsFile(name), toJsonl(left));
  keep(home(name), `Removed ${amount(rows.length - left.length, 'row')}`);
  return rows.length - left.length;
}

/** Rows that share a source or a group stay together, so the test never holds something the model was trained on. */
export function split(name: string, share: number, groupBy?: string): { train: number; test: number } {
  const rows = readRows(name), parent = new Map<string, string>();
  const top = (x: string): string => { const up = parent.get(x) ?? x; if (up === x) { return x; } const root = top(up); parent.set(x, root); return root; };
  for (const row of rows) { for (const mark of [...row.sources, ...(groupBy ? [`=${JSON.stringify(row[groupBy] ?? row.id)}`] : [])]) { parent.set(top(row.id), top(mark)); } }
  const groups = Map.groupBy(rows, (row) => top(row.id));
  // Ordered by a hash, so the same rows are split the same way each time.
  const mixed = [...groups].sort(([a], [b]) => hash(a).localeCompare(hash(b)));
  let test = 0;
  for (const [, members] of mixed) {
    const held = test + members.length <= Math.round(rows.length * share);
    if (held) { test += members.length; }
    for (const row of members) { row['split'] = held ? 'test' : 'train'; }
  }
  write(rowsFile(name), toJsonl(rows));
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
const sourcesOf = (name: string): Record<string, Array<string>> => readJson(sourcesFile(name), stringLists) ?? {};
export function listTasks(name: string): Array<Task> {
  getDataset(name, 'harbor');
  const checks = checksOf(name);
  return folders(join(home(name), 'tasks')).map((task) => {
    const readme = join(taskHome(name, task), 'README.md');
    const title = existsSync(readme) ? /^#\s+(.+)$/m.exec(readFileSync(readme, 'utf8'))?.[1] : undefined;
    return { name: task, title: title ?? task, check: checks[task] ?? null };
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
  return { name: task, readme: text('README.md'), instruction: text('instruction.md'), files: filesIn(folder), sources: sourcesOf(name)[task] ?? [], check: checksOf(name)[task] ?? null };
}
export function readTaskFile(name: string, task: string, file: string): string {
  readTask(name, task);
  return readFileSync(inside(taskHome(name, task), file), 'utf8');
}
export function writeTask(name: string, task: string, files: ReadonlyArray<{ path: string; content: string }>, sources: ReadonlyArray<string>): void {
  getDataset(name, 'harbor');
  checkSources(sources);
  const folder = taskHome(name, task);
  // A compose file could mount folders of this computer into the container.
  if (files.some((file) => /compose[^/]*\.ya?ml$/i.test(file.path))) { throw new Error('Compose files are not allowed. Use environment/Dockerfile.'); }
  const targets = files.map((file) => ({ to: inside(folder, file.path), content: file.content }));
  for (const { to, content } of targets) { write(to, content); }
  const known = sourcesOf(name);
  writeJson(sourcesFile(name), { ...known, [task]: [...new Set([...(known[task] ?? []), ...sources])] });
  // The task is another one now, so what was said about the old one does not hold.
  const { [task]: _, ...checks } = checksOf(name);
  writeJson(checksFile(name), checks);
  keep(home(name), `Wrote the task ${task}`);
}
export function saveCheck(name: string, task: string, check: Check): void {
  writeJson(checksFile(name), { ...checksOf(name), [task]: check });
}
export function removeTask(name: string, task: string): void {
  readTask(name, task);
  rmSync(taskHome(name, task), { recursive: true });
  keep(home(name), `Removed the task ${task}`);
}

// Versions

export const datasetVersions = (name: string): Array<Version> => { getDataset(name); return versionsOf(home(name)); };
export const datasetChanges = (name: string, id: string): Changes => changesIn(home(name), getDataset(name).kind, id);
export const scoresFile = (name: string): string => join(home(name), 'scores.json');
// Datasets from before there were versions, and files that somebody changed by hand.
for (const name of folders(HOME)) { if (existsSync(join(HOME, name, 'dataset.json'))) { keep(join(HOME, name), existsSync(join(HOME, name, '.git')) ? 'Changed outside Groundwork' : 'As it was when versions began'); } }
