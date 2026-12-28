import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import { compile, obj } from '@earendil-works/pi-schema';
import type { JsonValue } from '../server/shapes.ts';

/** A stand-in for Nango and the systems behind it. It ignores the filter for the person, as a broken one would. */
const asked: Array<string> = [], sessions: Array<string> = [];
const connections = ['github-app', 'zendesk', 'google-mail', 'outlook', 'slack', 'salesforce', 'sap-odata-basic', 'workday-refresh-token', 'confluence', 'notion', 'linear', 'servicenow-oauth2-cc'].map((key) => ({ connection_id: `of-ann-${key}`, provider_config_key: key, tags: { end_user_id: 'ann' } }));
const COMMIT = { sha: 'abc123', commit: { message: 'Fix the oven', author: { name: 'Ilse', date: '2026-07-01T00:00:00Z' } } };
const THREAD = { id: 't1', messages: [{ snippet: 'Where is…', internalDate: '1767225600000', labelIds: ['L1'], payload: { mimeType: 'multipart/alternative', headers: [{ name: 'Subject', value: 'Late' }, { name: 'From', value: 'uma@soy.example' }], parts: [{ mimeType: 'text/plain', body: { data: Buffer.from('Where is my tofu?').toString('base64url') } }, { mimeType: 'text/html', body: { data: 'eA' } }] } }] };
const EMAIL = { id: 'e1=', receivedDateTime: '2026-01-02T00:00:00Z', subject: 'Late', bodyPreview: 'Hello', conversationId: 'k1', categories: ['Delivery'], from: { emailAddress: { name: 'Fenn', address: 'fenn@example.net' } }, body: { content: 'Hello there' } };
const ORDER = { '@odata.etag': 'x', PurchaseOrder: '4500017324', PurchaseOrderDate: '2026-10-07', Supplier: '10300451', Language: '', SAP__Messages: [] };
const INVOICE = { __metadata: { id: 'x' }, SupplierInvoice: '51', FiscalYear: '2026', to_SupplierInvoiceBlock: { __deferred: { uri: 'x' } }, to_SuplrInvcItemPurOrdRef: { results: [{ PurchaseOrder: '4500017324' }] } };
const WORKER = { id: 'w1', descriptor: 'Yaro', primaryJob: { id: 'j', descriptor: 'Planner', location: { id: 'l', descriptor: 'Rotterdam' } } };
const CASES = [{ Id: '500000000000001AAA', Subject: 'Bitter', Description: 'The curry is bitter', Reason: 'Recipe problem', Status: 'Closed' }, { Id: '500000000000002AAA', Subject: 'Empty', Description: null, Reason: 'Other', Status: 'Closed' }];
const ORDERS = '/proxy/sap/opu/odata4/sap/api_purchaseorder_2/srvd_a2x/sap/purchaseorder/0001/PurchaseOrder', INVOICES = '/proxy/sap/opu/odata/sap/API_SUPPLIERINVOICE_PROCESS_SRV/A_SupplierInvoice';
const NOTE = '0123456789abcdef0123456789abcdef', PAGE = { id: NOTE, last_edited_time: '2026-01-02T00:00:00Z', properties: { Name: { type: 'title', title: [{ plain_text: 'Curry' }] }, Tags: { type: 'multi_select' } } };
const ISSUE = { identifier: 'KIT-7', title: 'Oven', description: 'Too hot', createdAt: '2026-01-02T00:00:00Z', state: { name: 'Done' }, team: { key: 'KIT' }, labels: { nodes: [{ name: 'bug' }] } };
const INCIDENT = { sys_id: NOTE, number: 'INC001', short_description: 'Fridge', state: 'Closed', category: '' };
const ANSWERS: Record<string, JsonValue> = {
  '/connections/of-ann-confluence': { connection_config: { cloudId: 'cloud-1' } }, '/proxy/ex/confluence/cloud-1/wiki/rest/api/search': { results: [{ content: { id: '77', title: 'Recipes' }, excerpt: 'How we', url: '/spaces/KIT/pages/77/Recipes', lastModified: '2026-01-02' }], _links: {} },
  '/proxy/ex/confluence/cloud-1/wiki/api/v2/pages/77': { id: '77', title: 'Recipes', body: { view: { value: '<p>How we <b>cook</b></p>' } }, _links: { webui: '/spaces/KIT/pages/77/Recipes' } },
  '/proxy/v1/search': { results: [PAGE], next_cursor: null }, [`/proxy/v1/pages/${NOTE}`]: PAGE, [`/proxy/v1/pages/${NOTE}/markdown`]: { markdown: '# Curry', truncated: false },
  '/proxy/graphql': { data: { found: { nodes: [ISSUE], pageInfo: { hasNextPage: false } }, issue: { ...ISSUE, comments: { nodes: [{ body: 'Fixed', createdAt: '2026-01-03', user: { displayName: 'Ilse' } }] } } } },
  '/proxy/api/now/table/incident': { result: [INCIDENT] }, [`/proxy/api/now/table/incident/${NOTE}`]: { result: { ...INCIDENT, work_notes: 'Replaced' } },
  '/proxy/gmail/v1/users/me/labels': { labels: [{ id: 'L1', name: 'Questions' }] }, '/proxy/gmail/v1/users/me/threads': { threads: [{ id: 't1' }] }, '/proxy/gmail/v1/users/me/threads/t1': THREAD,
  '/proxy/v1.0/me/messages': { value: [EMAIL] }, '/proxy/v1.0/me/messages/e1%3D': EMAIL,
  '/proxy/conversations.list': { ok: true, channels: [{ id: 'C1', name: 'kitchen', is_member: true }, { id: 'C2', name: 'private', is_member: false }] },
  '/proxy/conversations.history': { ok: true, has_more: false, messages: [{ ts: '1767225600.000100', user: 'U1', text: 'Too salty', reply_count: 1 }] }, '/proxy/conversations.replies': { ok: true, messages: [{ ts: '1767225600.000100', user: 'U1', text: 'Too salty' }, { ts: '1767225601.000100', user: 'U2', text: 'Halve it' }] },
  [ORDERS]: { value: [ORDER] }, [`${ORDERS}('4500017324')`]: { ...ORDER, _PurchaseOrderItem: [{ Material: 'RB-210', NetAmount: 3500 }] }, [INVOICES]: { d: { results: [INVOICE] } }, [`${INVOICES}(SupplierInvoice='51',FiscalYear='2026')`]: { d: INVOICE },
  '/connections/of-ann-workday-refresh-token': { connection_config: { tenant: 'acme' } }, '/proxy/staffing/v7/acme/workers': { total: 1, data: [WORKER] }, '/proxy/staffing/v7/acme/workers/w1': WORKER,
  '/proxy/installation/repositories': { repositories: [{ full_name: 'kitchen/cards' }] },
  '/proxy/repos/kitchen/cards/commits': [COMMIT], '/proxy/repos/kitchen/cards/commits/abc123': { ...COMMIT, files: [{ filename: 'a.yaml', patch: '-1\n+2' }] },
  '/proxy/api/v2/search.json': { results: Array.from({ length: 100 }, (_, i) => ({ id: i, created_at: '2026-01-01', subject: 'Late', description: 'Where is it?', status: 'open' })) },
};
const nango = createServer((request, response) => {
  const { pathname, searchParams } = new URL(request.url ?? '', 'http://x'), q = searchParams.get('q') ?? '', by = request.headers['connection-id'];
  asked.push(`${request.method} ${pathname}${typeof by === 'string' ? ` ${by}` : ''}`);
  if (pathname === '/connect/sessions') { request.setEncoding('utf8').on('data', (part: string) => { sessions.push(part); }); }
  const answer = pathname === '/connections' ? { connections } : pathname === '/connect/sessions' ? { data: { token: 'one-time' } } : pathname.endsWith('/v60.0/query') ? { records: q.includes('FROM CaseComment') ? [{ CommentBody: 'We changed the recipe' }] : CASES.filter((c) => !q.includes('WHERE Id =') || q.includes(c.Id)) } : ANSWERS[pathname];
  response.writeHead(answer ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(answer ?? {}));
});
await new Promise<void>((ready) => { nango.listen(0, '127.0.0.1', ready); });
const at = nango.address(), DATA = mkdtempSync(join(tmpdir(), 'groundwork-'));
assert.ok(at !== null && typeof at === 'object');
Object.assign(process.env, { DATA_DIR: DATA, NANGO_HOST: `http://127.0.0.1:${at.port}`, NANGO_API_KEY: 'test', PRIME_API_KEY: 'of-the-owner', GITHUB_CLIENT_ID: 'id', GITHUB_CLIENT_SECRET: 'secret', BETTER_AUTH_SECRET: 'x'.repeat(32) });

const { as, mine } = await import('../server/who.ts'), systems = await import('../server/connectors.ts'), sets = await import('../server/datasets.ts'), { SYSTEMS, getter } = await import('../server/nango.ts');
const chats = await import('../server/chats.ts'), training = await import('../server/training.ts'), { LEAD } = await import('../server/team.ts'), { models } = await import('../server/models.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
after(async () => { await chats.closeAll(); nango.close(); rmSync(DATA, { recursive: true }); });

void test('without a person there is no data', () => { assert.throws(() => mine('datasets'), /Nobody is signed in/); assert.throws(() => sets.listDatasets(), /Nobody/); assert.throws(() => as('../ann', () => null), /not the id/); });
void test('one person sees nothing of another', async () => {
  as('ann', () => sets.createDataset('secret', 'table', 'Hers'));
  assert.deepEqual(as('bob', () => sets.listDatasets()), []);
  assert.throws(() => as('bob', () => sets.getDataset('secret')), /no dataset/);
  const chat = as('ann', () => chats.createChat('Hello'));
  await as('ann', () => chats.openChat(chat.id));
  await assert.rejects(as('bob', async () => chats.openChat(chat.id)), /no such chat/);
  assert.equal(as('bob', () => training.connected('prime')), false);
});
void test('a connection opens only for its person', async () => {
  const added = async (who: string) => (await as(who, () => systems.listConnectors())).filter((c) => c.added).map((c) => c.id);
  assert.equal((await added('ann')).length, 12);
  assert.deepEqual(await added('bob'), []);
  await assert.rejects(as('bob', () => systems.search('github', { where: { repo: 'kitchen/cards' } })), /has not added github/);
  assert.deepEqual(await as('bob', () => systems.connect('github')), { token: 'one-time', integration: 'github-app', host: process.env['NANGO_HOST'] });
  await as('bob', () => systems.connect('zendesk'));
  assert.match(sessions.at(-1) ?? '', /"zendesk":\{"connection_config":\{"oauth_scopes_override":"read"\}\}/);
  await as('bob', () => systems.remove('github'));
  assert.ok(!asked.some((a) => a.startsWith('DELETE')));
});
void test('real records are read in full, kept when a row rests on them, and never written to', async () => {
  await as('ann', async () => {
    await assert.rejects(systems.search('github', { where: { repo: '../user' } }), /Name one of these/);
    sets.createDataset('fixes', 'table', 'Fixes');
    const { added } = await sets.importRecords('fixes', 'github', { where: { repo: 'kitchen/cards' } }, { prompt: '{message}\n{diff}' }, 10);
    assert.deepEqual(added, [{ id: 'r1', prompt: 'Fix the oven\na.yaml\n-1\n+2', sources: ['github:kitchen/cards@abc123'] }]);
    assert.match(readFileSync(mine('records', 'github.jsonl'), 'utf8'), /abc123/);
    await assert.rejects(sets.addRows('fixes', [{ data: { a: 1 }, sources: ['github:kitchen/cards@def'] }]), /do not exist/);
    const { rows, more } = await systems.search('zendesk', { text: 'late' });
    assert.equal(rows.length, 300); assert.equal(more, true);
  });
  assert.ok(asked.filter((a) => a.includes('/proxy/')).every((a) => /^(GET |POST \/proxy\/(v1\/search|graphql) )/.test(a) && / of-ann-[\w-]+$/.test(a)));
});
const seen = async (id: string, where: Record<string, string> = {}) => { const { rows } = await systems.search(id, { where }); assert.ok(rows[0], id); return { short: rows[0], whole: [...(await systems.find([`${id}:${rows[0].id}`])).values()][0] }; };
void test('every system gives short records, and one of them in full', async () => {
  await as('ann', async () => {
    const mail = await seen('gmail', { label: 'Questions' }); assert.equal(mail.short['text'], 'Where is…'); assert.match(String(mail.whole['text']), /Where is my tofu\?$/);
    const email = await seen('outlook', { label: 'Delivery' }); assert.equal(email.whole['text'], 'Hello there'); assert.match(JSON.stringify(email.whole['conversation']), /Fenn/);
    assert.equal((await seen('slack', { channel: 'kitchen' })).whole['text'], 'U1: Too salty\nU2: Halve it'); await assert.rejects(systems.search('slack', { where: { channel: 'private' } }), /Name one of these as "channel" in where: kitchen/);
    assert.deepEqual((await seen('salesforce', { reason: 'Recipe problem' })).whole['comments'], [{ date: null, text: 'We changed the recipe' }]);
    assert.deepEqual((await seen('sap', { type: 'purchase_order' })).whole, { id: 'order/4500017324', type: 'purchase_order', PurchaseOrder: '4500017324', PurchaseOrderDate: '2026-10-07', Supplier: '10300451', _PurchaseOrderItem: [{ Material: 'RB-210', NetAmount: 3500 }] });
    assert.deepEqual((await seen('sap', { type: 'supplier_invoice' })).whole, { id: 'invoice/51/2026', type: 'supplier_invoice', SupplierInvoice: '51', FiscalYear: '2026', to_SuplrInvcItemPurOrdRef: [{ PurchaseOrder: '4500017324' }] });
    assert.deepEqual((await seen('workday', { type: 'worker' })).whole['primaryJob'], { id: 'j', descriptor: 'Planner', location: 'Rotterdam' });
    const page = await seen('confluence', { space: 'KIT' }); assert.equal(page.short['title'], 'Recipes'); assert.equal(page.whole['text'], 'How we cook'); assert.equal(page.whole['space'], 'KIT');
    assert.deepEqual((await seen('notion')).whole, { id: NOTE, type: 'page', date: '2026-01-02T00:00:00Z', title: 'Curry', url: null, text: '# Curry' });
    assert.deepEqual((await seen('linear', { team: 'KIT', label: 'bug' })).whole['comments'], [{ date: '2026-01-03', from: 'Ilse', text: 'Fixed' }]);
    assert.deepEqual((await seen('servicenow', { type: 'incident' })).whole, { sys_id: NOTE, number: 'INC001', short_description: 'Fridge', state: 'Closed', work_notes: 'Replaced', id: `incident/${NOTE}`, type: 'incident' });
    sets.createDataset('cases', 'table', 'Cases');
    const query = { where: { status: 'Closed' } }, columns = { prompt: '{text}', answer: '{reason}' };
    const first = await sets.importRecords('cases', 'salesforce', query, columns, 40); assert.deepEqual(first.added.map((r) => [r['prompt'], r['answer']]), [['The curry is bitter', 'Recipe problem']]); assert.equal(first.skipped, 1);
    assert.equal((await sets.importRecords('cases', 'salesforce', query, columns, 40)).added.length, 0);
  });
});
void test('nobody is asked for more than reading, except where the system knows no such right', async () => {
  const wanted: Record<string, string | undefined> = { gmail: 'https://www.googleapis.com/auth/gmail.readonly', outlook: 'offline_access,Mail.Read', slack: 'channels:read,channels:history', salesforce: 'api,refresh_token', zendesk: 'read', sap: undefined, workday: undefined, github: undefined, confluence: 'offline_access,read:page:confluence,read:space:confluence,read:content-details:confluence', notion: 'read_content', linear: 'read', servicenow: undefined };
  assert.deepEqual(Object.keys(wanted).toSorted(), Object.keys(SYSTEMS).toSorted());
  await assert.rejects(getter('zendesk', 'x')('/api/v2/tickets.json', compile(obj({})), {}, {}, {}), /only read/);
  for (const [id, scopes] of Object.entries(wanted)) { await as('bob', () => systems.connect(id)); const body = sessions.at(-1) ?? ''; if (scopes === undefined) { assert.doesNotMatch(body, /scopes/, id); } else { assert.ok(body.includes(`"oauth_scopes_override":"${scopes}"`), id); } }
});
void test('what an agent does lands with the person of its chat', async () => {
  faux.setResponses([fauxAssistantMessage([fauxToolCall('list_datasets', {}, { id: 'c1' })], { stopReason: 'toolUse' }), fauxAssistantMessage([fauxText('Done.')])]);
  const chat = as('bob', () => chats.createChat('Look')), seen: Array<string> = [];
  as('bob', () => sets.createDataset('of-bob', 'table', 'His'));
  await as('bob', () => chats.send(chat.id, 'Look'));
  const stop = await as('bob', () => chats.follow(chat.id, null, async (u) => { for (const i of u.items) { if (i.type === 'result') { seen.push(i.text); } } }));
  for (let i = 0; i < 200 && !seen.length; i++) { await new Promise((r) => { setTimeout(r, 25); }); }
  await stop();
  assert.match(seen[0], /of-bob/); assert.doesNotMatch(seen[0], /secret/);
  assert.ok(existsSync(join(DATA, 'users/bob/chats', chat.id, 'session.sqlite')));
});
void test('agents, skills, servers and triggers of one person are unseen by another, and none reach into the network', async () => {
  const team = await import('../server/team.ts'), triggers = await import('../server/triggers.ts'), { checkAddress } = await import('../server/address.ts');
  as('ann', () => { team.editRole('builder', { prompt: 'Hers' }); triggers.addTrigger(team.addRole({ name: 'Cook', description: 'Cooks' }).id, { on: 'project', minutes: 0, tools: [], message: 'Cook', where: 'new', enabled: true }); });
  assert.equal(as('ann', () => team.roleOf('builder').prompt), 'Hers');
  as('bob', () => { assert.notEqual(team.roleOf('builder').prompt, 'Hers'); assert.throws(() => team.roleOf('cook'), /no agent/); chats.createChat('Hello'); });
  assert.ok(as('ann', () => chats.listChats()).every((c) => c.trigger === undefined));
  for (const url of ['http://localhost/mcp', 'https://127.0.0.1/', 'https://10.1.2.3/', 'https://169.254.169.254/', 'https://[::1]/', 'https://[::ffff:10.0.0.1]/', 'https://[fd00::1]/', 'https://localhost/']) { await as('bob', () => assert.rejects(checkAddress(url), /https|private/)); }
});
