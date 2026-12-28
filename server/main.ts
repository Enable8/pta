import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ROOT } from './files.ts';
import { messageOf } from './shapes.ts';

if (existsSync(join(ROOT, '.env'))) { process.loadEnvFile(join(ROOT, '.env')); }
const [chats, sets, systems, { skills }, { listAgents }, training, providers, scores, hubs, search, sandboxes, { hubShape, read }] = await Promise.all([import('./chats.ts'), import('./datasets.ts'), import('./connectors.ts'), import('./team.ts'), import('./tools.ts'), import('./training.ts'), import('./providers.ts'), import('./scores.ts'), import('./hubs.ts'), import('./search.ts'), import('./sandbox.ts'), import('./shapes.ts')]);

const { LOGIN, LOGINS, as, everyone } = await import('./who.ts'), { headersOf, signInFor } = await import('./app.ts');
const PORT = Number(process.env.PORT || 4320), HOME = `http://127.0.0.1:${PORT}`;
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const app = new Hono();
app.onError((error, c) => c.json({ error: error.message }, 400));
// Other web pages open in the same browser must not be able to talk to the agents.
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('origin');
  if (!HOSTS.has(c.req.header('host') ?? '') || (origin && !HOSTS.has(new URL(origin).host))) { return c.json({ error: 'Not allowed.' }, 403); }
  return next();
});

// Signing in. Without a way to sign in, everything belongs to whoever sits at this computer.
const login = LOGIN ? await (await import('./login.ts')).openLogin(HOME) : null;
if (login) {
  // A login ends at this one address, and its cookie counts only there.
  app.use('*', async (c, next) => { const { host, pathname, search } = new URL(c.req.url); return host.startsWith('localhost:') && c.req.method === 'GET' ? c.redirect(`${HOME}${pathname}${search}`) : next(); });
  app.on(['GET', 'POST'], '/api/auth/*', (c) => login.handler(c.req.raw));
  signInFor(app, login, HOME);
}
app.get('/api/account', async (c) => c.json({ logins: LOGINS, name: login ? (await login.api.getSession({ headers: headersOf(c.req.raw) }))?.user.name ?? null : null }));
app.use('/api/*', async (c, next) => {
  if (!login) { return next(); }
  const session = await login.api.getSession({ headers: headersOf(c.req.raw) });
  return session ? as(session.user.id, next) : c.json({ error: 'Sign in first.' }, 401);
});

app.get('/api/team', (c) => c.json(listAgents()));
app.get('/api/choices', (c) => c.json(chats.choices()));
app.get('/api/skills', (c) => c.json(skills));
app.get('/api/connectors', async (c) => c.json(await systems.listConnectors()));
app.post('/api/connectors/:id', async (c) => c.json(await systems.connect(c.req.param('id'))));
app.delete('/api/connectors/:id', async (c) => { await systems.remove(c.req.param('id')); return c.json({}); });
app.get('/api/models', (c) => c.json(training.trainedModels()));

app.get('/api/runs/:id', (c) => c.json(training.detailsOf(c.req.param('id'))));
app.post('/api/runs/:id/stop', (c) => { training.stop(c.req.param('id')); return c.json({}); });
app.post('/api/runs/:id/ask', async (c) => c.json(await training.ask(c.req.param('id'), String((await c.req.json<{ text: string }>()).text ?? ''))));
app.get('/api/providers', (c) => c.json({ local: providers.local(), hosted: providers.listProviders() }));
app.post('/api/providers/:id', async (c) => { await providers.connect(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? '')); return c.json({}); });
app.delete('/api/providers/:id', (c) => { providers.disconnect(c.req.param('id')); return c.json({}); });

app.get('/api/sandboxes', (c) => c.json(sandboxes.listSandboxes()));
app.post('/api/sandboxes/:id', async (c) => { await sandboxes.connectSandbox(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? '')); return c.json({}); });
app.delete('/api/sandboxes/:id', (c) => { sandboxes.disconnectSandbox(c.req.param('id')); return c.json({}); });
app.get('/api/search', (c) => c.json(search.listEngines()));
app.post('/api/search/:id', async (c) => { await search.connectEngine(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? '')); return c.json({}); });
app.delete('/api/search/:id', (c) => { search.disconnectEngine(c.req.param('id')); return c.json({}); });

app.get('/api/hubs/huggingface/parts', async (c) => c.json(await hubs.partsOf(c.req.query('id') ?? '')));
app.get('/api/hubs/:hub', async (c) => c.json(await hubs.findDatasets(read(hubShape, c.req.param('hub'), 'The hub'), c.req.query('q') ?? '')));
app.post('/api/hubs/:hub', async (c) => { const { id, part } = await c.req.json<{ id: string; part?: string }>(); return c.json(await sets.importDataset(read(hubShape, c.req.param('hub'), 'The hub'), String(id), part)); });
app.get('/api/datasets', (c) => c.json(sets.listDatasets()));
for (const path of ['/api/datasets/:name', '/api/datasets/:name/tasks/*']) { app.use(path, async (c, next) => { await sets.ready(c.req.param('name') ?? ''); return next(); }); }
app.get('/api/datasets/:name', (c) => {
  const dataset = sets.getDataset(c.req.param('name'));
  if (dataset.kind === 'harbor') { return c.json({ ...dataset, scorable: true, tasks: sets.listTasks(dataset.name) }); }
  const rows = sets.readRows(dataset.name), offset = Number(c.req.query('offset') ?? 0);
  return c.json({ ...dataset, scorable: sets.answerColumns(rows).length > 0, columns: sets.columnsOf(rows), total: rows.length, spread: sets.spreadOf(rows), rows: rows.slice(offset, offset + 100) });
});
app.get('/api/datasets/:name/versions', (c) => c.json(sets.datasetVersions(c.req.param('name'))));
app.get('/api/datasets/:name/versions/:id', (c) => c.json(sets.datasetChanges(c.req.param('name'), c.req.param('id'))));
app.get('/api/datasets/:name/scores', (c) => c.json(scores.scoreboard(c.req.param('name'))));
app.get('/api/datasets/:name/tasks/:task/file', (c) => c.json({ text: sets.readTaskFile(c.req.param('name'), c.req.param('task'), c.req.query('path') ?? '') }));
app.get('/api/datasets/:name/tasks/:task', (c) => c.json(sets.readTask(c.req.param('name'), c.req.param('task'))));

app.get('/api/chats', async (c) => c.json(await chats.chatStates()));
app.post('/api/chats', async (c) => {
  const { text, model } = await c.req.json<{ text: string; model?: string }>();
  if (!text?.trim()) { throw new Error('Write something first.'); }
  const chat = chats.createChat(text, model);
  await chats.send(chat.id, text);
  return c.json(chat);
});
app.post('/api/chats/:id/messages', async (c) => { await chats.send(c.req.param('id'), (await c.req.json<{ text: string }>()).text); return c.json({}); });
app.post('/api/chats/:id/stop', async (c) => { await chats.stop(c.req.param('id')); return c.json({}); });
app.post('/api/chats/:id/approve', async (c) => { const { task, yes } = await c.req.json<{ task: number; yes: boolean }>(); return c.json({ status: await chats.approve(c.req.param('id'), task, yes === true) }); });
app.delete('/api/chats/:id', async (c) => { await chats.removeChat(c.req.param('id')); return c.json({}); });
app.get('/api/chats/:id/stream', (c) => {
  const conversation = c.req.query('conversation');
  return streamSSE(c, async (stream) => {
    const send = async (update: unknown) => { await stream.writeSSE({ data: JSON.stringify(update) }); }, id = c.req.param('id');
    const stop = await (conversation ? chats.follow(id, Number(conversation), send) : chats.followAll(id, send));
    if (stream.aborted) { return stop(); }
    stream.onAbort(() => void stop());
    while (!stream.aborted) { await stream.sleep(20_000); await stream.writeSSE({ event: 'ping', data: '' }); }
  });
});

for (const folder of ['connectors', 'providers']) { app.use('/logos/*', serveStatic({ root: join(ROOT, folder) })); }
app.use('/*', serveStatic({ root: join(ROOT, 'web/dist') }));
app.get('/*', serveStatic({ path: join(ROOT, 'web/dist/index.html') }));

// Work that a restart interrupted goes on by itself.
everyone(() => { for (const chat of chats.listChats()) { chats.openChat(chat.id).catch((error: unknown) => console.error(`Chat "${chat.title}" cannot be opened:`, error)); } });
setInterval(() => everyone(() => void training.refresh().catch((error: unknown) => console.error('Training:', messageOf(error)))), 60_000);

const server = serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, () => console.log(HOME));
const end = () => { server.close(); void chats.closeAll().finally(() => process.exit(0)); };
for (const signal of ['SIGINT', 'SIGTERM'] as const) { process.once(signal, end); }
// The desktop app holds our input open. It closes with the app, also after a crash, and on Windows, which has no signals.
if (process.env.GROUNDWORK_APP) { process.stdin.resume().once('end', end); }
