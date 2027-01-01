import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Tokenizer } from '@huggingface/tokenizers';
import { arr, compile, map, num, obj } from '@earendil-works/pi-schema';
import { open, read, write } from './files.ts';

/** potion-base-8M by Minish, MIT license: one vector for each piece of a word, and a text is their mean. So it needs no neural network, only 30 MB that are fetched once. */
const MODEL = 'https://huggingface.co/minishlab/potion-base-8M/resolve/bf8b056651a2c21b8d2565580b8569da283cab23';
const headShape = compile(obj({ embeddings: obj({ shape: arr(num()), data_offsets: arr(num()) }, open) }, open)),
  piecesShape = compile(obj({ model: obj({ vocab: map(num()) }, open) }, open));
export type Embed = (text: string) => Float32Array;

async function fileOf(home: string, name: string): Promise<Buffer> {
  const path = join(home, name);
  if (!existsSync(path)) {
    const response = await fetch(`${MODEL}/${name}`, { signal: AbortSignal.timeout(300_000) });
    if (!response.ok) {
      throw new Error(`The model for the search cannot be fetched from Hugging Face: error ${response.status}.`);
    }
    write(path, Buffer.from(await response.arrayBuffer()));
  }
  return readFileSync(path);
}
/** Gives the model that is kept in this folder. It is read once, and again after a failure. */
export function embedder(home: string): () => Promise<Embed> {
  let model: Promise<Embed> | null = null;
  return () => {
    model ??= readModel(home).catch((error: unknown) => {
      model = null;
      throw error;
    });
    return model;
  };
}
async function readModel(home: string): Promise<Embed> {
  const [file, words] = await Promise.all([fileOf(home, 'model.safetensors'), fileOf(home, 'tokenizer.json')]);
  // A safetensors file: the length of a description, the description, then the numbers.
  const head = Number(file.readBigUInt64LE(0)),
    start = file.byteOffset + 8 + head,
    {
      shape: [, size = 0],
      data_offsets: [from = 0, to = 0],
    } = read(headShape, JSON.parse(file.subarray(8, 8 + head).toString()), 'The model').embeddings;
  const vectors = new Float32Array(file.buffer.slice(start + from, start + to)),
    pieces = read(piecesShape, JSON.parse(words.toString()), 'The words of the model'),
    tokenizer = new Tokenizer(pieces, {}),
    unknown = pieces.model.vocab['[UNK]'];
  return (text) => {
    const sum = new Float32Array(size);
    for (const id of tokenizer.encode(text.slice(0, 2000), { add_special_tokens: false }).ids) {
      if (id !== unknown) {
        for (let k = 0, at = id * size; k < size; k++) {
          sum[k] += vectors[at + k];
        }
      }
    }
    const length = Math.hypot(...sum) || 1;
    return sum.map((v) => v / length);
  };
}
