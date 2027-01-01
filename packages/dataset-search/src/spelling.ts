/** A word in fewer datasets than this may be misspelled, and only a word in more can be what was meant. */
const COMMON = 20;

/** How many letters to add, drop, change or swap to get from one word to the other. Counts no further than `most`. */
function distance(a: string, b: string, most: number): number {
  let before: Array<number> = [],
    last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      const swapped = i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? before[j - 2] + 1 : Infinity;
      row.push(Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + Number(a[i - 1] !== b[j - 1]), swapped));
    }
    if (Math.min(...row) > most) {
      return most + 1;
    }
    before = last;
    last = row;
  }
  return last[b.length];
}
/**
 * A word that the index hardly knows becomes the closest one that it knows well: rather one with the same first letter, then the more common one.
 * `vocabulary` says in how many datasets each word is.
 */
export function spelled(word: string, vocabulary: ReadonlyMap<string, number>): string {
  const known = vocabulary.get(word) ?? 0,
    most = word.length < 8 ? 1 : 2;
  if (word.length < 4 || /\d/.test(word) || known >= COMMON) {
    return word;
  }
  let best = word,
    least = Infinity,
    often = 0;
  for (const [term, docs] of vocabulary) {
    if (docs < COMMON || docs < known * 50 || Math.abs(term.length - word.length) > most) {
      continue;
    }
    const letters = distance(word, term, most),
      far = 2 * letters + Number(term[0] !== word[0]);
    if (letters <= most && (far < least || (far === least && docs > often))) {
      best = term;
      least = far;
      often = docs;
    }
  }
  return best;
}
