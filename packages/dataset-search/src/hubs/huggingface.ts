import { arr, compile, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static } from '@earendil-works/pi-schema';
import { open, read } from '../files.ts';
import type { Entry, HubMaker } from '../types.ts';

/** Hugging Face, through its web API. It needs no login. */
const FOUND = 30,
  MOST = 100_000,
  ANSWER = 'The answer of Hugging Face';
const table = obj({ id: str(), description: opt(str()), tags: arr(str()) }, open),
  listShape = compile(arr(table)),
  refusal = compile(obj({ error: str() }, open));

/** Asks Hugging Face, and again when its server has trouble. What it answers to a refused request becomes the error. */
export async function askHuggingFace(url: string): Promise<Response> {
  for (let left = 4; ; left--) {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (response.ok) {
      return response;
    }
    if (response.status === 429) {
      throw new Error('Hugging Face takes no more requests from this computer for now. Try again in a few minutes.');
    }
    if (left === 0 || response.status < 500) {
      const answer: unknown = await response.json().catch(() => null);
      throw new Error(`Hugging Face: ${refusal.check(answer) ? answer.error : `error ${response.status}`}`);
    }
    await new Promise((done) => {
      setTimeout(done, (5 - left) * 1000);
    });
  }
}
function tableOf({ id, description = '', tags }: Static<typeof table>): Entry {
  const tag = (name: string) => tags.find((t) => t.startsWith(`${name}:`))?.slice(name.length + 1),
    size = tag('size_categories')?.replace('<n<', ' to ').replace('n<', 'under ').replace('n>', 'over ');
  // The card repeats its headings and ends with a link to itself.
  const about = description
      .replace(/…? See the full description on the dataset page:.*$/s, '')
      .replaceAll(/Dataset (Card for|Summary|Description)/g, ' ')
      .replaceAll(/\s+/g, ' ')
      .trim(),
    title = id.slice(id.indexOf('/') + 1).toLowerCase();
  return {
    id,
    description: about.toLowerCase().startsWith(title) ? about.slice(title.length).trim() : about,
    facts: [...(size ? [`${size} rows`] : []), tag('license') ? `License ${tag('license')}` : 'No license named'],
    more: tags
      .flatMap((t) => (!t.includes(':') || t.startsWith('task_') ? [t.slice(t.indexOf(':') + 1)] : []))
      .join(' '),
  };
}
/** Hugging Face finds a table by the words in its name. */
async function findTables(text: string): Promise<Array<Entry>> {
  const query = new URLSearchParams({
    limit: String(FOUND),
    sort: text ? 'downloads' : 'trendingScore',
    ...(text ? { search: text } : null),
  });
  for (const field of ['description', 'tags']) {
    query.append('expand[]', field);
  }
  return read(
    listShape,
    await (await askHuggingFace(`https://huggingface.co/api/datasets?${query}`)).json(),
    ANSWER,
  ).map(tableOf);
}
/** The tables that are downloaded most, a thousand at a time. */
async function* topTables(): AsyncGenerator<Array<Entry>> {
  let next: string | undefined =
    'https://huggingface.co/api/datasets?sort=downloads&limit=1000&expand[]=description&expand[]=tags';
  for (let got = 0; next !== undefined && got < MOST;) {
    const response = await askHuggingFace(next),
      found = read(listShape, await response.json(), ANSWER);
    got += found.length;
    next = /<([^>]+)>;\s*rel="next"/.exec(response.headers.get('link') ?? '')?.[1];
    yield found.map(tableOf);
  }
}

export const huggingFace: HubMaker<'huggingface'> = () => ({
  id: 'huggingface',
  list: findTables,
  top: topTables,
  eager: true,
  singly: 3,
  idIn: (link) => /huggingface\.co\/datasets\/([\w.-]+(?:\/[\w.-]+)?)/.exec(link)?.[1] ?? null,
});
