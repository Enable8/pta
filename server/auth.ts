import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { Credential, CredentialInfo, CredentialStore } from '@earendil-works/pi-ai';
import { compile, lit, num, obj, str, union } from '@earendil-works/pi-schema';
import lockfile from 'proper-lockfile';
import { anObject, open, read } from './shapes.ts';
import type { JsonObject } from './shapes.ts';

const credential = compile(
  union([
    obj({ type: lit('api_key') }, open),
    obj({ type: lit('oauth'), access: str(), refresh: str(), expires: num() }, open),
  ]),
);

/**
 * The logins of the Pi coding agent. A refresh of a login replaces its token for good, so it is written back
 * under the same lock Pi uses. Otherwise one of the two would be signed out.
 */
export class PiCredentials implements CredentialStore {
  readonly #path: string;
  constructor(path = join(homedir(), '.pi/agent/auth.json')) {
    this.#path = path;
  }

  #all(): JsonObject {
    try {
      return read(anObject, JSON.parse(readFileSync(this.#path, 'utf8')), this.#path);
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        return {};
      }
      throw error;
    }
  }
  #one(all: JsonObject, provider: string): Credential | undefined {
    return provider in all ? read(credential, all[provider], `The login for ${provider}`) : undefined;
  }
  async read(provider: string): Promise<Credential | undefined> {
    return this.#one(this.#all(), provider);
  }
  async list(): Promise<ReadonlyArray<CredentialInfo>> {
    return Object.entries(this.#all()).flatMap(([providerId, it]) =>
      credential.check(it) ? [{ providerId, type: it.type }] : [],
    );
  }
  async modify(
    provider: string,
    change: (current: Credential | undefined) => Promise<Credential | undefined>,
  ): Promise<Credential | undefined> {
    const release = await lockfile.lock(this.#path, {
      stale: 30_000,
      retries: { retries: 10, minTimeout: 100, maxTimeout: 2000 },
    });
    try {
      const current = this.#one(this.#all(), provider);
      const next = await change(current);
      if (next === undefined) {
        return current;
      }
      writeFileSync(this.#path, JSON.stringify({ ...this.#all(), [provider]: next }, null, 2), { mode: 0o600 });
      return next;
    } finally {
      await release();
    }
  }
  async delete(): Promise<void> {
    throw new Error('Sign out in Pi itself.');
  }
}
