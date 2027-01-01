import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';
import { DATA } from './files.ts';
import { LOGINS } from './who.ts';

/** Who somebody is. What they connect for the agents is kept in mcp.json (mcp.ts), not here. */
export async function openLogin(baseURL: string) {
  const secret = process.env['BETTER_AUTH_SECRET'] ?? '';
  if (secret.length < 32) {
    throw new Error(
      'Signing in needs BETTER_AUTH_SECRET in .env, with at least 32 characters. Make one with: openssl rand -base64 32',
    );
  }
  mkdirSync(DATA, { recursive: true });
  const auth = betterAuth({
    baseURL,
    secret,
    database: new DatabaseSync(join(DATA, 'people.sqlite')),
    account: { encryptOAuthTokens: true },
    socialProviders: Object.fromEntries(
      LOGINS.map((id) => [
        id,
        {
          clientId: process.env[`${id.toUpperCase()}_CLIENT_ID`] ?? '',
          clientSecret: process.env[`${id.toUpperCase()}_CLIENT_SECRET`] ?? '',
        },
      ]),
    ),
  });
  await (await getMigrations(auth.options)).runMigrations();
  return auth;
}
