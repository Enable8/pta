import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Validator } from '@earendil-works/pi-schema';

/** Fields that are not named are let through. */
export const open = { open: true } as const;
export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
export const amount = (n: number): string => n.toLocaleString('en-US');

export function read<T>(shape: Validator<T>, value: unknown, what: string): T {
  if (shape.check(value)) {
    return value;
  }
  const [first] = shape.errors(value);
  throw new Error(
    `${what} does not have the expected form${first ? ` (${first.path || '/'}: ${first.message})` : ''}.`,
  );
}
/** Null: there is no such file. */
export const readJson = <T>(path: string, shape: Validator<T>): T | null =>
  existsSync(path) ? read(shape, JSON.parse(readFileSync(path, 'utf8')), path) : null;
/** Written beside the target and renamed, so a crash never leaves half a file. */
export function write(path: string, text: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, text);
  renameSync(`${path}.tmp`, path);
}
export const writeJson = (path: string, value: unknown): void => write(path, JSON.stringify(value));

/** Runs the program of a hub for a minute at most, with only the environment it needs. */
export function run(
  program: string,
  args: ReadonlyArray<string>,
  env: Record<string, string> = {},
): Promise<{ code: number; out: string }> {
  const { PATH = '', HOME = '' } = process.env;
  return new Promise((done) => {
    execFile(
      program,
      [...args],
      { env: { PATH, HOME, ...env }, timeout: 60_000, maxBuffer: 20_000_000 },
      (error, stdout, stderr) =>
        done({
          code: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
          out: `${stdout}${stderr}${error && typeof error.code !== 'number' ? `\n${error.message}` : ''}`.trim(),
        }),
    );
  });
}
