import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { LOGIN } from './who.ts';

/** The addresses that people give us: servers of tools, and what their own tools call. */
const PRIVATE = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.168.0.0', 16],
] as const) {
  PRIVATE.addSubnet(net, bits, 'ipv4');
}
for (const [net, bits] of [
  ['::', 127],
  ['fc00::', 7],
  ['fe80::', 10],
] as const) {
  PRIVATE.addSubnet(net, bits, 'ipv6');
}
const isPrivate = (ip: string) => PRIVATE.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Whoever sits at this computer may use servers on it. Others who sign in may not reach into the network it stands in. */
export async function checkAddress(text: string): Promise<URL> {
  const url = URL.parse(text);
  if (!url) {
    throw new Error('This is not a web address.');
  }
  if (url.username || url.password) {
    throw new Error('Put the key in its own field, not into the address.');
  }
  if (!LOGIN && url.protocol === 'http:' && LOCAL.has(url.hostname)) {
    return url;
  }
  if (url.protocol !== 'https:') {
    throw new Error('The address must start with https://.');
  }
  if (LOGIN) {
    const host = url.hostname.replaceAll(/^\[|\]$/g, ''),
      found = isIP(host)
        ? [host]
        : (
            await lookup(host, { all: true }).catch(() => {
              throw new Error(`${host} was not found.`);
            })
          ).map((a) => a.address);
    if (found.some(isPrivate)) {
      throw new Error('This address lies in a private network.');
    }
  }
  return url;
}
/** Fetch for such an address. It follows no redirect, because the key would go along. */
export const fetchThere = async (url: string | URL, init?: RequestInit): Promise<Response> =>
  fetch(await checkAddress(String(url)), { ...init, redirect: 'error' });
export function checkHeader(name: string): string {
  const it = name.trim() || 'Authorization';
  if (!/^[\w-]+$/.test(it)) {
    throw new Error(`"${name}" cannot be the name of a header.`);
  }
  return it;
}
export const headersWith = (header: string, key: string | undefined): Record<string, string> =>
  key ? { [header]: header.toLowerCase() === 'authorization' && !key.includes(' ') ? `Bearer ${key}` : key } : {};
