import { arr, compile, map, nullable, obj, opt, str, unknown } from '@earendil-works/pi-schema';
import type { Validator } from '@earendil-works/pi-schema';
import { json, open, read } from './shapes.ts';
import type { Through } from './shapes.ts';
import { me } from './who.ts';

/** Nango has apps of its own at systems that let in only registered ones. It keeps those logins, and is an MCP server for what they reach. */
const HOST = process.env['NANGO_HOST'] ?? 'https://api.nango.dev';
async function call<T>(path: string, shape: Validator<T>, method = 'GET', body?: unknown): Promise<T> {
  const key = process.env['NANGO_API_KEY'] ?? '';
  if (!key) {
    throw new Error('This system goes through Nango. Put its API key into .env as NANGO_API_KEY.');
  }
  const response = await fetch(`${HOST}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(body === undefined ? null : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? null : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Nango answered with ${response.status}: ${text.slice(0, 300)}`);
  }
  return read(shape, JSON.parse(text), 'The answer of Nango');
}

const connections = compile(
  obj(
    {
      connections: arr(
        obj(
          {
            connection_id: str(),
            provider_config_key: str(),
            tags: opt(nullable(map(str()))),
            errors: opt(nullable(arr(unknown()))),
          },
          open,
        ),
      ),
    },
    open,
  ),
);
export interface Connection {
  id: string;
  broken: boolean;
}
/** That of this person only. The tag is compared here once more: a filter that Nango ignored must not open the data of others. */
export async function connectionOf({ integration }: Through): Promise<Connection | undefined> {
  const all = await call(`/connections?${new URLSearchParams({ 'tags[end_user_id]': me() }).toString()}`, connections);
  const it = all.connections.find((c) => c.provider_config_key === integration && c.tags?.['end_user_id'] === me());
  return it && { id: it.connection_id, broken: Boolean(it.errors?.length) };
}
/** Asks for the connection that is saved, not for the person: a login made under another name still works. */
export async function worksStill({ integration }: Through, id: string): Promise<boolean> {
  const all = await call(`/connections?${new URLSearchParams({ connectionId: id }).toString()}`, connections);
  return all.connections.some(
    (c) => c.connection_id === id && c.provider_config_key === integration && !c.errors?.length,
  );
}
const integrations = compile(obj({ data: arr(obj({ unique_key: str() }, open)) }, open)),
  link = compile(obj({ data: obj({ connect_link: str() }, open) }, open)),
  anything = compile(json);
/** The page of Nango where the person signs in. It asks for what else a system needs, such as an address. */
export async function linkFor({ integration, scopes, client, managed }: Through, again?: string): Promise<string> {
  if (!(await call('/integrations', integrations)).data.some((i) => i.unique_key === integration)) {
    await call('/integrations', anything, 'POST', {
      unique_key: integration,
      provider: integration,
      ...(managed ? { credentials: { type: 'NANGO_MANAGED' } } : null),
    });
  }
  // An empty client makes Nango ask the person for the app they registered.
  const config = {
    ...(scopes === undefined ? null : { oauth_scopes_override: scopes }),
    ...(client ? { oauth_client_id_override: '', oauth_client_secret_override: '' } : null),
  };
  const wish = {
    tags: { end_user_id: me() },
    ...(Object.keys(config).length
      ? { integrations_config_defaults: { [integration]: { connection_config: config } } }
      : null),
  };
  const made =
    again === undefined
      ? await call('/connect/sessions', link, 'POST', { ...wish, allowed_integrations: [integration] })
      : await call('/connect/sessions/reconnect', link, 'POST', {
          ...wish,
          connection_id: again,
          integration_id: integration,
        });
  return made.data.connect_link;
}
export const disconnect = async ({ integration }: Through, id: string): Promise<void> => {
  await call(
    `/connections/${encodeURIComponent(id)}?${new URLSearchParams({ provider_config_key: integration }).toString()}`,
    anything,
    'DELETE',
  );
};

const session = compile(obj({ data: obj({ session_token: str(), mcp_url: str(), expires_at: str() }, open) }, open));
/** An MCP server for this one connection, with the tools that only read. Nango does not mark them, so they are named in connectors.json. */
export async function openSession(
  { integration, tools }: Through,
  connection: string,
): Promise<{ url: string; key: string; until: number }> {
  const { data } = await call('/sessions', session, 'POST', {
    tenant: { connections: { pinned: [{ integration_id: integration, connection_id: connection }] } },
    toolset: { [integration]: { allow: { tools } } },
    pinned_tools: { [integration]: tools },
    meta_tools: {
      nango_tool_search: false,
      nango_execute: false,
      nango_proxy: false,
      nango_create_connection: false,
      nango_query_result: false,
    },
    expires_in: '1h',
  });
  return { url: data.mcp_url, key: data.session_token, until: Date.parse(data.expires_at) };
}
