import { arr, compile, num, obj, str } from '@earendil-works/pi-schema';
import { amount, messageOf, open, read, run } from '../files.ts';
import type { Entry, HubMaker } from '../types.ts';

/** Kaggle, through the program kaggle with the login of its owner. */
const kaggleShape = compile(arr(obj({ ref: str(), title: str(), size: num(), downloadCount: num() }, open)));
const sized = (bytes: number) =>
  bytes < 1e6
    ? `${Math.ceil(bytes / 1e3)} KB`
    : bytes < 1e9
      ? `${Math.round(bytes / 1e6)} MB`
      : `${amount(Math.round(bytes / 1e8) / 10)} GB`;
/** Twenty datasets. The program says of each its title, its size and how often it was downloaded, but not its description, tags or license. */
async function kaggleSets(...which: ReadonlyArray<string>): Promise<Array<Entry>> {
  const { code, out } = await run('kaggle', ['datasets', 'list', ...which, '--format', 'json']);
  if (code !== 0) {
    throw new Error(`Kaggle cannot be read with its program "kaggle": ${out.slice(-300)}`);
  }
  if (out.includes('No datasets found')) {
    return [];
  }
  const found = read(
    kaggleShape,
    JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1)),
    'The answer of Kaggle',
  );
  return found.map(({ ref, title, size, downloadCount }) => ({
    id: ref,
    description: title,
    facts: [sized(size), `${amount(downloadCount)} ${downloadCount === 1 ? 'download' : 'downloads'}`],
    more: '',
  }));
}
/** Kaggle finds a dataset with its own search. Without a text it gives those that are most looked at now. */
const findKaggle = (text: string): Promise<Array<Entry>> => kaggleSets(...(text ? [`--search=${text}`] : []));
/**
 * The datasets with the most votes: 500 pages, because Kaggle lists no more. It answers about 120 requests in two minutes and refuses the rest,
 * so this asks at half that pace, which takes 20 minutes, and waits when it is refused all the same. It leaves out the first `from` pages, which an earlier read has.
 */
async function* topKaggle(from = 0): AsyncGenerator<Array<Entry>> {
  for (let page = from + 1, refused = 0; ;) {
    const found = await kaggleSets('--sort-by', 'votes', '-p', String(page)).catch((error: unknown) => {
      if (!messageOf(error).includes('Too Many Requests') || ++refused > 5) {
        throw error;
      }
      return null;
    });
    if (found?.length === 0) {
      return;
    }
    if (found) {
      yield found;
      page++;
      refused = 0;
    }
    await new Promise((done) => {
      setTimeout(done, found ? 1500 : 140_000);
    });
  }
}

export const kaggle: HubMaker<'kaggle'> = () => ({
  id: 'kaggle',
  list: findKaggle,
  top: topKaggle,
  resumes: true,
  idIn: (link) => /kaggle\.com\/datasets\/([\w.-]+\/[\w.-]+)/.exec(link)?.[1] ?? null,
});
