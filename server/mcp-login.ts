import { randomUUID } from 'node:crypto';
import {
  checkResourceAllowed,
  discoverOAuthServerInfo,
  exchangeAuthorization,
  refreshAuthorization,
  registerClient,
  startAuthorization,
  validateAuthorizationResponseIssuer,
} from '@modelcontextprotocol/client';
import type { OAuthServerInfo } from '@modelcontextprotocol/client';
import { bool, obj, opt, str } from '@earendil-works/pi-schema';
import type { Static } from '@earendil-works/pi-schema';
import { checkAddress, fetchThere } from './address.ts';
import { messageOf, open } from './shapes.ts';
import type { McpLogin, McpLoginState } from './shapes.ts';
import { as, me } from './who.ts';

/** Signing in at an MCP server with OAuth. The person does it in the browser, and what comes back is kept with the server. */
const client = obj({ client_id: str(), client_secret: opt(str()), token_endpoint_auth_method: opt(str()) }, open);
export const login = obj({ issuer: str(), client, access: str(), refresh: opt(str()), own: opt(bool()) });
export type Login = Static<typeof login>;

/** Agents only read, so nothing that sounds like more is asked for. A server that names no rights decides itself. */
const MORE = /write|edit|create|update|delete|modify|manage|admin|send|full|\ball\b/i;
export function rightsOf({ resourceMetadata, authorizationServerMetadata }: OAuthServerInfo): string | undefined {
  const some = (resourceMetadata?.scopes_supported ?? []).filter((s) => !MORE.test(s));
  if (!some.length) {
    return undefined;
  }
  return [
    ...new Set([
      ...some,
      ...(authorizationServerMetadata?.scopes_supported?.includes('offline_access') ? ['offline_access'] : []),
    ]),
  ].join(' ');
}
const issuerOf = (at: OAuthServerInfo) => at.authorizationServerMetadata?.issuer ?? at.authorizationServerUrl;
async function placeOf(url: string) {
  const at = await discoverOAuthServerInfo(url, { fetchFn: fetchThere }),
    named = at.resourceMetadata?.resource;
  if (named !== undefined && !checkResourceAllowed({ requestedResource: url, configuredResource: named })) {
    throw new Error('It names another server for its login.');
  }
  return {
    at,
    how: {
      fetchFn: fetchThere,
      ...(at.authorizationServerMetadata ? { metadata: at.authorizationServerMetadata } : null),
      ...(named === undefined ? null : { resource: new URL(named) }),
    },
  };
}

const MINUTES = 10,
  FAILED = 'Signing in did not work. Try it again.';
interface Waiting {
  person: string;
  used: boolean;
  state: McpLoginState;
  look?: () => Promise<boolean>;
  end?: (code: string | null, iss: string | undefined) => Promise<void>;
}
const waiting = new Map<string, Waiting>();
/** `back`: where the browser returns to. `keep` gets the login once the person allowed it. `client`: the app that the person registered there, for systems that let nobody register by themselves. */
export interface Wish {
  scopes?: string | undefined;
  client?: Login['client'] | undefined;
}
export async function beginLogin(
  url: string,
  back: string,
  keep: (it: Login) => Promise<void>,
  wish: Wish = {},
): Promise<McpLogin> {
  const { at, how } = await placeOf(url),
    { metadata, resource } = how,
    scope = wish.scopes ?? rightsOf(at),
    state = randomUUID(),
    methods = metadata?.token_endpoint_auth_methods_supported;
  const us =
    wish.client ??
    (await registerClient(at.authorizationServerUrl, {
      ...how,
      ...(scope === undefined ? null : { scope }),
      clientMetadata: {
        client_name: 'PTA',
        redirect_uris: [back],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        ...(!methods || methods.includes('none') ? { token_endpoint_auth_method: 'none' } : null),
      },
    }));
  const { authorizationUrl, codeVerifier } = await startAuthorization(at.authorizationServerUrl, {
    clientInformation: us,
    redirectUrl: back,
    state,
    ...(metadata ? { metadata } : null),
    ...(resource ? { resource } : null),
    ...(scope === undefined ? null : { scope }),
  });
  waiting.set(state, {
    person: me(),
    used: false,
    state: { done: false, error: null },
    async end(code, iss) {
      validateAuthorizationResponseIssuer({
        iss,
        expectedIssuer: metadata?.issuer,
        issParameterSupported: metadata?.authorization_response_iss_parameter_supported === true,
      });
      if (code === null) {
        throw new Error('It was not allowed.');
      }
      const tokens = await exchangeAuthorization(at.authorizationServerUrl, {
        ...how,
        clientInformation: us,
        authorizationCode: code,
        codeVerifier,
        redirectUri: back,
        ...(iss === undefined ? null : { iss }),
      });
      await keep({
        issuer: issuerOf(at),
        client: us,
        ...(wish.client ? { own: true } : null),
        access: tokens.access_token,
        ...(tokens.refresh_token === undefined ? null : { refresh: tokens.refresh_token }),
      });
    },
  });
  forget(state);
  return { url: (await checkAddress(authorizationUrl.href)).href, state };
}
const forget = (state: string) => {
  setTimeout(() => waiting.delete(state), MINUTES * 60_000).unref();
};
/** A login that ends somewhere else, so nobody comes back here. `look` says whether it is done, each time the page asks. */
export async function awaitLogin(url: string, look: () => Promise<boolean>): Promise<McpLogin> {
  const state = randomUUID();
  waiting.set(state, { person: me(), used: false, state: { done: false, error: null }, look });
  forget(state);
  return { url: (await checkAddress(url)).href, state };
}
/** The browser came back. It may be another one than that of the page, so `state` alone says whose login it is, and counts once. */
export async function endLogin(query: URLSearchParams, after: () => Promise<void>): Promise<boolean> {
  const it = waiting.get(query.get('state') ?? '');
  if (!it?.end || it.used) {
    return false;
  }
  it.used = true;
  // What the address says about an error can come from anybody, so it is not shown.
  try {
    await as(it.person, async () => {
      await it.end?.(query.get('code'), query.get('iss') ?? undefined);
      await after();
    });
    it.state = { done: true, error: null };
  } catch (error) {
    console.error('MCP login:', messageOf(error));
    it.state = { done: false, error: FAILED };
  }
  return it.state.done;
}
export async function loginState(state: string, after: () => Promise<void>): Promise<McpLoginState> {
  const it = waiting.get(state);
  if (it?.person !== me()) {
    return { done: false, error: 'This took too long. Try it again.' };
  }
  if (it.look && !it.used && !it.state.done) {
    // Two questions at once must not add it twice.
    it.used = true;
    try {
      if (await it.look()) {
        await after();
        it.state = { done: true, error: null };
      }
    } catch (error) {
      it.state = { done: false, error: messageOf(error) };
    } finally {
      it.used = false;
    }
  }
  return it.state;
}

/** A new access token for one that ran out. */
export async function renewLogin(url: string, old: Login): Promise<Login> {
  if (old.refresh === undefined) {
    throw new Error('The login ran out.');
  }
  const { at, how } = await placeOf(url);
  if (issuerOf(at) !== old.issuer) {
    throw new Error('The login moved to another place.');
  }
  const tokens = await refreshAuthorization(at.authorizationServerUrl, {
    ...how,
    clientInformation: old.client,
    refreshToken: old.refresh,
  });
  return { ...old, access: tokens.access_token, refresh: tokens.refresh_token ?? old.refresh };
}
