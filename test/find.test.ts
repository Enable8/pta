import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
writeFileSync(join(DATA, 'harbor'), `#!/bin/bash
if [ "$1" = dataset ]; then echo '[{"name":"org/letters","version":"a","description":"","task_count":3},{"name":"org/other","version":"b","description":"Chess","task_count":2}]'; exit; fi
case "$3" in org/letters) echo '{"readme":"# Finds phishing"}';; *) echo '{"readme":null}';; esac
`);
chmodSync(join(DATA, 'harbor'), 0o755);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
after(() => rmSync(DATA, { recursive: true, force: true }));

/** A stand-in for the model, in the form of the real one. "junk" means what "spam" means, and a word it does not know means nothing. */
const MEANS = { '[UNK]': [0, 0, 0, 0], spam: [1, 0, 0, 0], junk: [1, 0, 0, 0], mail: [0, 1, 0, 0], phishing: [0.6, 0.8, 0, 0], chess: [0, 0, 1, 0] };
const head = Buffer.from(JSON.stringify({ embeddings: { dtype: 'F32', shape: [6, 4], data_offsets: [0, 96] } })), length = Buffer.alloc(8);
length.writeBigUInt64LE(BigInt(head.length));
mkdirSync(join(DATA, 'potion-base-8M'));
writeFileSync(join(DATA, 'potion-base-8M/model.safetensors'), Buffer.concat([length, head, Buffer.from(new Float32Array(Object.values(MEANS).flat()).buffer)]));
writeFileSync(join(DATA, 'potion-base-8M/tokenizer.json'), JSON.stringify({ version: '1.0', added_tokens: [], normalizer: { type: 'BertNormalizer', clean_text: true, handle_chinese_chars: true, strip_accents: null, lowercase: true }, pre_tokenizer: { type: 'BertPreTokenizer' }, post_processor: null, decoder: null,
  model: { type: 'WordPiece', unk_token: '[UNK]', continuing_subword_prefix: '##', max_input_chars_per_word: 100, vocab: Object.fromEntries(Object.keys(MEANS).map((word, n) => [word, n])) } }));
const { listTables, searchDatasets } = await import('../server/find.ts'), { findDatasets } = await import('../server/hubs.ts');

/** Hugging Face: 25 tables that it lists as the most downloaded, and one more that only a search for a word in its name finds. */
const listed = [...Array.from({ length: 25 }, (_, n) => ({ id: `post/SpamMail_${n}`, description: 'Spam and phishing mail', tags: ['license:mit'] })), { id: 'games/openings', description: 'Chess', tags: [] }];
const face = async (url: string | URL | Request) => { const word = new URL(String(url)).searchParams.get('search'); return Response.json(word === null ? listed : [...listed, { id: 'rare/spam-letters', tags: [] }].filter((d) => d.id.toLowerCase().includes(word.toLowerCase()))); };
const ids = async (hub: 'huggingface' | 'harbor', text: string) => (await searchDatasets(hub, text)).found.map((d) => d.id);

void test('a search finds by words with their spelling corrected, by meaning, and what only Hugging Face knows', async (t) => {
  t.mock.method(globalThis, 'fetch', face);
  await listTables();
  const { searched, found } = await searchDatasets('huggingface', 'give me all the spma mial');
  assert.deepEqual(searched, ['spam mail']); assert.equal(found.length, 26); assert.ok(!found.some((d) => d.id === 'games/openings'));
  assert.deepEqual(found[0], { hub: 'huggingface', id: 'post/SpamMail_0', description: 'Spam and phishing mail', facts: ['License mit'] });
  // No table has the word "junk", so these are found by what it means.
  assert.equal((await ids('huggingface', 'junk')).length, 26); assert.ok((await ids('huggingface', 'spam')).includes('rare/spam-letters'));
  assert.deepEqual(await ids('huggingface', 'chess'), ['games/openings']); assert.deepEqual(await ids('huggingface', 'weather'), []);
  // "Mail" is common and "spam" is one letter away, so a word that the index knows a little is still taken for it.
  assert.deepEqual((await searchDatasets('huggingface', 'spam')).searched, []); assert.deepEqual((await searchDatasets('huggingface', 'span')).searched, ['spam']);
});
void test('a name or a link is not searched for, and stays as it is', async (t) => {
  const asked: Array<string> = [];
  t.mock.method(globalThis, 'fetch', async (url: string | URL | Request) => { asked.push(new URL(String(url)).search); return face(url); });
  assert.deepEqual(await searchDatasets('huggingface', 'post/SpamMail_3'), { searched: [], found: [{ hub: 'huggingface', id: 'post/SpamMail_3', description: 'Spam and phishing mail', facts: ['License mit'] }] });
  assert.equal(asked.length, 1); assert.match(asked[0], /search=post%2FSpamMail_3/);
});
void test('Harbor Hub is searched in its READMEs too, without asking anybody', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('Harbor Hub was searched on the web.'); });
  await findDatasets('harbor', '');
  for (let left = 100; left && !existsSync(join(DATA, 'harbor-readmes.json')); left--) { await new Promise((done) => { setTimeout(done, 20); }); }
  assert.deepEqual(await searchDatasets('harbor', 'phising'), { searched: ['phishing'], found: [{ hub: 'harbor', id: 'org/letters', description: 'Finds phishing', facts: ['3 tasks'] }] });
  assert.deepEqual(await ids('harbor', 'junk mail'), ['org/letters']); assert.deepEqual(await ids('harbor', 'chess'), ['org/other']);
});
