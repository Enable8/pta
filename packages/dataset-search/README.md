# @groundwork/dataset-search

Search the public datasets of Hugging Face, Harbor Hub and Kaggle from any Node project.

The index is on your own computer, in a folder that you choose. It finds a dataset by its words and by its meaning, and corrects spelling first. It asks no language model and needs no server.

## Requirements

You need Node.js 22.19 or newer and an internet connection. Each hub that you use has its own needs:

| Hub | Program | Login |
| --- | --- | --- |
| `huggingFace` | None. It uses the web API | None |
| `harbor` | [Harbor](https://www.harborframework.com), which needs Python 3.12 or newer | None |
| `kaggle` | [Kaggle CLI](https://github.com/Kaggle/kaggle-cli), which needs Python 3.11 or newer | A Kaggle account |

Install the programs with [uv](https://docs.astral.sh/uv), then sign in to Kaggle:

```bash
uv tool install harbor
uv tool install kaggle
kaggle auth login
```

Both programs must be on the `PATH` of your Node process. They get only `PATH` and `HOME` from it, so a Kaggle token in the variable `KAGGLE_API_TOKEN` is not seen. Use `kaggle auth login`, or put the token in `~/.kaggle/access_token`.

To check them, run `harbor dataset list --json` and `kaggle datasets list`.

When a program is missing:

- `harbor`: `find` fails with an error, unless an earlier list is in the folder.
- `kaggle`: a search with words gives only what the index holds already, and the error goes to `onError`. Without `onError` it goes to the console.

## Usage

```typescript
import { createDatasetSearch, harbor, huggingFace, kaggle } from '@groundwork/dataset-search';

const search = createDatasetSearch({ folder: './data', hubs: [huggingFace, harbor, kaggle] });

const { found, fits, least, searched } = await search.find('huggingface', 'phising emails');
for (const [n, { id, description, facts }] of found.entries()) {
  if (fits[n] >= least) { console.log(id, description, facts.join(', ')); }
}
```

Leave out the hubs that you do not need.

| Call | What it gives |
| --- | --- |
| `find(hub, text)` | Up to 30 datasets, the closest first. A link, an `owner/name` or an empty text goes to the hub itself |
| `status(hub)` | `datasets` in the index, when the last full `read` began, and whether it is `reading` now |
| `index(hub)` | Fills the index of a hub, if that is due, and ends when it is there |
| `named(hub, text)` | The hub and the id that a link leads to |

In the answer of `find`:

- `fits` says how well each dataset fits. Its numbers can be compared between hubs, so results of several hubs can be put in one list.
- Below `least` a match is weak.
- `searched` says what was looked for, when that differs from what was typed.

## The first search

The first search with words fetches a model of 30 MB, once. It also starts to read the hub, and does not wait for that. Until the read ends, `find` gives what is in the index so far and what the hub itself finds.

| Hub | What is indexed | A full read |
| --- | --- | --- |
| `huggingFace` | The 100,000 tables that are downloaded most | About 1 minute, each week |
| `harbor` | Everything | Seconds, and a search waits for it. READMEs follow |
| `kaggle` | The 10,000 datasets with the most votes | About 20 minutes, each week |

`huggingFace` is read with the first search of any hub, because its words help to correct the spelling.

Only one process may use a folder at a time.

## A hub of your own

A hub is a function that returns an object. Give it `all` when it can list everything, or `top` when it lists page by page.

```typescript
import type { HubMaker } from '@groundwork/dataset-search';

const shelf: HubMaker<'shelf'> = () => ({
  id: 'shelf',
  idIn: (link) => /shelf\.example\/(\w+\/\w+)/.exec(link)?.[1] ?? null,
  list: async (text) => [],
  all: async () => ({ changes: 1, sets: [{ id: 'us/mail', description: 'Spam', facts: ['9 rows'], more: '' }] }),
});
```

`src/types.ts` explains each field.

## More

- [How it works](docs/how-it-works.md): how each hub is read, what is kept, and the limits.
- `npm run build` writes `dist`. `npm pack` makes a file that another project can install.
