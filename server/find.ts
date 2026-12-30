import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Tokenizer } from '@huggingface/tokenizers';
import { connect, Index, rerankers } from '@lancedb/lancedb';
import type { Table } from '@lancedb/lancedb';
import { arr, compile, map, num, obj, str } from '@earendil-works/pi-schema';
import { DATA, readJson, writeJson } from './files.ts';
import { findDatasets, findKaggle, findTables, harborSets, isNamed, topKaggle, topTables } from './hubs.ts';
import type { Entry } from './hubs.ts';
import { messageOf, open, read, strings } from './shapes.ts';
import type { Hub, HubSearch } from './shapes.ts';

/**
 * The search for the public datasets, on this computer. It asks no language model. LanceDB keeps each dataset with its words,
 * for whoever knows what it is called, and with a vector of its meaning, for whoever describes it in other words. It ranks once
 * by the words (BM25) and once by the meaning, and merges the two lists by rank. What is typed wrong is corrected here, before LanceDB is asked.
 */
const MOST = 30, EACH = 50, MOST_TABLES = 100_000, WEEK = 7 * 86_400_000, HUBS: ReadonlyArray<Hub> = ['huggingface', 'harbor', 'kaggle'], HOME_INDEX = join(DATA, 'search');
/** LanceDB reads a table through a buffer of 2 GB at most, and fills much of it in each search by meaning. With 8 MB a search takes a few milliseconds more and the app some 150 MB less. */
process.env['LANCE_DEFAULT_IO_BUFFER_SIZE'] ??= String(8 * 1024 * 1024);
/** A word in fewer datasets than this may be misspelled, and only a word in more can be what was meant. */
const COMMON = 20;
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
export function embedder(): Promise<Embed> {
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

type Row = { id: string; description: string; facts: string; text: string; vector: Array<number>; at: number };
const rowsShape = compile(arr(obj({ id: str(), description: str(), facts: str(), text: str() }, open))), idsShape = compile(arr(obj({ id: str() }, open)));
async function create() {
  mkdirSync(HOME_INDEX, { recursive: true });
  const db = await connect(HOME_INDEX), names = new Set(await db.tableNames()), tables = new Map<Hub, Table>();
  for (const hub of HUBS) { if (names.has(hub)) { tables.set(hub, await db.openTable(hub)); } }
  return { db, tables, merge: await rerankers.RRFReranker.create() };
}
let index: ReturnType<typeof create> | null = null;
const kept = () => (index ??= create());
let writing: Promise<unknown> = Promise.resolve();
/** One change of the index at a time. */
function write<T>(change: () => Promise<T>): Promise<T> { const next = writing.then(change, change); writing = next.catch(() => null); return next; }

/** What is known of a hub beside its table: when all of it was read, and in how many of its datasets each word is, for the spelling. */
const noteShape = compile(obj({ at: num(), words: map(num()) }, open)), notes = new Map<Hub, { at: number; words: Map<string, number> }>();
function note(hub: Hub): { at: number; words: Map<string, number> } {
  let it = notes.get(hub);
  if (!it) {
    const path = join(HOME_INDEX, `${hub}.json`), saved = existsSync(path) ? read(noteShape, JSON.parse(readFileSync(path, 'utf8')), 'The notes of the search') : { at: 0, words: {} };
    it = { at: saved.at, words: new Map(Object.entries(saved.words)) }; notes.set(hub, it);
  }
  return it;
}
let vocabulary: Map<string, number> | null = null;

/** Of `more` every word is found, but only its start counts for the meaning: a long text is about everything. `words` counts in how many datasets each word is. */
function put(hub: Hub, sets: ReadonlyArray<Entry>, embed: Embed, words?: Map<string, number>, at = Date.now()): Promise<void> {
  return write(async () => {
    const { db, tables } = await kept(), table = tables.get(hub);
    const rows: Array<Row> = [...new Map(sets.map((entry) => [entry.it.id, entry])).values()].map(({ it, more }) => {
      const name = it.id.replaceAll(/([a-z])([A-Z])/g, '$1 $2').replaceAll(/[^\p{L}\p{N}]+/gu, ' '), text = `${name}. ${it.description}. ${more}`;
      for (const word of new Set(words ? text.toLowerCase().match(/[\p{L}\p{N}]+/gu) : [])) { words?.set(word, (words.get(word) ?? 0) + 1); }
      return { id: it.id, description: it.description, facts: JSON.stringify(it.facts), text, vector: Array.from(embed(`${name}. ${it.description}. ${more.slice(0, 600)}`)), at };
    });
    if (rows.length === 0) { return; }
    if (table) { await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute(rows); return; }
    const made = await db.createTable(hub, rows, { mode: 'overwrite' });
    // What comes after the index is made is found as well, and joins it in `settle`.
    await made.createIndex('text', { config: Index.fts() });
    tables.set(hub, made);
  });
}
/** After all of a hub was read: what it does not list any more goes, and its words are kept for the spelling. */
function settle(hub: Hub, start: number, words: Map<string, number>): Promise<void> {
  return write(async () => {
    const table = (await kept()).tables.get(hub), path = join(HOME_INDEX, `${hub}.json`);
    if (!table) { return; }
    await table.delete(`at < ${start}`);
    // Three times: the first makes one file of the new rows and adds them to the index of words, the second joins that file with the rest, and only the third finds all before it old, and removes it.
    await table.optimize(); await table.optimize(); await table.optimize({ cleanupOlderThan: new Date() });
    writeFileSync(`${path}.tmp`, JSON.stringify({ at: start, words: Object.fromEntries(words) })); renameSync(`${path}.tmp`, path);
    notes.set(hub, { at: start, words }); vocabulary = null;
  });
}

const TOP: Record<'huggingface' | 'kaggle', (from: number) => AsyncGenerator<Array<Entry>>> = { huggingface: () => topTables(MOST_TABLES), kaggle: topKaggle }, listing = new Map<Hub, Promise<void>>(), tried = new Map<Hub, number>();
/** How far the read of Kaggle came. It takes 20 minutes, so a server that starts again goes on from there, and not from the first page. */
const PART = join(HOME_INDEX, 'kaggle.part.json'), partShape = compile(obj({ start: num(), pages: num(), words: map(num()) }, open));
/** Reads the most downloaded tables of Hugging Face, or the most voted datasets of Kaggle, into the index, and again a week after that read began. It takes minutes, and no search waits for it. */
export function listTop(hub: keyof typeof TOP): Promise<void> {
  const now = Date.now(), running = listing.get(hub);
  if (running || now - (tried.get(hub) ?? 0) < 600_000 || now - note(hub).at < WEEK) { return running ?? Promise.resolve(); }
  tried.set(hub, now);
  const next = (async () => {
    const embed = await embedder(), kept = hub === 'kaggle' ? readJson(PART, partShape) : null, { start, pages, words: counted } = kept && now - kept.start < WEEK ? kept : { start: now, pages: 0, words: {} };
    const words = new Map(Object.entries(counted));
    let done = pages;
    for await (const page of TOP[hub](pages)) {
      await put(hub, page, embed, words);
      if (hub === 'kaggle') { writeJson(PART, { start, pages: ++done, words: Object.fromEntries(words) }); }
    }
    await settle(hub, start, words);
    if (hub === 'kaggle') { rmSync(PART, { force: true }); }
  })().finally(() => { listing.delete(hub); });
  listing.set(hub, next);
  return next;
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
  if (!vocabulary) { vocabulary = new Map(); for (const hub of HUBS) { for (const [term, sets] of note(hub).words) { vocabulary.set(term, (vocabulary.get(term) ?? 0) + sets); } } }
  const known = vocabulary.get(word) ?? 0, most = word.length < 8 ? 1 : 2;
  if (word.length < 4 || /\d/.test(word) || known >= COMMON) { return word; }
  let best = word, least = Infinity, often = 0;
  for (const [term, docs] of vocabulary) {
    if (docs < COMMON || docs < known * 50 || Math.abs(term.length - word.length) > most) { continue; }
    const letters = distance(word, term, most), far = 2 * letters + Number(term[0] !== word[0]);
    if (letters <= most && (far < least || (far === least && docs > often))) { best = term; least = far; often = docs; }
  }
  return best;
}

/** Those that the index does not hold yet. */
async function unknown(hub: Hub, sets: ReadonlyArray<Entry>): Promise<Array<Entry>> {
  const table = (await kept()).tables.get(hub);
  if (!table || sets.length === 0) { return [...sets]; }
  const rows: Array<unknown> = await table.query().where(`id in (${sets.map(({ it }) => `'${it.id.replaceAll("'", "''")}'`).join(', ')})`).select(['id']).toArray(), held = new Set(read(idsShape, rows, 'The index').map((row) => row.id));
  return sets.filter(({ it }) => !held.has(it.id));
}
/** The 50 best by the words and the 50 closest in meaning, merged by their ranks in the two lists. A rank says nothing beside another hub, so `fits` adds the share of the words that a dataset has to the closeness of its meaning. */
async function look(hub: Hub, text: string, wanted: ReadonlyArray<string>, embed: Embed): Promise<Pick<HubSearch, 'found' | 'fits'>> {
  const about = embed(wanted.join(' '));
  const { tables, merge } = await kept(), table = tables.get(hub);
  if (!table) { return { found: [], fits: [] }; }
  // Every column comes back, because LanceDB warns on each search that names its columns.
  const words = table.query().fullTextSearch(text, { columns: 'text' });
  // A request of words that the model does not know has no meaning to be close to.
  const rows: Array<unknown> = await (about.some((part) => part !== 0) ? words.nearestTo(about).distanceType('cosine').rerank(merge) : words).limit(EACH).toArray();
  const best = read(rowsShape, rows.slice(0, MOST), 'The index');
  return {
    found: best.map((row) => ({ hub, id: row.id, description: row.description, facts: read(strings, JSON.parse(row.facts), 'The index') })),
    fits: best.map((row) => { const held = row.text.toLowerCase(); return embed(row.text).reduce((sum, v, k) => sum + v * about[k], 0) + wanted.filter((word) => held.includes(word)).length / wanted.length; }),
  };
}

let harbor = { changes: -1, indexed: Promise.resolve() };
/**
 * A match that fits less than this is weak. Measured on 30 December 2026 with 14 searches on all three hubs: of two or three words, what fitted was mostly above 0.8 and noise below.
 * A dataset rarely has most words of a longer search, so there what fits begins at 0.6.
 */
const leastFor = (words: ReadonlyArray<string>): number => (words.length > 3 ? 0.6 : 0.8);
/** `searched` says what was looked for when that differs from what was typed. */
export async function searchDatasets(hub: Hub, text: string): Promise<HubSearch> {
  const wanted = text.trim(), typed = (wanted.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOP.has(word));
  // Kaggle is read only once somebody searches it, because that starts its program 500 times. The page Datasets asks it for the first text that is typed.
  for (const top of hub === 'kaggle' ? ['huggingface', 'kaggle'] as const : ['huggingface'] as const) { void listTop(top).catch((error: unknown) => console.error('[find]', messageOf(error))); }
  if (!typed.length || isNamed(wanted)) { const found = await findDatasets(hub, wanted); return { searched: [], found, fits: found.map((d) => (d.id.toLowerCase() === wanted.toLowerCase() ? 2 : 1)), least: 0 }; }
  const embed = await embedder();
  if (hub === 'harbor') {
    const { changes, sets } = await harborSets(), start = Date.now(), words = new Map<string, number>();
    if (changes !== harbor.changes) { harbor = { changes, indexed: put(hub, sets, embed, words, start).then(() => settle(hub, start, words)) }; harbor.indexed.catch(() => { harbor.changes = -1; }); }
    await harbor.indexed;
  }
  const words = typed.map(spelled), searched = words.join(' ');
  // The index holds only what a hub lists first. The hub itself finds others, Hugging Face by the words in their names, and they are kept. Kaggle is asked once, because its program takes a second to answer.
  if (hub !== 'harbor') {
    const asked = hub === 'kaggle' ? [findKaggle(searched)] : [...new Set([searched, ...words.slice(0, 3)])].map((word) => findTables(word));
    const others = await unknown(hub, (await Promise.all(asked.map((answer) => answer.catch(() => [])))).flat());
    if (others.length) { await put(hub, others, embed); }
  }
  // What was typed is looked for as well: it may be a name.
  return { searched: searched === wanted.toLowerCase() ? [] : [searched], ...await look(hub, [...new Set([...words, ...typed])].join(' '), words, embed), least: leastFor(words) };
}
