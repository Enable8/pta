import { AsyncLocalStorage } from 'node:async_hooks';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA } from './files.ts';

/** People can sign in with these, when LOGIN=true. When there is none, the app belongs to whoever sits at this computer. */
export const LOGINS = (['google', 'github'] as const).filter(
  (id) =>
    process.env['LOGIN'] === 'true' &&
    process.env[`${id.toUpperCase()}_CLIENT_ID`] &&
    process.env[`${id.toUpperCase()}_CLIENT_SECRET`],
);
export const LOGIN = LOGINS.length > 0;

const USERS = join(DATA, 'users'),
  current = new AsyncLocalStorage<string>();
/** Everything that `work` starts, agents too, belongs to this person. */
export function as<T>(id: string, work: () => T): T {
  if (!/^[\w-]+$/.test(id)) {
    throw new Error('This is not the id of a person.');
  }
  return current.run(id, work);
}
export function me(): string {
  if (!LOGIN) {
    return 'local';
  }
  const id = current.getStore();
  if (id === undefined) {
    throw new Error('Nobody is signed in.');
  }
  return id;
}
/** Where the data of this person lies. Without a person there is no path, so nothing can end up with somebody else. */
export const mine = (...path: Array<string>): string => {
  const id = me();
  return LOGIN ? join(USERS, id, ...path) : join(DATA, ...path);
};
export const everyone = <T>(work: () => T): Array<T> => {
  if (!LOGIN) {
    return [work()];
  }
  return existsSync(USERS)
    ? readdirSync(USERS, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => as(e.name, work))
    : [];
};
