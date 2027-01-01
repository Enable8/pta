import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createDatasetSearch, harbor, huggingFace, kaggle } from '../src/index.ts';
import type { HubMaker } from '../src/index.ts';

const DATA = mkdtempSync(join(tmpdir(), 'dataset-search-'));
writeFileSync(
  join(DATA, 'harbor'),
  `#!/bin/bash
if [ "$1" = dataset ]; then echo '[{"name":"org/letters","version":"a","description":"","task_count":3},{"name":"org/other","version":"b","description":"Chess","task_count":2}]'; exit; fi
case "$3" in org/letters) echo '{"readme":"# Finds phishing"}';; *) echo '{"readme":null}';; esac
`,
);
// Kaggle lists three datasets as the most voted, on two pages, and its own search knows one more.
writeFileSync(
  join(DATA, 'kaggle'),
  `#!/bin/bash
case "$*" in
  *"-p 1 "*) echo '[{"ref":"first/page","title":"Read before","size":1,"downloadCount":1}]';;
  *"-p 2 "*) echo '[{"ref":"post/letters","title":"Spam mail","size":900,"downloadCount":1},{"ref":"games/kings","title":"Chess openings","size":2459923,"downloadCount":1200}]';;
  *--search=rare*) echo 'Warning: a newer version exists'; echo '[{"ref":"rare/chess-games","title":"Chess","size":236567123465,"downloadCount":7}]';;
  *) echo 'No datasets found';;
esac
`,
);
for (const program of ['harbor', 'kaggle']) {
  chmodSync(join(DATA, program), 0o755);
}
process.env['PATH'] = `${DATA}:${process.env['PATH']}`;
after(() => rmSync(DATA, { recursive: true, force: true }));

/** A stand-in for the model, in the form of the real one. "junk" means what "spam" means, and a word it does not know means nothing. */
const MEANS = {
  '[UNK]': [0, 0, 0, 0],
  spam: [1, 0, 0, 0],
  junk: [1, 0, 0, 0],
  mail: [0, 1, 0, 0],
  phishing: [0.6, 0.8, 0, 0],
  chess: [0, 0, 1, 0],
};
const head = Buffer.from(JSON.stringify({ embeddings: { dtype: 'F32', shape: [6, 4], data_offsets: [0, 96] } })),
  length = Buffer.alloc(8);
length.writeBigUInt64LE(BigInt(head.length));
mkdirSync(join(DATA, 'potion-base-8M'));
writeFileSync(
  join(DATA, 'potion-base-8M/model.safetensors'),
  Buffer.concat([length, head, Buffer.from(new Float32Array(Object.values(MEANS).flat()).buffer)]),
);
writeFileSync(
  join(DATA, 'potion-base-8M/tokenizer.json'),
  JSON.stringify({
    version: '1.0',
    added_tokens: [],
    normalizer: {
      type: 'BertNormalizer',
      clean_text: true,
      handle_chinese_chars: true,
      strip_accents: null,
      lowercase: true,
    },
    pre_tokenizer: { type: 'BertPreTokenizer' },
    post_processor: null,
    decoder: null,
    model: {
      type: 'WordPiece',
      unk_token: '[UNK]',
      continuing_subword_prefix: '##',
      max_input_chars_per_word: 100,
      vocab: Object.fromEntries(Object.keys(MEANS).map((word, n) => [word, n])),
    },
  }),
);
const { find, index, named, status } = createDatasetSearch({ folder: DATA, hubs: [huggingFace, harbor, kaggle] });

/** Hugging Face: 25 tables that it lists as the most downloaded, and one more that only a search for a word in its name finds. */
const listed = [
  ...Array.from({ length: 25 }, (_, n) => ({
    id: `post/SpamMail_${n}`,
    description: 'Spam and phishing mail',
    tags: ['license:mit'],
  })),
  { id: 'games/openings', description: 'Chess', tags: [] },
];
const face = async (url: string | URL | Request) => {
  const word = new URL(String(url)).searchParams.get('search');
  return Response.json(
    word === null
      ? listed
      : [...listed, { id: 'rare/spam-letters', tags: [] }].filter((d) =>
          d.id.toLowerCase().includes(word.toLowerCase()),
        ),
  );
};
const ids = async (hub: 'huggingface' | 'harbor' | 'kaggle', text: string) =>
  (await find(hub, text)).found.map((d) => d.id);

void test('a search finds by words with their spelling corrected, by meaning, and what only Hugging Face knows', async (t) => {
  t.mock.method(globalThis, 'fetch', face);
  assert.deepEqual(await status('huggingface'), { datasets: 0, read: null, reading: false });
  const reading = index('huggingface');
  assert.equal((await status('huggingface')).reading, true);
  await reading;
  const { datasets, read, reading: still } = await status('huggingface');
  assert.equal(datasets, 26);
  assert.ok(read !== null && Date.now() - read < 60_000);
  assert.equal(still, false);
  const { searched, found } = await find('huggingface', 'give me all the spma mial');
  // Everything comes back, the closest first: what fits neither by a word nor by its meaning is last.
  assert.deepEqual(searched, ['spam mail']);
  assert.equal(found.length, 27);
  assert.equal(found.at(-1)?.id, 'games/openings');
  assert.deepEqual(
    found.find((d) => d.id === 'post/SpamMail_0'),
    { hub: 'huggingface', id: 'post/SpamMail_0', description: 'Spam and phishing mail', facts: ['License mit'] },
  );
  // No table has the word "junk", so these are found by what it means.
  assert.equal((await ids('huggingface', 'junk')).at(-1), 'games/openings');
  assert.ok((await ids('huggingface', 'spam')).includes('rare/spam-letters'));
  // "Spams" finds "spam", and a word that the model does not know finds only what holds it.
  assert.equal((await ids('huggingface', 'chess'))[0], 'games/openings');
  assert.equal((await ids('huggingface', 'spams')).at(-1), 'games/openings');
  assert.deepEqual(await ids('huggingface', 'weather'), []);
  // "Mail" is common and "spam" is one letter away, so a word that the index knows a little is still taken for it.
  assert.deepEqual((await find('huggingface', 'spam')).searched, []);
  assert.deepEqual((await find('huggingface', 'span')).searched, ['spam']);
});
void test('a name or a link is not searched for, and stays as it is', async (t) => {
  const asked: Array<string> = [];
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => {
    asked.push(new URL(String(url)).search);
    return face(url);
  });
  assert.deepEqual(await find('huggingface', 'post/SpamMail_3'), {
    searched: [],
    found: [
      { hub: 'huggingface', id: 'post/SpamMail_3', description: 'Spam and phishing mail', facts: ['License mit'] },
    ],
    fits: [2],
    least: 0,
  });
  assert.equal(asked.length, 1);
  assert.match(asked[0], /search=post%2FSpamMail_3/);
});
void test('Harbor Hub is searched in its READMEs too, without asking anybody', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Harbor Hub was searched on the web.');
  });
  await find('harbor', '');
  for (let left = 100; left && !existsSync(join(DATA, 'harbor-readmes.json')); left--) {
    await new Promise((done) => {
      setTimeout(done, 20);
    });
  }
  assert.deepEqual(
    (await find('harbor', 'org/letters')).found.map((d) => d.id),
    ['org/letters'],
  );
  const { searched, found } = await find('harbor', 'phising');
  assert.deepEqual(searched, ['phishing']);
  assert.deepEqual(found, [
    { hub: 'harbor', id: 'org/letters', description: 'Finds phishing', facts: ['3 tasks'] },
    { hub: 'harbor', id: 'org/other', description: 'Chess', facts: ['2 tasks'] },
  ]);
  assert.deepEqual(await ids('harbor', 'junk mail'), ['org/letters', 'org/other']);
  assert.deepEqual(await ids('harbor', 'chess'), ['org/other', 'org/letters']);
});
void test('Kaggle is read through its program: the most voted for the index, and its own search for the rest', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Kaggle was searched on the web.');
  });
  // A read that stopped after its first page goes on with the second, and counts as one read from when it began.
  const part = join(DATA, 'search/kaggle.part.json'),
    began = Date.now() - 60_000;
  writeFileSync(part, JSON.stringify({ start: began, pages: 1, words: { before: 1 } }));
  await index('kaggle');
  assert.equal(existsSync(part), false);
  assert.match(
    readFileSync(join(DATA, 'search/kaggle.json'), 'utf8'),
    new RegExp(`"at":${began},"words":\\{"before":1,`),
  );
  // The first page was not asked for again, so the index does not hold what only that page lists.
  assert.deepEqual(await ids('kaggle', 'first page'), []);
  // Only a title is known, so that is the description. No dataset has the word "junk".
  const junk = await find('kaggle', 'junk');
  assert.deepEqual(junk.searched, []);
  assert.deepEqual(junk.found, [
    { hub: 'kaggle', id: 'post/letters', description: 'Spam mail', facts: ['1 KB', '1 download'] },
    { hub: 'kaggle', id: 'games/kings', description: 'Chess openings', facts: ['2 MB', '1,200 downloads'] },
  ]);
  assert.equal(junk.least, 0.8);
  assert.equal((await find('kaggle', 'find me the junk mail about chess games')).least, 0.6);
  // The numbers are comparable between hubs: here closeness of meaning alone.
  assert.ok(junk.fits[0] > 0.5 && junk.fits[1] < 0.1);
  const { found } = await find('kaggle', 'rare chess');
  assert.deepEqual(
    found.find((d) => d.id === 'rare/chess-games'),
    { hub: 'kaggle', id: 'rare/chess-games', description: 'Chess', facts: ['236.6 GB', '7 downloads'] },
  );
  assert.equal(found.length, 3);
  // A link leads to Kaggle from every hub.
  assert.deepEqual(
    (await find('huggingface', 'https://www.kaggle.com/datasets/rare/chess-games')).found.map((d) => d.id),
    ['rare/chess-games'],
  );
  assert.deepEqual(named('huggingface', 'https://www.kaggle.com/datasets/rare/chess-games'), {
    hub: 'kaggle',
    id: 'rare/chess-games',
  });
});
/** A hub that a project adds itself. */
const shelf: HubMaker<'shelf'> = () => ({
  id: 'shelf',
  idIn: () => null,
  list: async () => [],
  all: async () => ({ changes: 1, sets: [{ id: 'us/mailbox', description: 'Spam', facts: ['9 rows'], more: '' }] }),
});
void test('another hub is added beside them, and each folder has an index of its own', async () => {
  const folder = join(DATA, 'own');
  mkdirSync(folder);
  cpSync(join(DATA, 'potion-base-8M'), join(folder, 'potion-base-8M'), { recursive: true });
  const own = createDatasetSearch({ folder, hubs: [shelf] });
  assert.deepEqual((await own.find('shelf', 'junk')).found, [
    { hub: 'shelf', id: 'us/mailbox', description: 'Spam', facts: ['9 rows'] },
  ]);
  assert.equal((await own.status('shelf')).datasets, 1);
});
