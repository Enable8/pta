import { connectionOf, keyFor, removeKey, saveKey } from './providers.ts';
import type { Keyed } from './providers.ts';
import { fieldIn, isObject, json, messageOf, read, stringIn } from './shapes.ts';
import type { JsonValue, SearchProvider } from './shapes.ts';
import { compile } from '@earendil-works/pi-schema';

/** Where agents can search the web. One entry is one provider: how it is asked, where its results stand, and dollars for one search with ten results. */
interface Engine extends Keyed {
  about: string;
  price: number;
  free: string;
  ask: (key: string, query: string) => Request;
  check: (key: string) => Request;
  results: ReadonlyArray<string>;
}
const MOST = 10,
  anything = compile(json);
const bearer = (key: string) => ({ authorization: `Bearer ${key}` });
const post = (url: string, headers: Record<string, string>, body: unknown) =>
  new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

// Where a provider has no free way to look at an account, `check` asks for nothing: the key is judged first, and an empty search is refused without a charge.
const EXA = 'https://api.exa.ai/search',
  BRAVE = 'https://api.search.brave.com/res/v1/llm/context',
  PARALLEL = 'https://api.parallel.ai/v1/search';
const ENGINES: ReadonlyArray<Engine> = [
  {
    id: 'exa',
    name: 'Exa',
    logo: 'exa.png',
    keys: 'https://dashboard.exa.ai/api-keys',
    env: 'EXA_API_KEY',
    about: 'Finds pages by meaning, not only by words',
    price: 0.004,
    free: '$10 free a month',
    results: ['results'],
    ask: (key, query) =>
      post(EXA, { 'x-api-key': key }, { query, type: 'lite', numResults: MOST, contents: { highlights: true } }),
    check: (key) => post(EXA, { 'x-api-key': key }, {}),
  },
  {
    id: 'firecrawl',
    name: 'Firecrawl',
    logo: 'firecrawl.png',
    keys: 'https://www.firecrawl.dev/app/api-keys',
    env: 'FIRECRAWL_API_KEY',
    about: 'Searches, and picks the passages that answer',
    price: 0.004,
    free: '500 searches free a month',
    results: ['data', 'web'],
    ask: (key, query) => post('https://api.firecrawl.dev/v2/search', bearer(key), { query, limit: MOST }),
    check: (key) => new Request('https://api.firecrawl.dev/v2/team/credit-usage', { headers: bearer(key) }),
  },
  {
    id: 'tavily',
    name: 'Tavily',
    logo: 'tavily.png',
    keys: 'https://app.tavily.com/home',
    env: 'TAVILY_API_KEY',
    about: 'Made for agents, with short extracts',
    price: 0.008,
    free: '1,000 searches free a month',
    results: ['results'],
    ask: (key, query) =>
      post('https://api.tavily.com/search', bearer(key), {
        query,
        max_results: MOST,
        search_depth: 'basic',
        include_published_date: true,
      }),
    check: (key) => new Request('https://api.tavily.com/usage', { headers: bearer(key) }),
  },
  {
    id: 'brave',
    name: 'Brave Search',
    logo: 'brave.png',
    keys: 'https://api-dashboard.search.brave.com/app/keys',
    env: 'BRAVE_API_KEY',
    about: 'An index of its own, not that of Google or Bing',
    price: 0.005,
    free: '$5 free a month',
    results: ['grounding', 'generic'],
    ask: (key, query) =>
      new Request(`${BRAVE}?${new URLSearchParams({ q: query, maximum_number_of_urls: String(MOST) })}`, {
        headers: { 'x-subscription-token': key },
      }),
    check: (key) => new Request(BRAVE, { headers: { 'x-subscription-token': key } }),
  },
  {
    id: 'parallel',
    name: 'Parallel',
    logo: 'parallel.png',
    keys: 'https://platform.parallel.ai',
    env: 'PARALLEL_API_KEY',
    about: 'Takes a whole question, and answers fast',
    price: 0.001,
    free: '$5 free a month',
    results: ['results'],
    ask: (key, query) =>
      post(
        PARALLEL,
        { 'x-api-key': key },
        { objective: query, search_queries: [query], mode: 'fast', advanced_settings: { max_results: MOST } },
      ),
    check: (key) => post(PARALLEL, { 'x-api-key': key }, {}),
  },
];
export const ENGINE_IDS = ENGINES.map((e) => e.id);
const engine = (id: string): Engine => {
  const it = ENGINES.find((e) => e.id === id);
  if (!it) {
    throw new Error('There is no such search provider.');
  }
  return it;
};
export const listEngines = (): Array<SearchProvider> =>
  ENGINES.map(({ id, name, logo, keys, env, about, price, free }) => ({
    id,
    name,
    logo,
    keys,
    env,
    about,
    price: `$${price * 1000} per 1,000 searches, ${free}`,
    connected: connectionOf({ id, env }),
  }));

/** Brave says 422 both to a wrong key and to an empty search, so its words decide. */
const refused = async (response: Response) =>
  response.status === 401 ||
  (response.status === 422 && (await response.clone().text()).includes('SUBSCRIPTION_TOKEN_INVALID'));
const send = (request: Request) => fetch(request, { redirect: 'error', signal: AbortSignal.timeout(30_000) });
export async function connectEngine(id: string, text: string): Promise<void> {
  const it = engine(id);
  await saveKey(it, text, async (key) => {
    const response = await send(it.check(key));
    if (await refused(response)) {
      return 401;
    }
    return response.status === 400 || response.status === 422 ? 200 : response.status;
  });
}
export const disconnectEngine = (id: string): void => removeKey(engine(id).id);

export function chosen(id: string): { id: string; name: string; price: number } {
  const it = engine(id),
    others = ENGINES.flatMap((e) => (keyFor(e) ? [e.id] : []));
  if (!keyFor(it)) {
    throw new Error(
      `${it.name} is not connected. ${others.length ? `Connected: ${others.join(', ')}.` : 'No search provider is. The person can connect one on the page Connectors.'}`,
    );
  }
  return it;
}
interface Found {
  title: string;
  url: string;
  date?: string;
  text: string;
}
const TEXTS = ['highlights', 'excerpts', 'snippets', 'content', 'description'],
  DATES = ['publishedDate', 'published_date', 'publish_date'];
function found(value: JsonValue): Array<Found> {
  const url = stringIn(value, 'url');
  if (!isObject(value) || url === undefined) {
    return [];
  }
  const text =
      TEXTS.map((name) => fieldIn(value, name))
        .map((it) =>
          Array.isArray(it) ? it.filter((t) => typeof t === 'string').join('\n') : typeof it === 'string' ? it : '',
        )
        .find(Boolean) ?? '',
    date = DATES.map((name) => stringIn(value, name)).find(Boolean);
  return [
    {
      title: stringIn(value, 'title') ?? url,
      url,
      ...(date ? { date } : null),
      text: text.length > 1500 ? `${text.slice(0, 1500)} [...]` : text,
    },
  ];
}
async function searchOne(it: Engine, key: string, query: string): Promise<Array<Found>> {
  const response = await send(it.ask(key, query));
  if (await refused(response)) {
    throw new Error(`${it.name} no longer accepts the key.`);
  }
  if (!response.ok) {
    throw new Error(`${it.name} answered with ${response.status}: ${(await response.text()).slice(0, 200)}`);
  }
  let at: JsonValue | undefined = read(anything, await response.json(), `The answer of ${it.name}`);
  for (const name of it.results) {
    at = fieldIn(at, name);
  }
  return Array.isArray(at) ? at.flatMap(found) : [];
}
/** One search that fails does not take the others with it: they are paid for. */
export async function searchWeb(
  id: string,
  queries: ReadonlyArray<string>,
): Promise<Array<{ query: string; results: Array<Found> } | { query: string; error: string }>> {
  const it = engine(id),
    key = keyFor(it);
  if (!key) {
    throw new Error(`${it.name} is not connected.`);
  }
  return Promise.all(
    queries.map(async (query) => {
      try {
        return { query, results: await searchOne(it, key, query) };
      } catch (error) {
        return { query, error: messageOf(error) };
      }
    }),
  );
}
