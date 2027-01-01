import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { read, rowShape } from './shapes.ts';
import type { Changes, Kind, Row, Version } from './shapes.ts';

/** Each dataset folder is a small git repository of its own, and every change to it is a commit. */
const { PATH = '' } = process.env,
  WHO = 'PTA',
  MAIL = 'pta@localhost';
// Settings of the person, such as signing or hooks, have no place here.
const env = {
  PATH,
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: WHO,
  GIT_AUTHOR_EMAIL: MAIL,
  GIT_COMMITTER_NAME: WHO,
  GIT_COMMITTER_EMAIL: MAIL,
};
const git = (folder: string, ...args: Array<string>): string =>
  execFileSync('git', ['--git-dir', join(folder, '.git'), '--work-tree', folder, '-c', 'core.quotepath=off', ...args], {
    cwd: folder,
    env,
    encoding: 'utf8',
    maxBuffer: 500_000_000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

const MOST = 100;

/** Keeps the folder as it is now as the next version. Nothing happens when nothing changed. */
export function keep(folder: string, what: string): void {
  // Left behind when the server was killed in the middle of this. Nobody else writes here.
  if (existsSync(join(folder, '.git'))) {
    rmSync(join(folder, '.git/index.lock'), { force: true });
  } else {
    git(folder, 'init', '-q');
  }
  // Results of checks and scores speak about a version. They are not part of one.
  git(folder, 'add', '-A', '-f', '--', '.', ':!checks.json', ':!scores.json');
  if (git(folder, 'status', '--porcelain', '--untracked-files=no').trim()) {
    git(folder, 'commit', '-q', '-m', what);
  }
}
/** The newest first. With a path, only those that changed this one file. */
export function versionsOf(folder: string, path?: string): Array<Version> {
  if (path !== undefined && !existsSync(join(folder, '.git'))) {
    return [];
  }
  const lines = git(folder, 'log', '--format=%H%x09%cI%x09%s', ...(path === undefined ? [] : ['--', path]))
    .trim()
    .split('\n')
    .filter(Boolean);
  return lines.map((line, n) => {
    const [id, at, ...what] = line.split('\t');
    return { id, number: lines.length - n, at, what: what.join('\t') };
  });
}
const known = (folder: string, id: string, path?: string) => {
  if (!versionsOf(folder, path).some((v) => v.id === id)) {
    throw new Error('There is no such version.');
  }
};
/** What one version changed in one file. */
export function patchOf(folder: string, id: string, path: string): string {
  known(folder, id, path);
  const lines = git(folder, 'show', '--format=', '--no-color', id, '--', path).split('\n'),
    start = lines.findIndex((l) => l.startsWith('@@'));
  return start < 0 ? '' : lines.slice(start).join('\n').trimEnd();
}
/** One file as it was in one version. Null: that version took it away. */
export function textAt(folder: string, id: string, path: string): string | null {
  known(folder, id, path);
  return git(folder, 'ls-tree', '--name-only', id, '--', path).trim() ? git(folder, 'show', `${id}:${path}`) : null;
}

/** Every file of one version, with the hash that git has for its content. */
export const treeAt = (folder: string, id: string): Map<string, string> =>
  new Map(
    git(folder, 'ls-tree', '-r', '-z', id)
      .split('\0')
      .filter(Boolean)
      .map((line) => {
        const [about, path] = line.split('\t');
        return [path, about.split(' ')[2]];
      }),
  );
export const hashOf = (data: Buffer): string =>
  createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');

const rowsAt = (folder: string, commit: string): Map<string, Row> => {
  let text = '';
  try {
    text = git(folder, 'show', `${commit}:rows.jsonl`);
  } catch {
    /* there were no rows yet */
  }
  return new Map(
    text
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const row = read(rowShape, JSON.parse(line), 'A row of an old version');
        return [row.id, row];
      }),
  );
};
const some = <T>(all: Array<T>) => ({ total: all.length, first: all.slice(0, MOST) });

/** What one version changed: rows by their id, or the files of tasks. */
export function changesIn(folder: string, kind: Kind, id: string): Changes {
  known(folder, id);
  if (kind === 'harbor') {
    const files = git(folder, 'show', '--format=', '--no-color', id)
      .split(/^diff --git /m)
      .slice(1)
      .flatMap((part) => {
        const [head, ...lines] = part.split('\n'),
          start = lines.findIndex((l) => l.startsWith('@@'));
        const path = head.slice(head.lastIndexOf(' b/') + 3);
        return path === 'dataset.json'
          ? []
          : [{ path, patch: start < 0 ? '' : lines.slice(start).join('\n').trimEnd().slice(0, 20_000) }];
      });
    return { kind, files };
  }
  const before = rowsAt(folder, `${id}^`),
    after = rowsAt(folder, id);
  const changed = [...after.values()].flatMap((row) => {
    const old = before.get(row.id);
    if (!old) {
      return [];
    }
    const columns = [...new Set([...Object.keys(old), ...Object.keys(row)])].flatMap((column) =>
      JSON.stringify(old[column]) === JSON.stringify(row[column])
        ? []
        : [{ column, before: old[column] ?? null, after: row[column] ?? null }],
    );
    return columns.length ? [{ id: row.id, columns }] : [];
  });
  return {
    kind,
    added: some([...after.values()].filter((r) => !before.has(r.id))),
    changed: some(changed),
    removed: some([...before.values()].filter((r) => !after.has(r.id))),
  };
}
