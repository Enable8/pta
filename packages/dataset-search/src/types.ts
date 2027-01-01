/** A dataset as its hub names it. `facts` are short, such as its size. `more` holds further words that it is found by, and is not shown. */
export interface Entry {
  id: string;
  description: string;
  facts: Array<string>;
  more: string;
}

/** A place that lists datasets. It gives `top` or `all`: most of what it has, for the index. */
export interface Hub<Id extends string = string> {
  /** Also the name of its table and files in the folder of the index, so only letters, digits and hyphens. */
  id: Id;
  /** The id of the dataset that a link leads to. Null: the link leads elsewhere. */
  idIn: (link: string) => string | null;
  /** What the hub itself finds for a text. Without a text, what is popular now. */
  list: (text: string) => Promise<Array<Entry>>;
  /** The datasets that it lists first, page by page. Read again a week after the last read began, while searches go on. */
  top?: (from: number) => AsyncIterable<Array<Entry>>;
  /** `top` can leave out its first `from` pages, so a read that stopped goes on from there. */
  resumes?: boolean;
  /** `top` is read with the first search of any hub. Otherwise with the first search of this one. */
  eager?: boolean;
  /** Everything it has. `changes` is another number when that is new, and then a search waits until it is indexed. */
  all?: () => Promise<{ changes: number; sets: Array<Entry> }>;
  /** A hub with `top` is asked for the whole text at each search, and for this many of its words one by one. */
  singly?: number;
}
/** Makes a hub. `folder` is where it may keep files. `onError` takes what fails beside a search. */
export type HubMaker<Id extends string = string> = (home: {
  folder: string;
  onError: (error: unknown) => void;
}) => Hub<Id>;

export interface Found<Id extends string = string> {
  hub: Id;
  id: string;
  description: string;
  facts: Array<string>;
}
/**
 * `searched` says what was looked for when that differs from what was typed. `fits` says of each found one how well it fits,
 * in a number that can be compared between hubs. Below `least` a match is weak.
 */
export interface SearchResult<Id extends string = string> {
  searched: Array<string>;
  found: Array<Found<Id>>;
  fits: Array<number>;
  least: number;
}
/** `datasets`: how many the index holds now. `read`: when the last full read began, in milliseconds, or null before one has ended. */
export interface IndexStatus {
  datasets: number;
  read: number | null;
  reading: boolean;
}
