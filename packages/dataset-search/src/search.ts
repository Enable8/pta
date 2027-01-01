import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { connect, Index, rerankers } from '@lancedb/lancedb';
import type { Table } from '@lancedb/lancedb';
import { arr, compile, map, num, obj, str } from '@earendil-works/pi-schema';
import { messageOf, open, read, readJson, writeJson } from './files.ts';
import { embedder } from './meaning.ts';
import type { Embed } from './meaning.ts';
import { spelled } from './spelling.ts';
import type { Entry, Hub, HubMaker, IndexStatus, SearchResult } from './types.ts';

/**
 * The search for public datasets, on this computer. It asks no language model. LanceDB keeps each dataset with its words,
 * for whoever knows what it is called, and with a vector of its meaning, for whoever describes it in other words. It ranks once
 * by the words (BM25) and once by the meaning, and merges the two lists by rank. What is typed wrong is corrected here, before LanceDB is asked.
 */
const MOST = 30,
  EACH = 50,
  WEEK = 7 * 86_400_000;
const STOP = new Set(
  'a an the of for to in on at by and or with from about me my i we you give get find show want need all any some that which are is be it its this these those related dataset datasets data please can could would like looking search'.split(
    ' ',
  ),
);
/** Whether this is the link or the full name of one dataset, and not a search. */
const isNamed = (text: string): boolean => /^(https?:\/\/\S+|[\w.-]+\/[\w.-]+)$/.test(text);
/**
 * A match that fits less than this is weak. Measured on 30 December 2026 with 14 searches on all three hubs: of two or three words, what fitted was mostly above 0.8 and noise below.
 * A dataset rarely has most words of a longer search, so there what fits begins at 0.6.
 */
const leastFor = (words: ReadonlyArray<string>): number => (words.length > 3 ? 0.6 : 0.8);

type Row = { id: string; description: string; facts: string; text: string; vector: Array<number>; at: number };
/** What is known of a hub beside its table: when all of it was read, and in how many of its datasets each word is, for the spelling. */
interface Note {
  at: number;
  words: Map<string, number>;
}
const rowsShape = compile(arr(obj({ id: str(), description: str(), facts: str(), text: str() }, open))),
  idsShape = compile(arr(obj({ id: str() }, open))),
  factsShape = compile(arr(str()));
const noteShape = compile(obj({ at: num(), words: map(num()) }, open)),
  partShape = compile(obj({ start: num(), pages: num(), words: map(num()) }, open));

export interface DatasetSearch<Id extends string> {
  /** Finds up to 30 datasets of one hub, the closest first. A link, an `owner/name` or no text at all goes to the hub itself. Starts the full reads that are due, and does not wait for those. */
  find: (hub: Id, text: string) => Promise<SearchResult<Id>>;
  /** The hub and the id that a link leads to. Any other text is taken for an id in `hub`. */
  named: (hub: Id, text: string) => { hub: Id; id: string };
  /** Reads what a hub lists first into the index, if that is due, and ends when it is there. `find` does this by itself. */
  index: (hub: Id) => Promise<void>;
  /** How far the index of a hub is. */
  status: (hub: Id) => Promise<IndexStatus>;
}
/** `folder` keeps the index, the model and the lists of the hubs. Only one process may use it at a time. `onError` takes what fails beside a search. */
export function createDatasetSearch<Id extends string>({
  folder,
  hubs: makers,
  onError = (error, hub) => console.error(`[dataset-search] ${hub}:`, messageOf(error)),
}: {
  folder: string;
  hubs: ReadonlyArray<HubMaker<Id>>;
  onError?: (error: unknown, hub: Id) => void;
}): DatasetSearch<Id> {
  const home = join(folder, 'search'),
    model = embedder(join(folder, 'potion-base-8M'));
  const hubs = new Map<Id, Hub<Id>>();
  for (const make of makers) {
    const hub: Hub<Id> = make({ folder, onError: (error) => onError(error, hub.id) });
    hubs.set(hub.id, hub);
  }
  function hubOf(id: Id): Hub<Id> {
    const hub = hubs.get(id);
    if (!hub) {
      throw new Error(`There is no hub "${id}". There is: ${[...hubs.keys()].join(', ')}.`);
    }
    return hub;
  }

  async function create() {
    // LanceDB reads a table through a buffer of 2 GB at most, and fills much of it in each search by meaning. With 8 MB a search takes a few milliseconds more and the process some 150 MB less.
    process.env['LANCE_DEFAULT_IO_BUFFER_SIZE'] ??= String(8 * 1024 * 1024);
    mkdirSync(home, { recursive: true });
    const db = await connect(home),
      names = new Set(await db.tableNames()),
      tables = new Map<Id, Table>();
    for (const id of hubs.keys()) {
      if (names.has(id)) {
        tables.set(id, await db.openTable(id));
      }
    }
    return { db, tables, merge: await rerankers.RRFReranker.create() };
  }
  let index: ReturnType<typeof create> | null = null;
  const kept = () => (index ??= create());
  let writing: Promise<unknown> = Promise.resolve();
  /** One change of the index at a time. */
  function change<T>(work: () => Promise<T>): Promise<T> {
    const next = writing.then(work, work);
    writing = next.catch(() => null);
    return next;
  }

  const notes = new Map<Id, Note>(),
    noteFile = (hub: Id) => join(home, `${hub}.json`);
  let vocabulary: Map<string, number> | null = null;
  function note(hub: Id): Note {
    let it = notes.get(hub);
    if (!it) {
      const saved = readJson(noteFile(hub), noteShape);
      it = { at: saved?.at ?? 0, words: new Map(Object.entries(saved?.words ?? {})) };
      notes.set(hub, it);
    }
    return it;
  }
  /** In how many datasets of all hubs each word is. */
  function wordsKnown(): Map<string, number> {
    if (!vocabulary) {
      vocabulary = new Map();
      for (const hub of hubs.keys()) {
        for (const [term, sets] of note(hub).words) {
          vocabulary.set(term, (vocabulary.get(term) ?? 0) + sets);
        }
      }
    }
    return vocabulary;
  }

  /** Of `more` every word is found, but only its start counts for the meaning: a long text is about everything. `words` counts in how many datasets each word is. */
  const put = (
    hub: Id,
    sets: ReadonlyArray<Entry>,
    embed: Embed,
    words?: Map<string, number>,
    at = Date.now(),
  ): Promise<void> =>
    change(async () => {
      const { db, tables } = await kept(),
        table = tables.get(hub);
      const rows: Array<Row> = [...new Map(sets.map((entry) => [entry.id, entry])).values()].map(
        ({ id, description, facts, more }) => {
          const name = id.replaceAll(/([a-z])([A-Z])/g, '$1 $2').replaceAll(/[^\p{L}\p{N}]+/gu, ' '),
            text = `${name}. ${description}. ${more}`;
          for (const word of new Set(words ? text.toLowerCase().match(/[\p{L}\p{N}]+/gu) : [])) {
            words?.set(word, (words.get(word) ?? 0) + 1);
          }
          return {
            id,
            description,
            facts: JSON.stringify(facts),
            text,
            vector: Array.from(embed(`${name}. ${description}. ${more.slice(0, 600)}`)),
            at,
          };
        },
      );
      if (rows.length === 0) {
        return;
      }
      if (table) {
        await table.mergeInsert('id').whenMatchedUpdateAll().whenNotMatchedInsertAll().execute(rows);
        return;
      }
      const made = await db.createTable(hub, rows, { mode: 'overwrite' });
      // What comes after the index is made is found as well, and joins it in `settle`.
      await made.createIndex('text', { config: Index.fts() });
      tables.set(hub, made);
    });
  /** After all of a hub was read: what it does not list any more goes, and its words are kept for the spelling. */
  const settle = (hub: Id, start: number, words: Map<string, number>): Promise<void> =>
    change(async () => {
      const table = (await kept()).tables.get(hub);
      if (!table) {
        return;
      }
      await table.delete(`at < ${start}`);
      // Three times: the first makes one file of the new rows and adds them to the index of words, the second joins that file with the rest, and only the third finds all before it old, and removes it.
      await table.optimize();
      await table.optimize();
      await table.optimize({ cleanupOlderThan: new Date() });
      writeJson(noteFile(hub), { at: start, words: Object.fromEntries(words) });
      notes.set(hub, { at: start, words });
      vocabulary = null;
    });

  const listing = new Map<Id, Promise<void>>(),
    tried = new Map<Id, number>();
  /** Reads `top` of a hub into the index, and again a week after that read began. It takes minutes, and no search waits for it. */
  function listTop({ id, top, resumes = false }: Hub<Id>): Promise<void> {
    const now = Date.now(),
      running = listing.get(id);
    if (!top || running || now - (tried.get(id) ?? 0) < 600_000 || now - note(id).at < WEEK) {
      return running ?? Promise.resolve();
    }
    tried.set(id, now);
    // How far the read came. That of Kaggle takes 20 minutes, so a process that starts again goes on from there, and not from the first page.
    const part = join(home, `${id}.part.json`);
    const next = (async () => {
      const embed = await model(),
        before = resumes ? readJson(part, partShape) : null,
        {
          start,
          pages,
          words: counted,
        } = before && now - before.start < WEEK ? before : { start: now, pages: 0, words: {} };
      const words = new Map(Object.entries(counted));
      let done = pages;
      for await (const page of top(pages)) {
        await put(id, page, embed, words);
        if (resumes) {
          writeJson(part, { start, pages: ++done, words: Object.fromEntries(words) });
        }
      }
      await settle(id, start, words);
      if (resumes) {
        rmSync(part, { force: true });
      }
    })().finally(() => {
      listing.delete(id);
    });
    listing.set(id, next);
    return next;
  }
  const whole = new Map<Id, { changes: number; indexed: Promise<void> }>();
  /** Writes all of a hub into the index, when it has something new. */
  async function listAll({ id, all }: Hub<Id>, embed: Embed): Promise<void> {
    if (!all) {
      return;
    }
    const { changes, sets } = await all(),
      start = Date.now(),
      words = new Map<string, number>();
    let it = whole.get(id);
    if (it?.changes !== changes) {
      it = { changes, indexed: put(id, sets, embed, words, start).then(() => settle(id, start, words)) };
      const failed = it;
      whole.set(id, it);
      it.indexed.catch(() => {
        if (whole.get(id) === failed) {
          whole.delete(id);
        }
      });
    }
    await it?.indexed;
  }

  /** Those that the index does not hold yet. */
  async function unknown(hub: Id, sets: ReadonlyArray<Entry>): Promise<Array<Entry>> {
    const table = (await kept()).tables.get(hub);
    if (!table || sets.length === 0) {
      return [...sets];
    }
    const rows: Array<unknown> = await table
        .query()
        .where(`id in (${sets.map(({ id }) => `'${id.replaceAll("'", "''")}'`).join(', ')})`)
        .select(['id'])
        .toArray(),
      held = new Set(read(idsShape, rows, 'The index').map((row) => row.id));
    return sets.filter(({ id }) => !held.has(id));
  }
  /** The 50 best by the words and the 50 closest in meaning, merged by their ranks in the two lists. A rank says nothing beside another hub, so `fits` adds the share of the words that a dataset has to the closeness of its meaning. */
  async function look(
    hub: Id,
    text: string,
    wanted: ReadonlyArray<string>,
    embed: Embed,
  ): Promise<Pick<SearchResult<Id>, 'found' | 'fits'>> {
    const about = embed(wanted.join(' '));
    const { tables, merge } = await kept(),
      table = tables.get(hub);
    if (!table) {
      return { found: [], fits: [] };
    }
    // Every column comes back, because LanceDB warns on each search that names its columns.
    const words = table.query().fullTextSearch(text, { columns: 'text' });
    // A request of words that the model does not know has no meaning to be close to.
    const rows: Array<unknown> = await (
      about.some((part) => part !== 0) ? words.nearestTo(about).distanceType('cosine').rerank(merge) : words
    )
      .limit(EACH)
      .toArray();
    const best = read(rowsShape, rows.slice(0, MOST), 'The index');
    return {
      found: best.map((row) => ({
        hub,
        id: row.id,
        description: row.description,
        facts: read(factsShape, JSON.parse(row.facts), 'The index'),
      })),
      fits: best.map((row) => {
        const held = row.text.toLowerCase();
        return (
          embed(row.text).reduce((sum, v, k) => sum + v * about[k], 0) +
          wanted.filter((word) => held.includes(word)).length / wanted.length
        );
      }),
    };
  }

  function named(hub: Id, text: string): { hub: Id; id: string } {
    for (const it of hubs.values()) {
      const id = it.idIn(text);
      if (id !== null) {
        return { hub: it.id, id };
      }
    }
    return { hub, id: text.trim() };
  }
  async function find(id: Id, text: string): Promise<SearchResult<Id>> {
    const hub = hubOf(id),
      wanted = text.trim(),
      typed = (wanted.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).filter((word) => !STOP.has(word));
    for (const it of hubs.values()) {
      if (it.eager || it === hub) {
        void listTop(it).catch((error: unknown) => onError(error, it.id));
      }
    }
    if (!typed.length || isNamed(wanted)) {
      // A list that is slow to read is on its way with the first look at any hub.
      for (const it of hubs.values()) {
        void it.all?.().catch(() => null);
      }
      const one = named(id, wanted),
        found = (await hubOf(one.hub).list(one.id)).map(({ more: _, ...it }) => ({ hub: one.hub, ...it }));
      return {
        searched: [],
        found,
        fits: found.map((d) => (d.id.toLowerCase() === wanted.toLowerCase() ? 2 : 1)),
        least: 0,
      };
    }
    const embed = await model();
    await listAll(hub, embed);
    const words = typed.map((word) => spelled(word, wordsKnown())),
      searched = words.join(' ');
    // The index holds only what a hub lists first. The hub itself finds others, and they are kept.
    if (hub.top) {
      const asked = [...new Set([searched, ...words.slice(0, hub.singly ?? 0)])].map((word) =>
        hub.list(word).catch(() => []),
      );
      const others = await unknown(id, (await Promise.all(asked)).flat());
      if (others.length) {
        await put(id, others, embed);
      }
    }
    // What was typed is looked for as well: it may be a name.
    return {
      searched: searched === wanted.toLowerCase() ? [] : [searched],
      ...(await look(id, [...new Set([...words, ...typed])].join(' '), words, embed)),
      least: leastFor(words),
    };
  }

  return {
    find,
    named,
    index: async (id) => {
      const hub = hubOf(id);
      await (hub.all ? listAll(hub, await model()) : listTop(hub));
    },
    status: async (id) => {
      hubOf(id);
      const table = (await kept()).tables.get(id);
      return { datasets: table ? await table.countRows() : 0, read: note(id).at || null, reading: listing.has(id) };
    },
  };
}
