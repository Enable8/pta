import { arr, compile, obj, opt, str } from '@earendil-works/pi-schema';
import { checkAddress, checkHeader, fetchThere, headersWith } from './address.ts';
import { readJson, writeJson } from './files.ts';
import { customTool, customToolShape, read } from './shapes.ts';
import type { CustomTool, JsonObject, JsonValue } from './shapes.ts';
import { mine } from './who.ts';

/** The tools a person made. What runs, runs in the sandbox of the agent. What is asked over the web is asked from here. */
const FILE = () => mine('tools.json'),
  storedShape = compile(arr(obj({ tool: customTool, key: opt(str()) })));
const stored = () => readJson(FILE(), storedShape) ?? [];
export const customTools = (): Array<{ tool: CustomTool; keyed: boolean }> =>
  stored().map(({ tool, key }) => ({ tool, keyed: Boolean(key) }));

const holes = (
  tool: CustomTool,
  text: string,
  fill: (value: JsonValue | undefined, name: string) => string,
  args: JsonObject = {},
) =>
  text.replaceAll(/\{(\w+)\}/g, (whole, name: string) =>
    tool.parameters.some((p) => p.name === name) ? fill(args[name], name) : whole,
  );
/** Our quotes around a value end at a quote of the command, so the value would stand open there. */
function checkQuotes(tool: CustomTool): void {
  let quote = '';
  for (let i = 0; i < tool.text.length; i++) {
    const c = tool.text[i];
    if (c === '\\' && quote !== "'") {
      i++;
    } else if (quote ? c === quote : c === '"' || c === "'") {
      quote = quote ? '' : c;
    } else if (quote && c === '{') {
      holes(tool, tool.text.slice(i).match(/^\{\w+\}/)?.[0] ?? '', (_, name) => {
        throw new Error(`Write {${name}} without quotes around it. They are added.`);
      });
    }
  }
}
export async function saveTool(
  name: string,
  body: { tool?: unknown; key?: unknown },
  taken: (name: string) => boolean,
): Promise<void> {
  const tool = read(customToolShape, body.tool, 'The tool'),
    names = tool.parameters.map((p) => p.name);
  if (tool.name !== name || !/^[a-z][a-z0-9_]{0,47}$/.test(name) || name.startsWith('mcp_')) {
    throw new Error('Name the tool with lowercase letters, digits and underscores, at most 48.');
  }
  if (taken(name)) {
    throw new Error(`There is a built-in tool "${name}".`);
  }
  if (!tool.description.trim()) {
    throw new Error('Say what the tool does. The agents choose it by that.');
  }
  if (names.some((n) => !/^[a-zA-Z]\w{0,47}$/.test(n)) || new Set(names).size < names.length) {
    throw new Error('Name each parameter once, with letters, digits and underscores.');
  }
  if (!Number.isInteger(tool.seconds) || tool.seconds < 1 || tool.seconds > 120) {
    throw new Error('It can run between 1 and 120 seconds.');
  }
  if (tool.kind === 'http') {
    const url = tool.url ?? '';
    if (/^[^/]*\/\/[^/?#]*\{/.test(url)) {
      throw new Error('A parameter cannot stand in the name of the server.');
    }
    await checkAddress(holes(tool, url, () => 'x'));
    tool.header = checkHeader(tool.header ?? '');
  } else if (!tool.text.trim()) {
    throw new Error(`Write the ${tool.kind}.`);
  }
  if (tool.kind === 'command') {
    checkQuotes(tool);
  }
  const all = stored(),
    at = all.findIndex((s) => s.tool.name === name),
    key = typeof body.key === 'string' ? body.key.trim() : all[at]?.key;
  const next = { tool, ...(key ? { key } : null) };
  writeJson(FILE(), at < 0 ? [...all, next] : all.with(at, next), 0o600);
}
export const removeTool = (name: string): void =>
  writeJson(
    FILE(),
    stored().filter((s) => s.tool.name !== name),
    0o600,
  );

const quoted = (text: string) => `'${text.replaceAll("'", String.raw`'\''`)}'`;
const plain = (value: JsonValue | undefined) =>
  value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
/** What a command or script is in the shell. */
export function commandOf(tool: CustomTool, args: JsonObject): string {
  if (tool.kind === 'command') {
    return holes(tool, tool.text, (value) => quoted(plain(value)), args);
  }
  const file = `/tmp/${tool.name}.py`;
  return `printf %s ${quoted(Buffer.from(tool.text).toString('base64'))} | base64 -d > ${file} && python3 ${file} ${quoted(JSON.stringify(args))}`;
}
export function requestOf(tool: CustomTool, args: JsonObject): { method: string; url: string; body?: string } {
  const method = tool.method ?? 'GET',
    url = holes(tool, tool.url ?? '', (value) => encodeURIComponent(plain(value)), args);
  const inJson = (value: JsonValue | undefined, name: string) =>
    tool.parameters.find((p) => p.name === name)?.type === 'string'
      ? JSON.stringify(plain(value)).slice(1, -1)
      : JSON.stringify(value ?? null);
  return {
    method,
    url,
    ...(method === 'GET' || !tool.text.trim() ? null : { body: holes(tool, tool.text, inJson, args) }),
  };
}
export async function askThere(tool: CustomTool, args: JsonObject, signal: AbortSignal | undefined): Promise<string> {
  const { method, url, body } = requestOf(tool, args),
    limit = AbortSignal.timeout(tool.seconds * 1000);
  const headers = {
    ...(body === undefined ? null : { 'content-type': 'application/json' }),
    ...headersWith(tool.header ?? 'Authorization', stored().find((s) => s.tool.name === tool.name)?.key),
  };
  const response = await fetchThere(url, {
      method,
      headers,
      ...(body === undefined ? null : { body }),
      signal: signal ? AbortSignal.any([signal, limit]) : limit,
    }),
    text = await response.text();
  if (!response.ok) {
    throw new Error(`It answered with ${response.status}: ${text.slice(0, 1000)}`);
  }
  return text;
}
