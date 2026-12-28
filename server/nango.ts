import { arr, bool, compile, lit, map, num, nullable, obj, opt, str, unsafe } from '@earendil-works/pi-schema';
import type { Static, Validator } from '@earendil-works/pi-schema';
import { json, open, read, stringIn } from './shapes.ts';
import type { Ask, Connect, JsonObject, JsonValue, RecordRow } from './shapes.ts';
import { me } from './who.ts';

/** Nango keeps the logins people give us for their systems, and adds them to our requests. We only ever read. */
const HOST = process.env['NANGO_HOST'] ?? 'https://api.nango.dev', KEY = process.env['NANGO_API_KEY'] ?? '';

async function call<T>(path: string, shape: Validator<T>, { method = 'GET', headers = {}, body }: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<T> {
  if (!KEY) { throw new Error('Connecting a system needs a key for Nango. Put it into .env as NANGO_API_KEY.'); }
  const response = await fetch(`${HOST}${path}`, { method, headers: { authorization: `Bearer ${KEY}`, ...(body === undefined ? null : { 'content-type': 'application/json' }), ...headers }, ...(body === undefined ? null : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(30_000) });
  const text = await response.text();
  if (!response.ok) { throw new Error(`${path.startsWith('/proxy/') ? 'The connected system' : 'Nango'} answered with ${response.status}: ${text.slice(0, 300)}`); }
  return read(shape, JSON.parse(text), 'The answer of Nango');
}

const connections = compile(obj({ connections: arr(obj({ connection_id: str(), provider_config_key: str(), tags: opt(nullable(map(str()))) }, open)) }, open));
/** Those of this person only. The tag is compared here once more: a filter that Nango ignored must not open the data of others. */
export async function connected(): Promise<Array<{ id: string; integration: string }>> {
  if (!KEY) { return []; }
  const all = await call(`/connections?${new URLSearchParams({ 'tags[end_user_id]': me() }).toString()}`, connections);
  return all.connections.filter((c) => c.tags?.['end_user_id'] === me()).map((c) => ({ id: c.connection_id, integration: c.provider_config_key }));
}
const session = compile(obj({ data: obj({ token: str() }, open) }, open));
/** Lets the browser of this person add this one system. Without `scopes` Nango asks for its own, which can include writing. */
export const openSession = async ({ integration, scopes }: Pick<System, 'integration' | 'scopes'>): Promise<Connect> => ({ integration, host: HOST, token: (await call('/connect/sessions', session, { method: 'POST', body: { tags: { end_user_id: me() }, allowed_integrations: [integration], ...(scopes === undefined ? null : { integrations_config_defaults: { [integration]: { connection_config: { oauth_scopes_override: scopes } } } }) } })).data.token });
export async function disconnect(integration: string): Promise<void> {
  for (const c of (await connected()).filter((it) => it.integration === integration)) { await call(`/connections/${encodeURIComponent(c.id)}?${new URLSearchParams({ provider_config_key: integration }).toString()}`, compile(json), { method: 'DELETE' }); }
}

/** Notion and Linear want a question in a body, also when it only reads. No other address gets one. */
const QUESTIONS = new Set(['/v1/search', '/graphql']);
/** Reads one address of the connected system. */
export type Get = <T>(path: string, shape: Validator<T>, query?: Record<string, string>, headers?: Record<string, string>, question?: JsonObject) => Promise<T>;
const place = compile(obj({ connection_config: obj({}, open) }, open));
export const getter = (integration: string, connection: string): Get => async (path, shape, query = {}, headers = {}, question = undefined) => {
  if (question && !QUESTIONS.has(path)) { throw new Error('Connected systems are only read.'); }
  let where = path;
  // Workday and Confluence have the name or number of the customer in their addresses.
  const [slot, name] = /\{(\w+)\}/.exec(path) ?? [];
  if (slot !== undefined && name !== undefined) {
    const value = stringIn((await call(`/connections/${encodeURIComponent(connection)}?${new URLSearchParams({ provider_config_key: integration }).toString()}`, place)).connection_config, name);
    if (!value) { throw new Error(`The connection does not say its ${name}. Remove the system and add it again.`); }
    where = path.replace(slot, encodeURIComponent(value));
  }
  // Not every system reads a plus as a space.
  return call(`/proxy${where}?${new URLSearchParams(query).toString().replaceAll('+', '%20')}`, shape, { ...(question ? { method: 'POST', body: question } : null), headers: { ...Object.fromEntries(Object.entries(headers).map(([header_, value]) => [`nango-proxy-${header_}`, value])), 'provider-config-key': integration, 'connection-id': connection } });
};

export interface Found { rows: Array<RecordRow>; more: boolean }
export interface System {
  integration: string;
  /** What the person is asked to allow, with commas. Systems without it have their rights set over there. */
  scopes?: string;
  /** What the person has to type first. */
  asks?: Array<Ask>;
  /** What the agents have to know before they search. */
  hint: (get: Get) => Promise<string>;
  /** Short records, the newest first where the system can sort. `more`: there are others that were not looked at. */
  search: (get: Get, text: string, where: Record<string, string>) => Promise<Found>;
  /** One record with everything in it. */
  full: (get: Get, id: string) => Promise<RecordRow>;
}
/** So many records are looked at for one search. */
const PAGES = 3, SIZE = 100;
async function pages(load: (page: number) => Promise<Array<RecordRow>>): Promise<Found> {
  const rows: Array<RecordRow> = [];
  for (let page = 1; page <= PAGES; page++) { const next = await load(page); rows.push(...next); if (next.length < SIZE) { return { rows, more: false }; } }
  return { rows, more: true };
}

// GitHub, through a GitHub App: it sees only the repositories the person chose

const login = opt(nullable(obj({ login: str() }, open)));
const repositories = compile(obj({ repositories: arr(obj({ full_name: str() }, open)) }, open));
const commit = obj({ sha: str(), commit: obj({ message: str(), author: opt(nullable(obj({ name: opt(str()), date: opt(str()) }, open))) }, open) }, open);
const commits = compile(arr(commit)), foundCommits = compile(obj({ items: arr(commit) }, open));
const fullCommit = compile(obj({ files: opt(arr(obj({ filename: str(), patch: opt(str()) }, open))) }, open)), oneCommit = compile(commit);
const pull = obj({ number: num(), title: str(), body: opt(nullable(str())), state: str(), created_at: str(), user: login }, open);
const foundPulls = compile(obj({ items: arr(pull) }, open)), onePull = compile(pull);
const reviews = compile(arr(obj({ user: login, state: str(), body: opt(nullable(str())) }, open)));

const commitRow = (repo: string, { sha, commit: c }: { sha: string; commit: { message: string; author?: { name?: string; date?: string } | null } }): RecordRow => ({ id: `${repo}@${sha}`, type: 'commit', repo, date: c.author?.date ?? null, author: c.author?.name ?? null, message: c.message });
const pullRow = (repo: string, p: { number: number; title: string; body?: string | null; state: string; created_at: string; user?: { login: string } | null }): RecordRow => ({ id: `${repo}#${p.number}`, type: 'pull_request', repo, date: p.created_at, author: p.user?.login ?? null, title: p.title, body: p.body ?? '', state: p.state });
const repos = async (get: Get) => (await get('/installation/repositories', repositories, { per_page: String(SIZE) })).repositories.map((r) => r.full_name);
/** The name goes into an address, so only one that GitHub itself listed will do. */
async function repoOf(get: Get, name: string | undefined): Promise<string> {
  const all = await repos(get), found = all.find((r) => r === name);
  if (found === undefined) { throw new Error(`Name one of these as "repo" in where: ${all.join(', ') || 'there is none'}.`); }
  return found;
}
const github: System = {
  integration: 'github-app',
  hint: async (get) => `Every search needs "repo" in where, and looks for commits unless "type" is "pull_request". Paths, changes and reviews stand only in the full record. Repositories: ${(await repos(get)).join(', ')}`,
  async search(get, text, where) {
    const repo = await repoOf(get, where['repo']), size = { per_page: String(SIZE) };
    if (where['type'] === 'pull_request') { return pages(async (page) => (await get('/search/issues', foundPulls, { q: `${text} is:pr repo:${repo}`.trim(), sort: 'created', page: String(page), ...size })).items.map((p) => pullRow(repo, p))); }
    // GitHub does not search commits without a word to look for.
    return pages(async (page) => (text ? (await get('/search/commits', foundCommits, { q: `${text} repo:${repo}`, sort: 'author-date', page: String(page), ...size })).items : await get(`/repos/${repo}/commits`, commits, { page: String(page), ...size })).map((c) => commitRow(repo, c)));
  },
  async full(get, id) {
    const [, name, kind, which] = /^([^@#]+)([@#])([0-9a-f]+)$/.exec(id) ?? [], repo = await repoOf(get, name);
    if (kind === '@') {
      const answer = await get(`/repos/${repo}/commits/${which}`, compile(json)), { files = [] } = read(fullCommit, answer, 'The commit');
      return { ...commitRow(repo, read(oneCommit, answer, 'The commit')), path: files.map((f) => f.filename).join(', '), diff: files.map((f) => `${f.filename}\n${f.patch ?? '(no text)'}`).join('\n\n') };
    }
    const [it, said] = await Promise.all([get(`/repos/${repo}/pulls/${which}`, onePull), get(`/repos/${repo}/pulls/${which}/reviews`, reviews)]);
    return { ...pullRow(repo, it), reviews: said.map((r) => `${r.user?.login ?? 'somebody'}: ${r.state}${r.body ? ` ${r.body}` : ''}`) };
  },
};

// Zendesk

const ticket = obj({ id: num(), created_at: str(), subject: opt(nullable(str())), description: opt(nullable(str())), status: str(), priority: opt(nullable(str())), tags: opt(arr(str())) }, open);
const foundTickets = compile(obj({ results: arr(ticket) }, open)), oneTicket = compile(obj({ ticket }, open));
const comments = compile(obj({ comments: arr(obj({ public: opt(json), plain_body: opt(nullable(str())), body: opt(nullable(str())) }, open)) }, open));
const ticketRow = (t: { id: number; created_at: string; subject?: string | null; description?: string | null; status: string; priority?: string | null; tags?: Array<string> }): RecordRow => ({ id: String(t.id), type: 'ticket', date: t.created_at, subject: t.subject ?? '', text: t.description ?? '', status: t.status, priority: t.priority ?? null, tags: t.tags ?? [] });
const zendesk: System = {
  integration: 'zendesk',
  scopes: 'read',
  asks: [{ id: 'subdomain', name: 'Zendesk address', example: 'acme.zendesk.com' }],
  hint: async () => 'The records are tickets. The answers to a customer stand only in the full record, under comments.',
  search: (get, text) => pages(async (page) => (await get('/api/v2/search.json', foundTickets, { query: `type:ticket ${text}`.trim(), sort_by: 'created_at', sort_order: 'desc', per_page: String(SIZE), page: String(page) })).results.map(ticketRow)),
  async full(get, id) {
    if (!/^\d+$/.test(id)) { throw new Error(`"${id}" is not the number of a ticket.`); }
    const [it, said] = await Promise.all([get(`/api/v2/tickets/${id}.json`, oneTicket), get(`/api/v2/tickets/${id}/comments.json`, comments)]);
    return { ...ticketRow(it.ticket), comments: said.comments.map((c) => ({ public: c.public ?? null, text: c.plain_body ?? c.body ?? '' })) };
  },
};

/** For systems that cannot search for words themselves. */
const containing = (rows: Array<RecordRow>, text: string): Array<RecordRow> => { const words = text.toLowerCase().split(/\s+/).filter(Boolean); return rows.filter((row) => { const all = JSON.stringify(row).toLowerCase(); return words.every((word) => all.includes(word)); }); };

// Gmail

const header = arr(obj({ name: str(), value: str() }, open));
interface Part { mimeType?: string; headers?: Static<typeof header>; body?: { data?: string }; parts?: Array<Part> }
const part = unsafe<Part>(obj({ headers: opt(header) }, open));
const mail = obj({ snippet: opt(str()), internalDate: opt(str()), labelIds: opt(arr(str())), payload: opt(part) }, open);
const threads = compile(obj({ threads: opt(arr(obj({ id: str() }, open))), nextPageToken: opt(str()) }, open)), oneThread = compile(obj({ id: str(), messages: arr(mail) }, open));
const labels = compile(obj({ labels: opt(arr(obj({ id: str(), name: str() }, open))) }, open));
const plain = (html: string) => html.replaceAll(/<(style|script)[\s\S]*?<\/\1>/gi, '').replaceAll(/<br\s*\/?>|<\/(p|div|tr|li)>/gi, '\n').replaceAll(/<[^>]+>/g, '').replaceAll('&nbsp;', ' ').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&').replaceAll(/\n\s*\n\s*/g, '\n\n').trim();
function bodyOf(top: Part): string {
  const all = (p: Part): Array<Part> => [p, ...(p.parts ?? []).flatMap(all)], some = all(top), textOf = (type: string) => some.filter((p) => p.mimeType === type && p.body?.data).map((p) => Buffer.from(p.body?.data ?? '', 'base64url').toString('utf8')).join('\n');
  return textOf('text/plain').trim() || plain(textOf('text/html'));
}
const labelNames = async (get: Get) => new Map(((await get('/gmail/v1/users/me/labels', labels)).labels ?? []).map((l) => [l.id, l.name]));
function threadRow({ id, messages }: { id: string; messages: Array<Static<typeof mail>> }, names: Map<string, string>, whole: boolean): RecordRow {
  const said = (m: Static<typeof mail> | undefined, name: string) => m?.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '', first = messages[0];
  return { id, type: 'thread', date: first?.internalDate ? new Date(Number(first.internalDate)).toISOString() : null, subject: said(first, 'subject'), from: said(first, 'from'), label: [...new Set(messages.flatMap((m) => m.labelIds ?? []))].map((l) => names.get(l) ?? l),
    text: whole ? messages.map((m) => `From: ${said(m, 'from')}\nTo: ${said(m, 'to')}\nDate: ${said(m, 'date')}\n\n${bodyOf(m.payload ?? {})}`).join('\n\n---\n\n') : first?.snippet ?? '' };
}
const gmail: System = {
  integration: 'google-mail',
  scopes: 'https://www.googleapis.com/auth/gmail.readonly',
  hint: async (get) => `The records are threads. "text" takes the search words of Gmail, such as from: or after:2026/01/31. Everything that was written stands only in the full record. Labels: ${[...(await labelNames(get)).values()].join(', ')}`,
  async search(get, text, where) {
    const names = await labelNames(get), q = [text, where['label'] && `label:"${where['label'].replaceAll('"', '')}"`].filter(Boolean).join(' ');
    const { threads: some = [], nextPageToken } = await get('/gmail/v1/users/me/threads', threads, { maxResults: String(SIZE), ...(q ? { q } : null) }), rows: Array<RecordRow> = [];
    // The list holds only ids, so each thread is asked for, ten at a time.
    for (let at = 0; at < some.length; at += 10) { rows.push(...await Promise.all(some.slice(at, at + 10).map(async ({ id }) => threadRow(await get(`/gmail/v1/users/me/threads/${encodeURIComponent(id)}`, oneThread, { format: 'metadata' }), names, false)))); }
    return { rows, more: nextPageToken !== undefined };
  },
  full: async (get, id) => threadRow(await get(`/gmail/v1/users/me/threads/${encodeURIComponent(id)}`, oneThread, { format: 'full' }), await labelNames(get), true),
};

// Outlook, through Microsoft Graph

const address = opt(nullable(obj({ emailAddress: opt(obj({ name: opt(nullable(str())), address: opt(nullable(str())) }, open)) }, open)));
const message = obj({ id: str(), receivedDateTime: opt(nullable(str())), subject: opt(nullable(str())), bodyPreview: opt(nullable(str())), conversationId: opt(nullable(str())), categories: opt(arr(str())), from: address, body: opt(nullable(obj({ content: str() }, open))) }, open);
const messages = compile(obj({ value: arr(message), '@odata.nextLink': opt(str()) }, open)), oneMessage = compile(message);
const MAIL = 'id,receivedDateTime,subject,bodyPreview,conversationId,categories,from', AS_TEXT = { prefer: 'outlook.body-content-type="text"' };
const sender = (m: Static<typeof message>) => `${m.from?.emailAddress?.name ?? ''} <${m.from?.emailAddress?.address ?? ''}>`.trim();
const mailRow = (m: Static<typeof message>): RecordRow => ({ id: m.id, type: 'email', date: m.receivedDateTime ?? null, subject: m.subject ?? '', from: sender(m), label: m.categories ?? [], text: m.body?.content ?? m.bodyPreview ?? '' });
const outlook: System = {
  integration: 'outlook',
  scopes: 'offline_access,Mail.Read',
  hint: async () => 'The records are emails. The whole text and the other emails of the conversation stand only in the full record.',
  async search(get, text) {
    const { value, '@odata.nextLink': next } = await get('/v1.0/me/messages', messages, { $select: MAIL, $top: String(PAGES * SIZE), ...(text ? { $search: `"${text.replaceAll(/["\\]/g, ' ')}"` } : { $orderby: 'receivedDateTime desc' }) });
    return { rows: value.map(mailRow), more: next !== undefined };
  },
  async full(get, id) {
    const it = await get(`/v1.0/me/messages/${encodeURIComponent(id)}`, oneMessage, { $select: `${MAIL},body` }, AS_TEXT);
    const { value } = it.conversationId ? await get('/v1.0/me/messages', messages, { $filter: `conversationId eq '${it.conversationId.replaceAll("'", "''")}'`, $select: `${MAIL},body`, $top: '50' }, AS_TEXT) : { value: [] };
    return { ...mailRow(it), conversation: value.toSorted((a, b) => (a.receivedDateTime ?? '').localeCompare(b.receivedDateTime ?? '')).map((m) => ({ date: m.receivedDateTime ?? null, from: sender(m), text: m.body?.content ?? '' })) };
  },
};

// Slack answers with 200 also when it refuses

const line = obj({ ts: str(), user: opt(str()), username: opt(str()), text: opt(str()), reply_count: opt(num()) }, open);
const slackAnswer = obj({ ok: bool(), error: opt(str()), has_more: opt(bool()), channels: opt(arr(obj({ id: str(), name: opt(str()), is_member: opt(bool()) }, open))), messages: opt(arr(line)) }, open), slackShape = compile(slackAnswer);
async function ask(get: Get, method: string, query: Record<string, string>): Promise<Static<typeof slackAnswer>> {
  const answer = await get(`/${method}`, slackShape, query);
  if (!answer.ok) { throw new Error(`Slack refused: ${answer.error ?? 'without a reason'}`); }
  return answer;
}
const channels = async (get: Get) => ((await ask(get, 'conversations.list', { types: 'public_channel', exclude_archived: 'true', limit: '1000' })).channels ?? []).filter((c) => c.is_member);
async function channelOf(get: Get, fits: (c: { id: string; name?: string }) => boolean): Promise<{ id: string; name: string }> {
  const all = await channels(get), found = all.find(fits);
  if (!found) { throw new Error(`Name one of these as "channel" in where: ${all.map((c) => c.name).join(', ') || 'there is none. The person has to add the app to a channel in Slack first'}.`); }
  return { id: found.id, name: found.name ?? found.id };
}
const lineRow = (c: { id: string; name: string }, m: Static<typeof line>): RecordRow => ({ id: `${c.id}/${m.ts}`, type: 'thread', channel: c.name, date: new Date(Number(m.ts) * 1000).toISOString(), from: m.user ?? m.username ?? null, text: m.text ?? '', replies: m.reply_count ?? 0 });
const slack: System = {
  integration: 'slack',
  scopes: 'channels:read,channels:history',
  hint: async (get) => `Every search needs "channel" in where. The replies stand only in the full record. Channels that the app was added to: ${(await channels(get)).map((c) => c.name).join(', ') || 'none. The person has to add it to a channel in Slack first'}`,
  async search(get, text, where) {
    const channel = await channelOf(get, (c) => c.name === where['channel']), { messages: some = [], has_more: more = false } = await ask(get, 'conversations.history', { channel: channel.id, limit: String(PAGES * SIZE) });
    return { rows: containing(some.map((m) => lineRow(channel, m)), text), more };
  },
  async full(get, id) {
    const [, where, ts = ''] = /^(\w+)\/([\d.]+)$/.exec(id) ?? [], channel = await channelOf(get, (c) => c.id === where), { messages: some = [] } = await ask(get, 'conversations.replies', { channel: channel.id, ts, limit: '200' });
    if (!some[0]) { throw new Error(`There is no message "${id}".`); }
    return { ...lineRow(channel, some[0]), text: some.map((m) => `${m.user ?? m.username ?? 'somebody'}: ${m.text ?? ''}`).join('\n') };
  },
};

// Salesforce has no right that only reads: whoever connects it brings their own rights

const CASE = { number: 'CaseNumber', date: 'CreatedDate', subject: 'Subject', text: 'Description', reason: 'Reason', status: 'Status', priority: 'Priority', origin: 'Origin' } as const;
const text_ = opt(nullable(str())), oneCase = obj({ Id: str(), CaseNumber: text_, CreatedDate: text_, Subject: text_, Description: text_, Reason: text_, Status: text_, Priority: text_, Origin: text_ }, open);
const found = compile(obj({ records: arr(oneCase) }, open)), foundWords = compile(obj({ searchRecords: arr(oneCase) }, open));
const caseComments = compile(obj({ records: arr(obj({ CommentBody: text_, CreatedDate: text_ }, open)) }, open));
const caseRow = (c: Static<typeof oneCase>): RecordRow => ({ id: c.Id, type: 'case', ...Object.fromEntries(Object.entries(CASE).map(([name, field]) => [name, c[field] ?? null])) });
const soql = (value: string) => `'${value.replaceAll('\\', '$&$&').replaceAll("'", String.raw`\'`)}'`;
const REST = '/services/data/v60.0', FIELDS = `Id, ${Object.values(CASE).join(', ')}`;
const salesforce: System = {
  integration: 'salesforce',
  scopes: 'api,refresh_token',
  hint: async () => 'The records are customer cases. "where" takes number, reason, status, priority and origin. Comments stand only in the full record.',
  async search(get, text, where) {
    const most = PAGES * SIZE, only = (['number', 'reason', 'status', 'priority', 'origin'] as const).flatMap((f) => (where[f] === undefined ? [] : [`${CASE[f]} = ${soql(where[f])}`])).join(' AND ');
    const rest = `${only && ` WHERE ${only}`} ORDER BY CreatedDate DESC LIMIT ${most}`, words = text.split(/\s+/).filter(Boolean).map((word) => word.replaceAll(/[?&|!{}[\]()^~*:\\"'+-]/g, String.raw`\$&`)).join(' AND ');
    const rows = words ? (await get(`${REST}/search`, foundWords, { q: `FIND {${words}} IN ALL FIELDS RETURNING Case(${FIELDS}${rest})` })).searchRecords : (await get(`${REST}/query`, found, { q: `SELECT ${FIELDS} FROM Case${rest}` })).records;
    return { rows: rows.map(caseRow), more: rows.length === most };
  },
  async full(get, id) {
    if (!/^\w{15,18}$/.test(id)) { throw new Error(`"${id}" is not the id of a case.`); }
    const [{ records: [it] }, said] = await Promise.all([get(`${REST}/query`, found, { q: `SELECT ${FIELDS} FROM Case WHERE Id = '${id}'` }), get(`${REST}/query`, caseComments, { q: `SELECT CommentBody, CreatedDate FROM CaseComment WHERE ParentId = '${id}' ORDER BY CreatedDate` })]);
    if (!it) { throw new Error(`There is no case "${id}".`); }
    return { ...caseRow(it), comments: said.records.map((c) => ({ date: c.CreatedDate ?? null, text: c.CommentBody ?? '' })) };
  },
};

// SAP and Workday: business objects, handed on with the field names of the system

const thing = unsafe<JsonObject>(obj({}, open)), things = compile(obj({ value: arr(thing) }, open)), thingsV2 = compile(obj({ d: obj({ results: arr(thing) }, open) }, open)), oneThing = compile(thing), oneThingV2 = compile(obj({ d: thing }, open));
const isObject = (value: JsonValue): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
/** Without empty fields and links. A reference in Workday becomes its name. */
function tidy(value: JsonValue): JsonValue {
  if (Array.isArray(value)) { return value.map(tidy); }
  if (!isObject(value)) { return value; }
  if (typeof value['descriptor'] === 'string' && Object.keys(value).every((k) => ['id', 'descriptor', 'href'].includes(k))) { return value['descriptor']; }
  if (Array.isArray(value['results'])) { return value['results'].map(tidy); }
  return fields(value);
}
const fields = (value: JsonObject): JsonObject => Object.fromEntries(Object.entries(value).flatMap(([k, v]) => (v === null || v === '' || /^(__|@odata|SAP__|href$)/.test(k) || (isObject(v) && '__deferred' in v) ? [] : [[k, tidy(v)]])));
const asRow = (type: string, id: string, value: JsonObject): RecordRow => ({ ...fields(value), id, type });
const idOf = (value: JsonObject, field: string) => String(value[field] ?? '');
/** The key goes into an address between quotes. */
const key = (id: string) => encodeURIComponent(id.replaceAll("'", "''"));
const ORDERS = '/sap/opu/odata4/sap/api_purchaseorder_2/srvd_a2x/sap/purchaseorder/0001/PurchaseOrder', INVOICES = '/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SupplierInvoice', PRODUCTS = '/sap/opu/odata/sap/API_PRODUCT_SRV/A_Product';
const JSON_ONLY = { accept: 'application/json' };
const invoiceRow = (v: JsonObject) => asRow('supplier_invoice', `invoice/${idOf(v, 'SupplierInvoice')}/${idOf(v, 'FiscalYear')}`, v);
const sap: System = {
  integration: 'sap-odata-basic',
  asks: [{ id: 'apiServer', name: 'API server', example: 'my000001-api.s4hana.cloud.sap' }, { id: 'username', name: 'User', login: true }, { id: 'password', name: 'Password', secret: true, login: true }],
  hint: async () => 'Every search needs "type" in where: purchase_order, supplier_invoice or product. The fields have the names of SAP. Items and notes stand only in the full record.',
  async search(get, text, where) {
    const most = PAGES * SIZE, $top = String(most), type = where['type'];
    const rows = type === 'purchase_order' ? (await get(ORDERS, things, { $top, $orderby: 'PurchaseOrderDate desc' }, JSON_ONLY)).value.map((v) => asRow(type, `order/${idOf(v, 'PurchaseOrder')}`, v))
      : type === 'supplier_invoice' ? (await get(INVOICES, thingsV2, { $top, $orderby: 'PostingDate desc' }, JSON_ONLY)).d.results.map(invoiceRow)
      : type === 'product' ? (await get(PRODUCTS, thingsV2, { $top, $expand: 'to_Description' }, JSON_ONLY)).d.results.map((v) => asRow(type, `product/${idOf(v, 'Product')}`, v)) : null;
    if (!rows) { throw new Error('Name purchase_order, supplier_invoice or product as "type" in where.'); }
    return { rows: containing(rows, text), more: rows.length === most };
  },
  async full(get, id) {
    const [, kind, which = ''] = /^(order|invoice|product)\/(.+)$/s.exec(id) ?? [];
    if (kind === 'order') { return asRow('purchase_order', id, await get(`${ORDERS}('${key(which)}')`, oneThing, { $expand: '_PurchaseOrderItem,_PurchaseOrderNote' }, JSON_ONLY)); }
    if (kind === 'invoice') { const [number = '', year = ''] = which.split('/'); return invoiceRow((await get(`${INVOICES}(SupplierInvoice='${key(number)}',FiscalYear='${key(year)}')`, oneThingV2, { $expand: 'to_SuplrInvcItemPurOrdRef' }, JSON_ONLY)).d); }
    if (kind === 'product') { return asRow('product', id, (await get(`${PRODUCTS}('${key(which)}')`, oneThingV2, { $expand: 'to_Description' }, JSON_ONLY)).d); }
    throw new Error(`"${id}" is not the id of a record in SAP.`);
  },
};

const collection = compile(obj({ data: arr(thing) }, open));
const WORKDAY: Record<string, string> = { worker: '/staffing/v7/{tenant}/workers', requisition: '/procurement/v5/{tenant}/requisitions' };
const workday: System = {
  integration: 'workday-refresh-token',
  asks: [
    { id: 'tokenDomain', name: 'Host', example: 'wd3-impl-services1.workday.com' }, { id: 'tenant', name: 'Tenant', example: 'acme' }, { id: 'clientId', name: 'Client ID', login: true },
    { id: 'clientSecret', name: 'Client secret', secret: true, login: true }, { id: 'refreshToken', name: 'Refresh token', secret: true, login: true },
  ],
  hint: async () => 'Every search needs "type" in where: worker or requisition. The fields have the names of Workday.',
  async search(get, text, where) {
    const type = where['type'] ?? '', path = WORKDAY[type];
    if (path === undefined) { throw new Error('Name worker or requisition as "type" in where.'); }
    const { rows, more } = await pages(async (page) => (await get(path, collection, { limit: String(SIZE), offset: String((page - 1) * SIZE) })).data.map((v) => asRow(type, `${type}/${idOf(v, 'id')}`, v)));
    return { rows: containing(rows, text), more };
  },
  async full(get, id) {
    const [, type = '', which] = /^(\w+)\/([\w=-]+)$/.exec(id) ?? [], path = WORKDAY[type];
    if (path === undefined || which === undefined) { throw new Error(`"${id}" is not the id of a record in Workday.`); }
    return asRow(type, id, await get(`${path}/${encodeURIComponent(which)}`, oneThing));
  },
};

/** For systems that name the next page themselves. */
async function following(load: (from: string | undefined) => Promise<{ rows: Array<RecordRow>; next: string | undefined }>): Promise<Found> {
  const rows: Array<RecordRow> = [];
  let from: string | undefined;
  for (let page = 1; page <= PAGES; page++) { const it = await load(from); rows.push(...it.rows); from = it.next; if (!from) { return { rows, more: false }; } }
  return { rows, more: true };
}
const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

// Confluence

const WIKI = '/ex/confluence/{cloudId}/wiki', spaces = compile(obj({ results: arr(obj({ key: str(), name: str() }, open)) }, open));
const foundPages = compile(obj({ results: arr(obj({ title: opt(str()), excerpt: opt(str()), url: opt(str()), lastModified: opt(str()), content: opt(obj({ id: str(), title: opt(str()) }, open)) }, open)), _links: opt(obj({ next: opt(str()) }, open)) }, open));
const onePage = compile(obj({ id: str(), title: str(), createdAt: opt(str()), version: opt(obj({ createdAt: opt(str()) }, open)), body: opt(obj({ view: opt(obj({ value: str() }, open)) }, open)), _links: opt(obj({ webui: opt(str()) }, open)) }, open));
const spaceIn = (url: string | undefined) => { const key = /\/spaces\/([^/?#]+)/.exec(url ?? '')?.[1]; return key === undefined ? null : decodeURIComponent(key); };
const quoted = (value: string) => `"${value.replaceAll(/["\\]/g, ' ')}"`;
const confluence: System = {
  integration: 'confluence',
  scopes: 'offline_access,read:page:confluence,read:space:confluence,read:content-details:confluence',
  hint: async (get) => `The records are pages. "space" in where takes a key. The whole text stands only in the full record. Spaces: ${(await get(`${WIKI}/api/v2/spaces`, spaces, { limit: '250' })).results.map((s) => `${s.key} (${s.name})`).join(', ')}`,
  search(get, text, where) {
    const cql = ['type = page', ...(where['space'] === undefined ? [] : [`space = ${quoted(where['space'])}`]), ...wordsOf(text).map((word) => `text ~ ${quoted(word)}`)].join(' AND ');
    return following(async (cursor) => {
      const { results, _links: links } = await get(`${WIKI}/rest/api/search`, foundPages, { cql: `${cql} ORDER BY lastmodified DESC`, limit: String(SIZE), excerpt: 'indexed_unescaped', ...(cursor === undefined ? null : { cursor }) });
      return { next: links?.next === undefined ? undefined : new URL(links.next, 'http://x').searchParams.get('cursor') ?? undefined, rows: results.flatMap((r) => (r.content ? [{ id: r.content.id, type: 'page', date: r.lastModified ?? null, title: r.content.title ?? r.title ?? '', space: spaceIn(r.url), text: r.excerpt ?? '' }] : [])) };
    });
  },
  async full(get, id) {
    if (!/^\d+$/.test(id)) { throw new Error(`"${id}" is not the id of a page.`); }
    const it = await get(`${WIKI}/api/v2/pages/${id}`, onePage, { 'body-format': 'view' });
    return { id, type: 'page', date: it.version?.createdAt ?? it.createdAt ?? null, title: it.title, space: spaceIn(it._links?.webui), text: plain(it.body?.view?.value ?? '') };
  },
};

// Notion: the person chooses the pages. We ask only to read, but its docs do not say that this narrows what the shared app of Nango may do

const SINCE = { 'notion-version': '2026-03-11' };
const notionPage = obj({ id: str(), created_time: opt(str()), last_edited_time: opt(str()), url: opt(nullable(str())), properties: opt(obj({}, open)) }, open);
const notionPages = compile(obj({ results: arr(notionPage), next_cursor: opt(nullable(str())) }, open)), oneNotionPage = compile(notionPage), markdown = compile(obj({ markdown: str(), truncated: opt(bool()) }, open));
const titled = compile(obj({ type: lit('title'), title: arr(obj({ plain_text: str() }, open)) }, open));
const titleOf = (p: Static<typeof notionPage>) => Object.values(p.properties ?? {}).flatMap((v) => (titled.check(v) ? v.title.map((t) => t.plain_text) : [])).join('');
const notionRow = (p: Static<typeof notionPage>): RecordRow => ({ id: p.id, type: 'page', date: p.last_edited_time ?? p.created_time ?? null, title: titleOf(p), url: p.url ?? null });
const notion: System = {
  integration: 'notion',
  scopes: 'read_content',
  hint: async () => 'The records are the pages the person shared. A search looks only at titles. The text stands only in the full record.',
  search: (get, text) => following(async (from) => {
    const { results, next_cursor: next } = await get('/v1/search', notionPages, {}, SINCE, { ...(text ? { query: text } : null), filter: { property: 'object', value: 'page' }, sort: { timestamp: 'last_edited_time', direction: 'descending' }, page_size: SIZE, ...(from === undefined ? null : { start_cursor: from }) });
    return { rows: results.map(notionRow), next: next ?? undefined };
  }),
  async full(get, id) {
    if (!/^[\da-f-]{32,36}$/i.test(id)) { throw new Error(`"${id}" is not the id of a page.`); }
    const [it, said] = await Promise.all([get(`/v1/pages/${id}`, oneNotionPage, {}, SINCE), get(`/v1/pages/${id}/markdown`, markdown, { markdown_version: 'v2' }, SINCE)]);
    return { ...notionRow(it), text: said.markdown, ...(said.truncated ? { cut: 'The page is longer than Notion hands out at once.' } : null) };
  },
};

// Linear

const named = opt(nullable(obj({ name: str() }, open)));
const ISSUE_FIELDS = { identifier: str(), title: str(), description: opt(nullable(str())), createdAt: str(), priorityLabel: opt(str()), state: named, project: named, team: opt(nullable(obj({ key: str() }, open))), labels: opt(obj({ nodes: arr(obj({ name: str() }, open)) }, open)) };
const issue = obj(ISSUE_FIELDS, open);
const someIssues = obj({ nodes: arr(issue), pageInfo: obj({ hasNextPage: bool(), endCursor: opt(nullable(str())) }, open) }, open);
const issueComments = obj({ nodes: arr(obj({ body: str(), createdAt: str(), user: opt(nullable(obj({ displayName: str() }, open))) }, open)) }, open);
const linearAnswer = compile(obj({ data: opt(nullable(obj({ found: opt(nullable(someIssues)), issue: opt(nullable(obj({ ...ISSUE_FIELDS, comments: opt(issueComments) }, open))), teams: opt(obj({ nodes: arr(obj({ key: str(), name: str() }, open)) }, open)) }, open))), errors: opt(arr(obj({ message: str() }, open))) }, open));
async function linearAsk(get: Get, query: string, variables: JsonObject = {}) {
  const { data, errors } = await get('/graphql', linearAnswer, {}, {}, { query, variables });
  if (!data || errors?.length) { throw new Error(`Linear refused: ${errors?.[0]?.message ?? 'without a reason'}`); }
  return data;
}
const ISSUE = 'identifier title description createdAt priorityLabel state { name } project { name } team { key } labels(first: 10) { nodes { name } }';
const issueRow = (i: Static<typeof issue>): RecordRow => ({ id: i.identifier, type: 'issue', date: i.createdAt, title: i.title, text: i.description ?? '', state: i.state?.name ?? null, priority: i.priorityLabel ?? null, team: i.team?.key ?? null, project: i.project?.name ?? null, label: (i.labels?.nodes ?? []).map((l) => l.name) });
const linear: System = {
  integration: 'linear',
  scopes: 'read',
  hint: async (get) => `The records are issues. "where" takes team (its key), state, priority, project and label. Comments stand only in the full record. Teams: ${((await linearAsk(get, '{ teams(first: 100) { nodes { key name } } }')).teams?.nodes ?? []).map((t) => `${t.key} (${t.name})`).join(', ')}`,
  search(get, text, where) {
    const filter = { ...(where['team'] === undefined ? null : { team: { key: { eq: where['team'] } } }), ...(where['state'] === undefined ? null : { state: { name: { eq: where['state'] } } }) };
    const what = `(first: ${SIZE}, after: $after, filter: $filter, includeArchived: true, orderBy: createdAt`, fields_ = `{ nodes { ${ISSUE} } pageInfo { hasNextPage endCursor } }`;
    return following(async (after = undefined) => {
      const variables = { filter, after: after ?? null }, { found: it } = text ? await linearAsk(get, `query($after: String, $filter: IssueFilter, $term: String!) { found: searchIssues${what}, term: $term, includeComments: true) ${fields_} }`, { ...variables, term: text }) : await linearAsk(get, `query($after: String, $filter: IssueFilter) { found: issues${what}) ${fields_} }`, variables);
      return { rows: (it?.nodes ?? []).map(issueRow), next: it?.pageInfo.hasNextPage ? it.pageInfo.endCursor ?? undefined : undefined };
    });
  },
  async full(get, id) {
    const { issue: it } = await linearAsk(get, `query($id: String!) { issue(id: $id) { ${ISSUE} comments(first: 100) { nodes { body createdAt user { displayName } } } } }`, { id });
    if (!it) { throw new Error(`There is no issue "${id}".`); }
    return { ...issueRow(it), comments: (it.comments?.nodes ?? []).map((c) => ({ date: c.createdAt, from: c.user?.displayName ?? null, text: c.body })) };
  },
};

// ServiceNow

const TICKETS = 'sys_id,number,sys_created_on,short_description,description,state,priority,category,assignment_group,close_code,close_notes', NOW = new Set(['incident', 'change_request', 'problem']);
const nowRows = compile(obj({ result: arr(thing) }, open)), nowRow = compile(obj({ result: thing }, open)), AS_SHOWN = { sysparm_display_value: 'true', sysparm_exclude_reference_link: 'true' };
const servicenow: System = {
  integration: 'servicenow-oauth2-cc',
  asks: [{ id: 'hostname', name: 'Address', example: 'acme.service-now.com' }, { id: 'client_id', name: 'Client ID', login: true }, { id: 'client_secret', name: 'Client secret', secret: true, login: true }],
  hint: async () => 'Every search needs "type" in where: incident, change_request or problem. The fields have the names of ServiceNow. Comments and work notes stand only in the full record.',
  async search(get, text, where) {
    const type = where['type'] ?? '', most = PAGES * SIZE;
    if (!NOW.has(type)) { throw new Error('Name incident, change_request or problem as "type" in where.'); }
    const query = [...wordsOf(text.replaceAll('^', ' ')).map((word) => `short_descriptionLIKE${word}^ORdescriptionLIKE${word}`), 'ORDERBYDESCsys_created_on'].join('^');
    const { result } = await get(`/api/now/table/${type}`, nowRows, { sysparm_query: query, sysparm_fields: TICKETS, sysparm_limit: String(most), ...AS_SHOWN });
    return { rows: result.map((v) => asRow(type, `${type}/${idOf(v, 'sys_id')}`, v)), more: result.length === most };
  },
  async full(get, id) {
    const [, type = '', which = ''] = /^(\w+)\/([\da-f]{32})$/.exec(id) ?? [];
    if (!NOW.has(type)) { throw new Error(`"${id}" is not the id of a record in ServiceNow.`); }
    return asRow(type, id, (await get(`/api/now/table/${type}/${which}`, nowRow, { sysparm_fields: `${TICKETS},comments,work_notes`, ...AS_SHOWN })).result);
  },
};

export const SYSTEMS: Readonly<Record<string, System>> = { gmail, outlook, slack, salesforce, zendesk, sap, workday, github, confluence, notion, linear, servicenow };
