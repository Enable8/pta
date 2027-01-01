import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { arr, compile, map, nullable, num, obj, opt, str } from '@earendil-works/pi-schema';
import { amount, open, read, readJson, run, writeJson } from '../files.ts';
import type { Entry, HubMaker } from '../types.ts';

/** Harbor Hub, through the program harbor. It needs no login. */
const FOUND = 30,
  MOST_README = 6000,
  QUIET = { HARBOR_TELEMETRY: '0' };
const catalogShape = compile(arr(obj({ name: str(), version: str(), description: str(), task_count: num() }, open)));
/** `versions` changes with each new version. */
interface Listed {
  id: string;
  description: string;
  counts: Array<number>;
  versions?: string;
}
const listedShape = compile(
  arr(obj({ id: str(), description: str(), counts: arr(num()), versions: opt(str()) }, open)),
);
const readmesShape = compile(map(obj({ versions: str(), text: str() }))),
  readmeShape = compile(obj({ readme: opt(nullable(str())) }, open));

async function readCatalog(): Promise<Array<Listed>> {
  const { code, out } = await run('harbor', ['dataset', 'list', '--json'], QUIET);
  if (code !== 0) {
    throw new Error(`Harbor Hub cannot be read: ${out.slice(-500)}`);
  }
  // Every version is listed, and which one is the newest is not said.
  const versions = read(
    catalogShape,
    JSON.parse(out.slice(out.indexOf('['), out.lastIndexOf(']') + 1)),
    'The answer of Harbor Hub',
  );
  return [...Map.groupBy(versions, (v) => v.name)].flatMap(([id, all]) => {
    const counts = [...new Set(all.map((v) => v.task_count))];
    return Math.max(...counts) > 0
      ? [
          {
            id,
            description: all[0].description.replaceAll(/\s+/g, ' '),
            counts,
            versions: createHash('sha256')
              .update(
                all
                  .map((v) => v.version)
                  .sort()
                  .join(),
              )
              .digest('hex')
              .slice(0, 16),
          },
        ]
      : [];
  });
}

export const harbor: HubMaker<'harbor'> = ({ folder, onError }) => {
  const LISTED = join(folder, 'harbor-hub.json'),
    READMES = join(folder, 'harbor-readmes.json');
  let catalog: { at: number; list: Promise<Array<Listed>> } | null = null,
    readmes: Record<string, { versions: string; text: string }> | null = null,
    reading = false,
    changes = 0;

  /** Reading the list takes seconds, so the last one is kept on disk, and used while a new one is read. */
  function tasksListed(): Promise<Array<Listed>> {
    if (catalog && Date.now() - catalog.at <= 600_000) {
      return catalog.list;
    }
    const kept = catalog ? null : readJson(LISTED, listedShape),
      old = catalog?.list ?? (kept && Promise.resolve(kept));
    const list = readCatalog(),
      next = { at: Date.now(), list: old ?? list };
    catalog = next;
    list
      .then((all) => {
        next.list = list;
        changes++;
        writeJson(LISTED, all);
        void readReadmes(all).catch(onError);
      })
      .catch(() => {
        if (!old) {
          catalog = null;
        }
      });
    return next.list;
  }

  /** Many descriptions say little, so the README of each dataset is kept too. Each takes seconds to read, so that is done beside the search, and again only for a new version. */
  const readmesKept = () => (readmes ??= readJson(READMES, readmesShape) ?? {});
  async function readReadmes(all: ReadonlyArray<Listed>): Promise<void> {
    if (reading) {
      return;
    }
    reading = true;
    try {
      const kept = readmesKept(),
        queue = all.filter((d) => kept[d.id]?.versions !== d.versions);
      let fresh = 0;
      await Promise.all(
        Array.from({ length: 4 }, async () => {
          for (let d = queue.shift(); d; d = queue.shift()) {
            const { code, out } = await run('harbor', ['version', 'show', d.id, '--json'], QUIET);
            // One that cannot be read now is tried again with the next list.
            if (code !== 0) {
              continue;
            }
            try {
              kept[d.id] = {
                versions: d.versions ?? '',
                text: (
                  read(
                    readmeShape,
                    JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)),
                    'The answer of Harbor Hub',
                  ).readme ?? ''
                )
                  .replaceAll(/https?:\/\/\S+|[#*|`>]/g, ' ')
                  .replaceAll(/\s+/g, ' ')
                  .trim()
                  .slice(0, MOST_README),
              };
            } catch {
              continue;
            }
            if (++fresh % 50 === 0) {
              writeJson(READMES, kept);
              changes++;
            }
          }
        }),
      );
      if (fresh) {
        writeJson(READMES, kept);
        changes++;
      }
    } finally {
      reading = false;
    }
  }
  const shown = ({ id, description, counts }: Listed): Entry => ({
    id,
    description: description || (readmesKept()[id]?.text.slice(0, 200) ?? ''),
    facts: [
      counts.length === 1 ? `${amount(counts[0])} ${counts[0] === 1 ? 'task' : 'tasks'}` : 'Tasks differ by version',
    ],
    more: readmesKept()[id]?.text ?? '',
  });
  async function findTasks(text: string): Promise<Array<Entry>> {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean),
      found = (await tasksListed()).filter((d) =>
        words.every((w) => `${d.id} ${d.description}`.toLowerCase().includes(w)),
      );
    // A name that fits says more than a description that does.
    const inName = (d: Listed) => Number(words.every((w) => d.id.toLowerCase().includes(w)));
    return found
      .sort((a, b) => inName(b) - inName(a))
      .slice(0, FOUND)
      .map(shown);
  }

  return {
    id: 'harbor',
    list: findTasks,
    idIn: (link) => {
      const found = /hub\.harborframework\.com\/(?:orgs\/([\w.-]+)\/datasets|datasets\/([\w.-]+))\/([\w.-]+)/.exec(
        link,
      );
      return found ? `${found[1] ?? found[2]}/${found[3]}` : null;
    },
    // With the READMEs that are read so far. `changes` counts up when the list or the READMEs are new.
    all: async () => {
      const all = await tasksListed();
      return { changes, sets: all.map(shown) };
    },
  };
};
