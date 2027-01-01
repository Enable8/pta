import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Validator } from '@earendil-works/pi-schema';
import { read } from './shapes.ts';

export const ROOT = resolve(import.meta.dirname, '..');
export const DATA = resolve(process.env.DATA_DIR ?? join(ROOT, 'data'));

/** Two servers on the same data would do the same work twice. The system lets go of the lock when the server ends, also after a crash. */
export function holdData(): DatabaseSync {
  mkdirSync(DATA, { recursive: true });
  const lock = new DatabaseSync(join(DATA, 'server.lock'));
  try {
    lock.exec('BEGIN EXCLUSIVE');
    return lock;
  } catch (error) {
    lock.close();
    if (error instanceof Error && error.message === 'database is locked') {
      throw new Error(`PTA already runs on the data in ${DATA}. Stop it, then start again.`, { cause: error });
    }
    throw error;
  }
}

/** Null: there is no such file. */
export const readJson = <T>(path: string, shape: Validator<T>): T | null =>
  existsSync(path) ? read(shape, JSON.parse(readFileSync(path, 'utf8')), path) : null;

/** Written beside the target and renamed, so a crash never leaves half a file. */
export function write(path: string, text: string | Uint8Array, mode?: number): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text, mode === undefined ? {} : { mode });
  renameSync(`${path}.tmp`, path);
}
export const writeJson = (path: string, value: unknown, mode?: number): void =>
  write(path, `${JSON.stringify(value, null, 2)}\n`, mode);

export const readJsonlText = <T>(text: string, shape: Validator<T>, what: string): Array<T> =>
  text
    .split('\n')
    .filter(Boolean)
    .map((line, n) => read(shape, JSON.parse(line), `${what}, line ${n + 1}`));
export const readJsonl = <T>(path: string, shape: Validator<T>): Array<T> =>
  existsSync(path) ? readJsonlText(readFileSync(path, 'utf8'), shape, path) : [];
export const toJsonl = (rows: ReadonlyArray<unknown>): string => rows.map((row) => `${JSON.stringify(row)}\n`).join('');

export const folders = (path: string): Array<string> =>
  existsSync(path)
    ? readdirSync(path, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort()
    : [];

/** Names come from a model or a URL, so they may never leave their folder. */
export function safeName(name: string): string {
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name)) {
    throw new Error(`"${name}" is not a valid name. Use lowercase letters, digits and hyphens.`);
  }
  return name;
}
/** A short id made from the name that a person gave. */
export function freeName(name: string, taken: ReadonlyArray<string>, otherwise: string): string {
  const base =
    name
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, '-')
      .slice(0, 24)
      .replaceAll(/^-+|-+$/g, '') || otherwise;
  let id = base;
  for (let n = 2; taken.includes(id); n++) {
    id = `${base}-${n}`;
  }
  return id;
}
export function inside(base: string, path: string): string {
  const full = resolve(base, path);
  if (!full.startsWith(resolve(base) + sep)) {
    throw new Error(`"${path}" is outside its folder.`);
  }
  return full;
}

/** A markdown file with simple `key: value` lines on top. */
export function readMarkdown(path: string): { meta: Record<string, string>; body: string } {
  const text = readFileSync(path, 'utf8');
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!match) {
    throw new Error(`${path} has no front matter.`);
  }
  const meta: Record<string, string> = {};
  for (const line of match[1].split('\n')) {
    const at = line.indexOf(':');
    if (at > 0) {
      meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
  }
  return { meta, body: match[2].trim() };
}
export function writeMarkdown(path: string, meta: Record<string, string>, body: string): void {
  write(
    path,
    `---\n${Object.entries(meta)
      .map(([k, v]) => `${k}: ${v.replaceAll(/\s+/g, ' ').trim()}\n`)
      .join('')}---\n${body.trim()}\n`,
  );
}
export const listOf = (text: string | undefined): Array<string> =>
  (text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
