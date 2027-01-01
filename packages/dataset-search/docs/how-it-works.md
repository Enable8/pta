# How the public datasets are indexed

Written 2026-12-30. Updated 2027-01-01, when the search became this package. Paths of data are below the `folder` that the package is given. In Groundwork that is `data`.

The search for public datasets runs on this computer and asks no language model. It keeps an index of three hubs: Hugging Face, Harbor Hub and Kaggle. This note says how each hub gets into that index, and what a search adds to it.

## In short

| | Hugging Face | Harbor Hub | Kaggle |
| --- | --- | --- | --- |
| What is indexed | The 100,000 tables that are downloaded most | Every dataset with at least one task | The 10,000 datasets with the most votes |
| Read through | Its web API | The program `harbor` | The program `kaggle` |
| Login | None | None | That of the owner of this computer, which the program keeps |
| Known of a dataset | Name, description, tags, size class, license | Name, description, README, number of tasks | Name, title, size, downloads |
| A full read starts with | A search of any hub | A search of Harbor Hub | A search of Kaggle |
| A full read is due | 7 days after the last one began | After each new read of its list, and after each 50 new READMEs | 7 days after the last one began |
| A read that stopped | Starts again at the first request | Starts again | Goes on with the next page |
| A full read takes | About 1 minute | Seconds for the list, and seconds more for each README | About 19 minutes |
| A search waits for it | No | Yes | No |
| A search also asks the hub | Yes, up to 4 requests | No, because all of it is indexed | Yes, 1 run of the program |
| Datasets in the index | 100,162 | 656 | 9,931 |
| Size on disk | 167 MB | 2.2 MB | 11 MB |
| Different words, for the spelling | 221,801 | 15,657 | 13,159 |

The last three rows were measured. Those of Hugging Face and Harbor Hub are from the index of this computer on 30 December 2026. Those of Kaggle are from one full read in a test copy on 29 December 2026. The table of Hugging Face holds more than 100,000 because searches added datasets after the last full read.

## The path of a dataset

```
 hub                      reader in src/hubs/                   src/search.ts
 ------------------------------------------------------------------------------------------
 a full read
 Hugging Face, web API    topTables    100 requests of 1,000 --+
 Harbor Hub, `harbor`     all          the list and READMEs  --+--> put --> settle
 Kaggle, `kaggle`         topKaggle    500 pages of 20       --+

 at a search
 Hugging Face             findTables   up to 4 requests      --+
 Kaggle                   findKaggle   1 run                 --+--> those that the table does not hold --> put

 put      writes rows into search/<hub>.lance
 settle   removes old rows, tidies the table, and writes search/<hub>.json
```

## What the index is

- [LanceDB](https://lancedb.com), inside the Node process of the server. No other service runs.
- The folder `search` holds one table for each hub, and one file of notes for each hub.
- Each table has an index of the words in its column `text`. That index puts words in lower case and removes accents. It cuts English endings, so "emails" and "email" are one word. It leaves out English filler words such as "the".
- The vectors have no index of their own. A search by meaning compares the request with every vector of the table.
- The meaning comes from potion-base-8M by Minish (MIT license). It holds one vector of 256 numbers for each piece of a word. The vector of a text is the sum of the vectors of its pieces, brought to length 1. No neural network runs.
- The two files of the model (30 MB) come from Hugging Face once, from one version that does not change. They stay in `potion-base-8M`.

## What is kept of a dataset

Each reader gives an `Entry` for a dataset. It has two parts. `it` is the dataset as the page shows it: hub, id, description and facts. `more` holds the further words that the dataset is found by.

`put` makes one row of each `Entry`:

| Column | What it holds |
| --- | --- |
| `id` | The name on the hub, as `owner/name`. A table has one row for each id |
| `description` | The line under the name |
| `facts` | The short facts beside it, as a JSON list |
| `text` | What the words are found in: the name as words, the description, and all of `more` |
| `vector` | The meaning of the name, the description, and the first 600 characters of `more` |
| `at` | When the row was written, in milliseconds |

"The name as words" means that `post/SpamMail_3` becomes `post Spam Mail 3`. The meaning takes only the start of `more`, because a long text is about everything. The model reads the first 2,000 characters of what it gets.

## Hugging Face

**The full read** (`topTables`):

1. It asks `https://huggingface.co/api/datasets` for the datasets with the most downloads, 1,000 in each request, with description and tags.
2. It follows the `next` link of each answer until it has 100,000 datasets. That is 100 requests.
3. `tableOf` makes an `Entry` of each dataset:
   - `description` is the description of the card. Repeated headings, the link to the card itself, and a name at the start are removed.
   - `facts` are the size class, for example "1K to 10K rows", and the license. Both come from the tags.
   - `more` holds the tags without a colon, and the values of the tags that start with `task_`, for example `text-classification`.

A request waits 60 seconds at most. After an error of the server it is sent again, up to 4 times. When Hugging Face answers "too many requests", the read stops with a message.

**When it runs.** Every search, of any hub, starts this read when it is due. It is due when three things are true. No read of Hugging Face runs. The last start was more than 10 minutes ago. The last finished read began more than 7 days ago. The read runs beside the search, which does not wait for it. An error goes to the log of the server, with `[dataset-search]` in front, unless the project gives its own `onError`.

**At a search** (`findTables`). The index holds only the 100,000 that are listed first. So each search with words also asks the search of Hugging Face, which finds a dataset by the words in its name. It asks for the whole request and for each of its first three words, 30 datasets each. `put` writes those that the table does not hold. The same search finds them already.

## Harbor Hub

**The list** (`tasksListed`, `readCatalog`):

1. It runs `harbor dataset list --json`. The answer names every version of every dataset.
2. It makes one entry for each dataset, and leaves out a dataset that has no tasks.
3. It keeps the list in `harbor-hub.json`. A list that is older than 10 minutes is read again at the next look. The old list is used until the new one is there.

**The READMEs** (`readReadmes`). Many descriptions say little, so the README of each dataset is indexed too.

1. For each dataset with a new version, it runs `harbor version show <id> --json`. Four of them run at the same time.
2. It removes links and markdown signs from the README and keeps the first 6,000 characters.
3. It keeps the READMEs in `harbor-readmes.json`. It writes that file after every 50, and after the last one.

**The `Entry`** (`shown`):

- `description` is the description of the hub. When that is empty, it is the first 200 characters of the README.
- `facts` is the number of tasks, or "Tasks differ by version".
- `more` is the README.

**When it runs.** A counter goes up each time the list was read again, and each time the file of the READMEs is written. A search of Harbor Hub compares the counter with that of the last full read. When they differ, the search first writes all of Harbor Hub into the table again and then calls `settle`. So this search waits, and it finds everything that the last list holds.

**At a search.** Harbor Hub is not asked. All of it is in the index.

## Kaggle

**The full read** (`topKaggle`):

1. It runs `kaggle datasets list --sort-by votes -p <page> --format json`. A page has 20 datasets.
2. It reads page 1 to page 500 and stops at the first empty page. Kaggle lists no more, so these are the 10,000 with the most votes.
3. `kaggleSets` makes an `Entry` of each dataset:
   - `description` is the title.
   - `facts` are the size and the number of downloads.
   - `more` is empty. The program gives no description, no tags and no license in a list.

**The pace.** Kaggle answers about 120 requests in two minutes and refuses the rest with "Too Many Requests". So the read waits 1.5 seconds after each page. When Kaggle refuses a page, the read waits 140 seconds and asks for the same page again. After more than 5 refusals in a row it stops with the error. One full read at this pace took 19 minutes and was not refused.

**When it runs.** A search of Kaggle starts this read when it is due. The rule is that of Hugging Face. A search of another hub does not start it, because a full read starts the program 500 times.

**When it stops.** After each page the read writes its place to `search/kaggle.part.json`. The place is when the read began, the number of pages that it has, and the counts of the words. A server that starts again goes on with the next page at the next search of Kaggle. The two parts count as one read, from when the first part began. A place that is older than 7 days is not used. The file goes when the read ends.

**At a search** (`findKaggle`). Each search with words runs `kaggle datasets list --search=<words>` once. That takes 0.5 to 0.9 seconds and gives 20 datasets. `put` writes those that the table does not hold.

**Why the program.** The web list of Kaggle answers without a login, and it also gives a subtitle, tags and a license. In a test it stopped answering after about 120 requests. The program uses the login in the home folder of the owner. Groundwork does not read that login.

## From an `Entry` to a row: `put`

Only one change of the index runs at a time. `put` does this for each page of a reader:

1. It drops a dataset that is twice in the page.
2. It makes `text` and `vector` as the table above says.
3. During a full read it counts the words. Each word of `text` counts once for a dataset.
4. When the table exists, it writes the rows by `id`: a row that is there is replaced, and a new one is added.
5. When the table does not exist, it makes the table from these rows, and then the index of words.

A row that comes after the index of words was made is found as well. It joins that index in `settle`.

## After a full read: `settle`

1. It removes every row that is older than the start of the read. So a dataset that the hub lists no more goes. A dataset that only a search added goes too, until a search finds it again.
2. It tidies the table three times (`optimize`). The first time makes one file of the new rows and adds them to the index of words. The second time joins that file with the rest. The third time removes the old files.
3. It writes the notes of the hub to `search/<hub>.json`: the start of the read, and for each word the number of datasets that have it.

The spelling uses these counts, added over the three hubs. A word in fewer than 20 datasets may be misspelled. It becomes the closest word that is in 20 datasets or more, and in 50 times as many. One letter may differ in a word of fewer than 8 letters, and two letters in a longer word. A word of fewer than 4 letters, or with a digit, stays as it is.

## What a search does with the index

In Groundwork two callers use `find`: the page, through `GET /api/hubs/<hub>?q=`, and the agents, through the tool `find_datasets`.

1. It drops filler words, such as "give me all the datasets related to".
2. It starts the full reads that are due.
3. When no word is left, or the text is a link or an `owner/name`, it asks the hub directly. For Harbor Hub it looks in the list. The index is not used, and nothing is added to it.
4. It corrects the spelling of each word.
5. It asks the hub for datasets that the index does not hold, as above.
6. It takes the 50 best rows by the words and the 50 closest in meaning, and merges the two lists by rank. The first 30 are the answer.
7. It says how well each of them fits (`fits`): the share of the words that its `text` has, plus the closeness of its meaning. The page Datasets puts the three hubs in one order by this number, and hides what is below `least`: 0.8, or 0.6 for a search of four words or more. The agents get all 30.

## Files

| Path | What it is |
| --- | --- |
| `search/<hub>.lance` | The table of a hub |
| `search/<hub>.json` | The notes of a hub: when all of it was read, and the counts of its words |
| `search/kaggle.part.json` | The place of a read of Kaggle that has not ended |
| `potion-base-8M/` | The model for the meaning |
| `harbor-hub.json` | The last list of Harbor Hub |
| `harbor-readmes.json` | The READMEs of Harbor Hub |

All of it can be built again from the hubs. To do that, stop the server, remove the folder `search`, and start the server.

LanceDB reads a table through a buffer. `search.ts` sets that buffer to 8 MB (`LANCE_DEFAULT_IO_BUFFER_SIZE`), unless the environment names another size.

## The numbers in the code

| What | Value | Where |
| --- | --- | --- |
| Tables of Hugging Face in a full read | 100,000 | `MOST` in `hubs/huggingface.ts` |
| Time until the next full read | 7 days | `WEEK` in `search.ts` |
| Time until a full read is tried again | 10 minutes | `listTop` in `search.ts` |
| Pause after a page of Kaggle | 1.5 seconds | `topKaggle` in `hubs/kaggle.ts` |
| Wait after a refusal of Kaggle | 140 seconds, 5 times in a row at most | `topKaggle` in `hubs/kaggle.ts` |
| Characters of a README that are kept | 6,000 | `MOST_README` in `hubs/harbor.ts` |
| Characters of `more` in the meaning | 600 | `put` in `search.ts` |
| Rows from each of the two lists, and rows in the answer | 50 and 30 | `EACH` and `MOST` in `search.ts` |
| Datasets that make a word common | 20 | `COMMON` in `spelling.ts` |

## Limits

- **Hugging Face beyond the first 100,000.** Such a dataset is found only when a word of the request is in its name.
- **Kaggle beyond the first 10,000.** Such a dataset is found only when the search of Kaggle gives it among its first 20.
- **What a search added stays until the next full read.** Then the next search that finds it adds it again.
- **Kaggle has only titles.** The words and the meaning of a Kaggle dataset rest on its name and its title.
- **Kaggle needs its program and a login.** Without the program, a search with words finds only what the table holds already, and the error is only in the log of the server. An empty search gives the error. A missing login was not tried.
- **A full read of Hugging Face that stops starts again at the first request.** This happens when the server starts again. The rows that were written stay. The read of Kaggle goes on where it stopped.
- **The counts of the words are written only when a full read ends.** So the spelling does not know the words of a hub before that.
- **Nothing is imported from Kaggle.** A row links to the page of the dataset at Kaggle.
- **Windows was not tested.** The programs `harbor` and `kaggle` get only `PATH` and `HOME` (`src/files.ts`).

`test/search.test.ts` runs all of this against stand-ins of the three hubs and of the model.
