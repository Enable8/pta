import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ROOT } from './files.ts';

if (existsSync(join(ROOT, '.env'))) { process.loadEnvFile(join(ROOT, '.env')); }
const [chats, sets, systems, { LEAD, skills, team }, training, providers, scores] = await Promise.all([import('./chats.ts'), import('./datasets.ts'), import('./connectors.ts'), import('./team.ts'), import('./training.ts'), import('./providers.ts'), import('./scores.ts')]);

const PORT = Number(process.env.PORT || 4320);
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const app = new Hono();
app.onError((error, c) => c.json({ error: error.message }, 400));
// Other web pages open in the same browser must not be able to talk to the agents.
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('origin');
  if (!HOSTS.has(c.req.header('host') ?? '') || (origin && !HOSTS.has(new URL(origin).host))) { return c.json({ error: 'Not allowed.' }, 403); }
  return next();
});

app.get('/api/team', (c) => c.json([LEAD, ...team].map(({ id, name, description, model }) => ({ id, name, description, model: model.split('/').at(-1) }))));
app.get('/api/choices', (c) => c.json(chats.choices()));
app.get('/api/skills', (c) => c.json(skills));
app.get('/api/connectors', (c) => c.json(systems.listConnectors()));
app.post('/api/connectors/:id', async (c) => { systems.setAdded(c.req.param('id'), (await c.req.json<{ added: boolean }>()).added === true); return c.json({}); });
app.get('/api/models', (c) => c.json(training.trainedModels()));

app.get('/api/runs/:id', (c) => c.json(training.detailsOf(c.req.param('id'))));
app.post('/api/runs/:id/stop', (c) => { training.stop(c.req.param('id')); return c.json({}); });
app.post('/api/runs/:id/ask', async (c) => c.json(await training.ask(c.req.param('id'), String((await c.req.json<{ text: string }>()).text ?? ''))));
app.get('/api/providers', (c) => c.json({ local: providers.local(), hosted: providers.listProviders() }));
app.post('/api/providers/:id', async (c) => { await providers.connect(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? '')); return c.json({}); });
app.delete('/api/providers/:id', (c) => { providers.disconnect(c.req.param('id')); return c.json({}); });

app.get('/api/datasets', (c) => c.json(sets.listDatasets()));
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
for (const chat of chats.listChats()) { chats.openChat(chat.id).catch((error: unknown) => console.error(`Chat "${chat.title}" cannot be opened:`, error)); }
setInterval(() => void training.refresh().catch((error: unknown) => console.error('Prime Intellect:', error)), 60_000);

const server = serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, () => console.log(`http://127.0.0.1:${PORT}`));
for (const signal of ['SIGINT', 'SIGTERM'] as const) { process.once(signal, () => { server.close(); void chats.closeAll().finally(() => process.exit(0)); }); }
