import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Tokenizer } from '@huggingface/tokenizers';
import { arr, compile, map, num, obj, str } from '@earendil-works/pi-schema';
import { DATA } from './files.ts';
import { findDatasets, findTables, harborSets, isNamed, topTables } from './hubs.ts';
import type { Entry } from './hubs.ts';
import { messageOf, open, read } from './shapes.ts';
import type { Hub, HubDataset, HubSearch } from './shapes.ts';

/**
 * A small search engine for the public datasets, on this computer. It asks no language model. Each dataset is kept with its words,
 * for whoever knows what it is called, and with a vector of its meaning, for whoever describes it in other words.
 */
const MOST = 30, MOST_TABLES = 100_000, WEEK = 7 * 86_400_000;
/** A word in fewer datasets than this may be misspelled, and only a word in more can be what was meant. */
const COMMON = 20;
/** A dataset scores how close its meaning is, from -1 to 1, plus up to `WORDS` for the words it holds. Below the floor it does not fit. */
const WORDS = 0.5, FLOOR = 0.45;
const STOP = new Set('a an the of for to in on at by and or with from about me my i we you give get find show want need all any some that which are is be it its this these those related dataset datasets data please can could would like looking search'.split(' '));

/** potion-base-8M by Minish, MIT license: one vector for each piece of a word, and a text is their mean. So it needs no neural network, only 30 MB that are fetched once. */
const MODEL = 'https://huggingface.co/minishlab/potion-base-8M/resolve/bf8b056651a2c21b8d2565580b8569da283cab23', HOME = join(DATA, 'potion-base-8M');
const headShape = compile(obj({ embeddings: obj({ shape: arr(num()), data_offsets: arr(num()) }, open) }, open)), piecesShape = compile(obj({ model: obj({ vocab: map(num()) }, open) }, open));
type Embed = (text: string) => Float32Array;
async function fileOf(name: string): Promise<Buffer> {
  const path = join(HOME, name);
  if (!existsSync(path)) {
    const response = await fetch(`${MODEL}/${name}`, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) { throw new Error(`The model for the search cannot be fetched from Hugging Face: error ${response.status}.`); }
    mkdirSync(HOME, { recursive: true }); writeFileSync(`${path}.tmp`, Buffer.from(await response.arrayBuffer())); renameSync(`${path}.tmp`, path);
  }
  return readFileSync(path);
}
let model: Promise<Embed> | null = null;
function embedder(): Promise<Embed> {
  model ??= (async () => {
    const [file, words] = await Promise.all([fileOf('model.safetensors'), fileOf('tokenizer.json')]);
    // A safetensors file: the length of a description, the description, then the numbers.
    const head = Number(file.readBigUInt64LE(0)), start = file.byteOffset + 8 + head, { shape: [, size = 0], data_offsets: [from = 0, to = 0] } = read(headShape, JSON.parse(file.subarray(8, 8 + head).toString()), 'The model').embeddings;
    const vectors = new Float32Array(file.buffer.slice(start + from, start + to)), pieces = read(piecesShape, JSON.parse(words.toString()), 'The words of the model'), tokenizer = new Tokenizer(pieces, {}), unknown = pieces.model.vocab['[UNK]'];
    return (text: string) => {
      const sum = new Float32Array(size);
      for (const id of tokenizer.encode(text.slice(0, 2000), { add_special_tokens: false }).ids) { if (id !== unknown) { for (let k = 0, at = id * size; k < size; k++) { sum[k] += vectors[at + k]; } } }
      const length = Math.hypot(...sum) || 1;
      return sum.map((v) => v / length);
    };
  })();
  model.catch(() => { model = null; });
  return model;
}

function create() {
  mkdirSync(DATA, { recursive: true });
  const db = new DatabaseSync(join(DATA, 'search.sqlite'));
  db.exec(`create table if not exists sets (n integer primary key, hub text not null, id text not null, description text not null, facts text not null, vector blob not null, at integer not null, unique (hub, id));
    create virtual table if not exists words using fts5(name, description, more, content = '', contentless_delete = 1, tokenize = 'unicode61');
    create virtual table if not exists vocabulary using fts5vocab(words, 'row');
    create table if not exists listed (hub text primary key, at integer not null);`);
  return {
    db,
    save: db.prepare('insert into sets (hub, id, description, facts, vector, at) values (?, ?, ?, ?, ?, ?) on conflict (hub, id) do update set description = excluded.description, facts = excluded.facts, vector = excluded.vector, at = excluded.at returning n'),
    index: db.prepare('insert or replace into words (rowid, name, description, more) values (?, ?, ?, ?)'),
    gone: db.prepare('delete from words where rowid in (select n from sets where hub = ? and at < ?)'), forget: db.prepare('delete from sets where hub = ? and at < ?'),
    vectors: db.prepare('select n, vector from sets where hub = ? order by n'), set: db.prepare('select id, description, facts from sets where n = ?'),
    match: db.prepare('select w.rowid n from words w join sets s on s.n = w.rowid where words match ? and s.hub = ?'),
    known: db.prepare('select doc from vocabulary where term = ?'), common: db.prepare('select term, doc from vocabulary where doc >= ?'),
    listed: db.prepare("select at from listed where hub = 'huggingface'"), list: db.prepare("insert or replace into listed (hub, at) values ('huggingface', ?)"),
  };
}
let index: ReturnType<typeof create> | null = null;
const kept = () => (index ??= create());
/** What a search needs of all datasets at once. Read again after a change. */
const held = new Map<Hub, { rows: Int32Array; vectors: Int8Array }>();
let vocabulary: Map<string, number> | null = null;

/** Of `more` every word is found, but only its start counts for the meaning: a long text is about everything. */
function put(hub: Hub, sets: ReadonlyArray<Entry>, embed: Embed, at = Date.now()): void {
  const { db, save, index: words } = kept();
  db.exec('begin');
  try {
    for (const { it, more } of sets) {
      const name = it.id.replaceAll(/([a-z])([A-Z])/g, '$1 $2').replaceAll(/[^\p{L}\p{N}]+/gu, ' '), vector = Int8Array.from(embed(`${name}. ${it.description}. ${more.slice(0, 600)}`), (v) => Math.round(v * 127));
      words.run(Number(save.get(hub, it.id, it.description, JSON.stringify(it.facts), new Uint8Array(vector.buffer), at)?.['n']), name, it.description, more);
    }
    db.exec('commit');
  } catch (error) { db.exec('rollback'); throw error; }
  held.delete(hub); vocabulary = null;
}
/** What the hub does not list any more. */
function drop(hub: Hub, before: number): void { kept().gone.run(hub, before); kept().forget.run(hub, before); held.delete(hub); vocabulary = null; }

let listing: Promise<void> | null = null, tried = 0;
/** Reads the most downloaded tables of Hugging Face into the index, and again after a week. It takes a minute, and no search waits for it. */
export function listTables(): Promise<void> {
  const start = Date.now();
  if (listing || start - tried < 600_000 || start - Number(kept().listed.get()?.['at'] ?? 0) < WEEK) { return listing ?? Promise.resolve(); }
  tried = start;
  listing = (async () => {
    const embed = await embedder();
    for await (const page of topTables(MOST_TABLES)) { put('huggingface', page, embed); }
    drop('huggingface', start); kept().list.run(start);
  })().finally(() => { listing = null; });
  return listing;
}

/** How many letters to add, drop, change or swap to get from one word to the other. Counts no further than `most`. */
function distance(a: string, b: string, most: number): number {
  let before: Array<number> = [], last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + 1 : Infinity;
      row.push(Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + Number(a[i - 1] !== b[j - 1]), swapped));
    }
    if (Math.min(...row) > most) { return most + 1; }
    before = last; last = row;
  }
  return last[b.length];
}
/** A word that the index hardly knows becomes the closest one that it knows well: rather one with the same first letter, then the more common one. */
function spelled(word: string): string {
  const known = Number(kept().known.get(word)?.['doc'] ?? 0), most = word.length < 8 ? 1 : 2;
  if (word.length < 4 || /\d/.test(word) || known >= COMMON) { return word; }
  vocabulary ??= new Map(kept().common.all(COMMON).map((row) => [String(row['term']), Number(row['doc'])]));
  let best = word, least = Infinity, often = 0;
  for (const [term, docs] of vocabulary) {
    if (docs < known * 50 || Math.abs(term.length - word.length) > most) { continue; }
    const letters = distance(word, term, most), far = 2 * letters + Number(term[0] !== word[0]);
    if (letters <= most && (far < least || (far === least && docs > often))) { best = term; least = far; often = docs; }
  }
  return best;
}
/** A long word also finds its other endings, a short one only its plural. */
const forms = (word: string): string => (word.length > 5 ? `"${word.replace(/(ies|es|s|y)$/, '')}"*` : `"${word}" OR "${word.endsWith('s') ? word.slice(0, -1) : `${word}s`}"`);

const factsShape = compile(arr(str()));
function look(hub: Hub, typed: ReadonlyArray<string>, words: ReadonlyArray<string>, embed: Embed): Array<HubDataset> {
  const about = embed(words.join(' ')), size = about.length, { match, set } = kept();
  let all = held.get(hub);
  if (!all) {
    const found = kept().vectors.all(hub), rows = new Int32Array(found.length), vectors = new Int8Array(found.length * size);
    found.forEach((row, at) => { const vector = row['vector']; rows[at] = Number(row['n']); if (ArrayBuffer.isView(vector) && vector.byteLength === size) { vectors.set(new Int8Array(vector.buffer, vector.byteOffset, size), at * size); } });
    all = { rows, vectors }; held.set(hub, all);
  }
  // A rare word says more than a common one.
  const { rows, vectors } = all, cover = new Map<number, number>();
  let whole = 0;
  words.forEach((word, at) => {
    // What was typed is looked for as well: it may be a name.
    const found = match.all(typed[at] === word ? forms(word) : `${forms(word)} OR "${typed[at]}"`, hub), worth = Math.log(1 + rows.length / (found.length + 1));
    whole += worth;
    for (const row of found) { const n = Number(row['n']); cover.set(n, (cover.get(n) ?? 0) + worth); }
  });
  const fitting: Array<{ n: number; score: number }> = [];
  for (let at = 0; at < rows.length; at++) {
    let close = 0;
    for (let k = 0, from = at * size; k < size; k++) { close += vectors[from + k] * about[k]; }
    const score = close / 127 + (WORDS * (cover.get(rows[at]) ?? 0)) / (whole || 1);
    if (score >= FLOOR) { fitting.push({ n: rows[at], score }); }
  }
  return fitting.sort((a, b) => b.score - a.score).slice(0, MOST).flatMap(({ n }) => { const row = set.get(n); return row ? [{ hub, id: String(row['id']), description: String(row['description']), facts: read(factsShape, JSON.parse(String(row['facts'])), 'The index') }] : []; });
}

let harborIndexed = -1;
/** `searched` says what was looked for when that differs from what was typed. */
export async function searchDatasets(hub: Hub, text: string): Promise<HubSearch> {
  const wanted = text.trim(), typed = (wanted.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOP.has(word));
  void listTables().catch((error: unknown) => console.error('[find]', messageOf(error)));
  if (!typed.length || isNamed(wanted)) { return { searched: [], found: await findDatasets(hub, wanted) }; }
  const embed = await embedder();
  if (hub === 'harbor') {
    const { changes, sets } = await harborSets(), at = Date.now();
    if (changes !== harborIndexed) { put(hub, sets, embed, at); drop(hub, at); harborIndexed = changes; }
  }
  const words = typed.map(spelled), searched = words.join(' ');
  // The index holds only the tables that are downloaded most. Hugging Face itself finds others, by the words in their names.
  if (hub === 'huggingface') { put(hub, (await Promise.all([...new Set([searched, ...words.slice(0, 3)])].map((word) => findTables(word).catch(() => [])))).flat(), embed); }
  return { searched: searched === wanted.toLowerCase() ? [] : [searched], found: look(hub, typed, words, embed) };
}
