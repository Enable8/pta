import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { ROOT, holdData } from './files.ts';
import { messageOf } from './shapes.ts';

if (existsSync(join(ROOT, '.env'))) {
  process.loadEnvFile(join(ROOT, '.env'));
}
// Before the parts below open anything.
let lock: ReturnType<typeof holdData>;
try {
  lock = holdData();
} catch (error) {
  console.error(messageOf(error));
  process.exit(1);
}
const [
    chats,
    sets,
    team,
    tools,
    custom,
    graders,
    mcp,
    triggers,
    training,
    providers,
    scores,
    hubs,
    find,
    search,
    sandboxes,
    logins,
    calls,
    { hubShape, read },
  ] = await Promise.all([
    import('./chats.ts'),
    import('./datasets.ts'),
    import('./team.ts'),
    import('./tools.ts'),
    import('./custom.ts'),
    import('./graders.ts'),
    import('./mcp.ts'),
    import('./triggers.ts'),
    import('./training.ts'),
    import('./providers.ts'),
    import('./scores.ts'),
    import('./hubs.ts'),
    import('./find.ts'),
    import('./search.ts'),
    import('./sandbox.ts'),
    import('./mcp-login.ts'),
    import('./calls.ts'),
    import('./shapes.ts'),
  ]),
  local = await import('./local-models.ts');

const { LOGIN, LOGINS, as, everyone } = await import('./who.ts'),
  { headersOf, signInFor } = await import('./app.ts'),
  trainingServer = (await import('./training-mcp.ts')).handler,
  { endpoint, endpointOf, turn } = await import('./endpoint.ts'),
  { gradeWaiting } = await import('./grading.ts'),
  { stayAwake } = await import('./awake.ts'),
  { tellEnded, tellOnTheWay, training: inTraining } = await import('./listening.ts');
const PORT = Number(process.env.PORT || 4320),
  HOME = `http://127.0.0.1:${PORT}`,
  BACK = `${HOME}/signed-in/mcp`;
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const app = new Hono();
app.onError((error, c) => c.json({ error: error.message }, 400));
// The trained models for other apps. They bring a key, and need no login.
app.route('/v1', endpoint);
// Other web pages open in the same browser must not be able to talk to the agents.
app.use('/api/*', async (c, next) => {
  const origin = c.req.header('origin');
  if (!HOSTS.has(c.req.header('host') ?? '') || (origin && !HOSTS.has(new URL(origin).host))) {
    return c.json({ error: 'Not allowed.' }, 403);
  }
  return next();
});

// Signing in. Without a way to sign in, everything belongs to whoever sits at this computer.
const login = LOGIN ? await (await import('./login.ts')).openLogin(HOME) : null;
if (login) {
  // A login ends at this one address, and its cookie counts only there.
  app.use('*', async (c, next) => {
    const { host, pathname, search } = new URL(c.req.url);
    return host.startsWith('localhost:') && c.req.method === 'GET' ? c.redirect(`${HOME}${pathname}${search}`) : next();
  });
  app.on(['GET', 'POST'], '/api/auth/*', (c) => login.handler(c.req.raw));
  signInFor(app, login, HOME);
}
// Outside of /api: the desktop app signs in at MCP servers through the browser, which has no login here.
app.get('/signed-in/mcp', async (c) =>
  (await logins.endLogin(new URL(c.req.url).searchParams, chats.refresh))
    ? c.text('You are signed in. Go back to PTA.')
    : c.text('Signing in did not work. Start it again from PTA.', 400),
);
app.get('/api/account', async (c) =>
  c.json({
    logins: LOGINS,
    name: login ? ((await login.api.getSession({ headers: headersOf(c.req.raw) }))?.user.name ?? null) : null,
  }),
);
app.use('/api/*', async (c, next) => {
  if (!login) {
    return next();
  }
  const session = await login.api.getSession({ headers: headersOf(c.req.raw) });
  return session ? as(session.user.id, next) : c.json({ error: 'Sign in first.' }, 401);
});

app.get('/api/choices', (c) => c.json(chats.choices()));

// Agents, skills, tools and MCP. A change reaches the open chats at once.
app.use('/api/:part{team|skills|tools|mcp}/*', async (c, next) => {
  await next();
  if (c.req.method !== 'GET' && c.res.ok) {
    await chats.refresh();
  }
});
app.get('/api/team', (c) => c.json(tools.listAgents()));
app.get('/api/models-for-agents', (c) => c.json(team.agentModels().map(chats.choice)));
app.post('/api/team', async (c) =>
  c.json(tools.agentPage(team.addRole(await c.req.json<{ name?: string; description?: string }>()))),
);
app.patch('/api/team/:id', async (c) => c.json(tools.agentPage(team.editRole(c.req.param('id'), await c.req.json()))));
app.delete('/api/team/:id', (c) => {
  team.resetRole(c.req.param('id'));
  triggers.forget(c.req.param('id'));
  return c.json({});
});
app.get('/api/team/:id/triggers', (c) => c.json(triggers.listTriggers(c.req.param('id'))));
app.post('/api/team/:id/triggers', async (c) => {
  triggers.addTrigger(c.req.param('id'), await c.req.json());
  return c.json({});
});
app.patch('/api/triggers/:id', async (c) => {
  triggers.editTrigger(c.req.param('id'), await c.req.json());
  return c.json({});
});
app.delete('/api/triggers/:id', (c) => {
  triggers.removeTrigger(c.req.param('id'));
  return c.json({});
});
app.get('/api/skills', (c) => c.json(team.listSkills()));
app.post('/api/skills', async (c) =>
  c.json(team.addSkill(await c.req.json<{ name?: string; description?: string }>())),
);
app.patch('/api/skills/:id', async (c) => c.json(team.editSkill(c.req.param('id'), await c.req.json())));
app.delete('/api/skills/:id', (c) => {
  team.deleteSkill(c.req.param('id'));
  return c.json({});
});
app.post('/api/skills/:id/reset', (c) => {
  team.resetSkill(c.req.param('id'));
  return c.json({});
});
for (const [part, history] of [
  ['team', team.roleHistory],
  ['skills', team.skillHistory],
] as const) {
  app.get(`/api/${part}/:id/versions`, (c) => c.json(history.versions(c.req.param('id'))));
  app.get(`/api/${part}/:id/versions/:version`, (c) =>
    c.json(history.patch(c.req.param('id'), c.req.param('version'))),
  );
  app.post(`/api/${part}/:id/versions/:version`, (c) => {
    history.restore(c.req.param('id'), c.req.param('version'));
    return c.json({});
  });
}
app.get('/api/tools', (c) => c.json(tools.listTools()));
app.post('/api/tools/:name', async (c) => {
  await custom.saveTool(c.req.param('name'), await c.req.json(), tools.isBuiltIn);
  return c.json({});
});
app.delete('/api/tools/:name', (c) => {
  custom.removeTool(c.req.param('name'));
  return c.json({});
});
app.get('/api/graders', (c) => c.json({ graders: graders.listGraders(), models: graders.askable() }));
app.post('/api/graders/:name', async (c) => c.json(graders.saveGrader(c.req.param('name'), await c.req.json())));
app.delete('/api/graders/:name', (c) => {
  graders.removeGrader(c.req.param('name'));
  return c.json({});
});
app.get('/api/mcp', (c) => c.json(mcp.listMcp()));
app.post('/api/mcp', async (c) => c.json(await mcp.addMcp(await c.req.json(), BACK)));
app.post('/api/mcp/:id/login', async (c) => c.json(await mcp.signInAgain(c.req.param('id'), BACK)));
app.get('/api/mcp/logins/:state', async (c) => c.json(await logins.loginState(c.req.param('state'), chats.refresh)));
app.patch('/api/mcp/:id', async (c) => c.json(await mcp.editMcp(c.req.param('id'), await c.req.json())));
app.post('/api/mcp/:id/refresh', async (c) => c.json(await mcp.refreshMcp(c.req.param('id'))));
app.delete('/api/mcp/:id', async (c) => {
  await mcp.removeMcp(c.req.param('id'));
  return c.json({});
});

app.get('/api/connectors', (c) => c.json(mcp.connectors));
app.get('/api/log/:part/:id', (c) =>
  c.json(calls.logOf(`${c.req.param('part')}/${c.req.param('id')}`, Number(c.req.query('offset') ?? 0))),
);
app.get('/api/models', (c) => c.json(training.trainedModels()));
app.delete('/api/models/:id', (c) => {
  training.deleteModel(c.req.param('id'));
  return c.json({});
});

app.get('/api/local-models', async (c) => c.json(await local.listOpen()));
app.post('/api/local-models/:name/decide', async (c) =>
  c.json({ odds: await local.decide(c.req.param('name'), await c.req.json()) }),
);
app.post('/api/local-models/:name/:what', async (c) => {
  await local.act(c.req.param('name'), c.req.param('what'));
  return c.json({});
});
app.delete('/api/local-models/:name', (c) => {
  local.remove(c.req.param('name'));
  return c.json({});
});

// Training for any MCP client: a tool for each technique, and events that tell how far a training is.
app.all('/api/training', (c) => trainingServer.fetch(c.req.raw));
app.get('/api/runs/:id', (c) => c.json(training.detailsOf(c.req.param('id'))));
app.post('/api/runs/:id/stop', (c) => {
  training.stop(c.req.param('id'));
  return c.json({});
});
app.post('/api/runs/:id/ready', (c) => {
  training.ready(c.req.param('id'));
  return c.json({});
});
app.post('/api/runs/:id/ask', async (c) =>
  c.json(await training.ask(c.req.param('id'), String((await c.req.json<{ text: string }>()).text ?? ''))),
);
app.get('/api/runs/:id/endpoint', async (c) => c.json(await endpointOf(c.req.param('id'), HOME)));
app.post('/api/runs/:id/endpoint', async (c) => {
  turn(c.req.param('id'), (await c.req.json<{ on: boolean }>()).on === true);
  return c.json({});
});
app.get('/api/providers', (c) => c.json({ local: providers.local(), hosted: providers.listProviders() }));
app.post('/api/providers/:id', async (c) => {
  await providers.connect(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? ''));
  return c.json({});
});
app.delete('/api/providers/:id', (c) => {
  providers.disconnect(c.req.param('id'));
  return c.json({});
});
app.post('/api/providers/:id/sign-in', async (c) => c.json(await providers.signIn(c.req.param('id'))));

app.get('/api/sandboxes', (c) => c.json(sandboxes.listSandboxes()));
app.post('/api/sandboxes/:id', async (c) => {
  await sandboxes.connectSandbox(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? ''));
  return c.json({});
});
app.post('/api/sandboxes/:id/use', (c) => {
  sandboxes.pickSandbox(c.req.param('id'));
  return c.json({});
});
app.delete('/api/sandboxes/:id', (c) => {
  sandboxes.disconnectSandbox(c.req.param('id'));
  return c.json({});
});
app.get('/api/search', (c) => c.json(search.listEngines()));
app.post('/api/search/:id', async (c) => {
  await search.connectEngine(c.req.param('id'), String((await c.req.json<{ key: string }>()).key ?? ''));
  return c.json({});
});
app.delete('/api/search/:id', (c) => {
  search.disconnectEngine(c.req.param('id'));
  return c.json({});
});

app.get('/api/hubs/huggingface/parts', async (c) => c.json(await hubs.partsOf(c.req.query('id') ?? '')));
app.get('/api/hubs/:hub', async (c) =>
  c.json(await find.search.find(read(hubShape, c.req.param('hub'), 'The hub'), c.req.query('q') ?? '')),
);
app.post('/api/hubs/:hub', async (c) => {
  const { id, part } = await c.req.json<{ id: string; part?: string }>();
  return c.json(await sets.importDataset(read(hubShape, c.req.param('hub'), 'The hub'), String(id), part));
});
app.get('/api/datasets', (c) => c.json(sets.listDatasets().map((d) => ({ ...d, origins: sets.originsOf(d) }))));
// Before the line below: a public dataset need not be read to be deleted.
app.delete('/api/datasets/:name', (c) => {
  sets.deleteDataset(c.req.param('name'));
  return c.json({});
});
for (const path of ['/api/datasets/:name', '/api/datasets/:name/tasks/*']) {
  app.use(path, async (c, next) => {
    await sets.ready(c.req.param('name') ?? '');
    return next();
  });
}
app.get('/api/datasets/:name', (c) => {
  const dataset = sets.getDataset(c.req.param('name'));
  if (dataset.kind === 'harbor') {
    return c.json({ ...dataset, tasks: sets.listTasks(dataset.name) });
  }
  const rows = sets.readRows(dataset.name),
    offset = Number(c.req.query('offset') ?? 0);
  return c.json({
    ...dataset,
    graded: scores.gradedBy(dataset.name),
    columns: sets.columnsOf(rows),
    total: rows.length,
    spread: sets.spreadOf(rows),
    rows: rows.slice(offset, offset + 100),
  });
});
app.get('/api/datasets/:name/versions', (c) => c.json(sets.datasetVersions(c.req.param('name'))));
app.get('/api/datasets/:name/versions/:id', (c) => c.json(sets.datasetChanges(c.req.param('name'), c.req.param('id'))));
app.get('/api/datasets/:name/scores', (c) => c.json(scores.scoreboard(c.req.param('name'))));
app.get('/api/datasets/:name/tasks/:task/file', (c) =>
  c.json({ text: sets.readTaskFile(c.req.param('name'), c.req.param('task'), c.req.query('path') ?? '') }),
);
app.get('/api/datasets/:name/tasks/:task', (c) => c.json(sets.readTask(c.req.param('name'), c.req.param('task'))));

app.get('/api/chats', async (c) => {
  const busy = inTraining();
  return c.json((await chats.chatStates()).map((it) => (busy.has(it.id) ? { ...it, training: true } : it)));
});
app.post('/api/chats', async (c) => {
  const { text, model, effort } = await c.req.json<{ text: string; model?: string; effort?: string }>();
  if (!text?.trim()) {
    throw new Error('Write something first.');
  }
  const chat = chats.createChat(text, model, undefined, effort);
  await chats.send(chat.id, text);
  return c.json(chat);
});
app.post('/api/chats/:id/messages', async (c) => {
  await chats.send(c.req.param('id'), (await c.req.json<{ text: string }>()).text);
  return c.json({});
});
app.post('/api/chats/:id/stop', async (c) => {
  await chats.stop(c.req.param('id'));
  return c.json({});
});
app.post('/api/chats/:id/approve', async (c) => {
  const { task, yes } = await c.req.json<{ task: number; yes: boolean }>();
  return c.json({ status: await chats.approve(c.req.param('id'), task, yes === true) });
});
app.delete('/api/chats/:id', async (c) => {
  await chats.removeChat(c.req.param('id'));
  return c.json({});
});
app.get('/api/chats/:id/stream', (c) => {
  const conversation = c.req.query('conversation');
  return streamSSE(c, async (stream) => {
    const send = async (update: unknown) => {
        await stream.writeSSE({ data: JSON.stringify(update) });
      },
      id = c.req.param('id');
    const stop = await (conversation ? chats.follow(id, Number(conversation), send) : chats.followAll(id, send));
    if (stream.aborted) {
      return stop();
    }
    stream.onAbort(() => void stop());
    while (!stream.aborted) {
      await stream.sleep(20_000);
      await stream.writeSSE({ event: 'ping', data: '' });
    }
  });
});

for (const folder of ['connectors', 'providers']) {
  app.use('/logos/*', serveStatic({ root: join(ROOT, folder) }));
}
app.use('/*', serveStatic({ root: join(ROOT, 'web/dist') }));
app.get('/*', serveStatic({ path: join(ROOT, 'web/dist/index.html') }));

// Work that a restart interrupted goes on by itself.
everyone(() => {
  for (const chat of chats.listChats()) {
    chats.openChat(chat.id).catch((error: unknown) => console.error(`Chat "${chat.title}" cannot be opened:`, error));
  }
});
setInterval(
  () => everyone(() => void training.refresh().catch((error: unknown) => console.error('Training:', messageOf(error)))),
  60_000,
);
setInterval(
  () => everyone(() => void tellEnded().catch((error: unknown) => console.error('Training:', messageOf(error)))),
  10_000,
);
setInterval(
  () => everyone(() => void gradeWaiting().catch((error: unknown) => console.error('Grading:', messageOf(error)))),
  5000,
);
setInterval(
  () => everyone(() => void tellOnTheWay().catch((error: unknown) => console.error('Training:', messageOf(error)))),
  10_000,
);
setInterval(
  () => everyone(() => void triggers.tick().catch((error: unknown) => console.error('Triggers:', messageOf(error)))),
  60_000,
);
setInterval(() => void stayAwake().catch((error: unknown) => console.error('Awake:', messageOf(error))), 60_000);

const server = serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, () => console.log(HOME));
const end = () => {
  server.close();
  void Promise.allSettled([chats.closeAll(), mcp.closeMcp()]).finally(() => {
    lock.close();
    process.exit(0);
  });
};
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, end);
}
// The desktop app holds our input open. It closes with the app, also after a crash, and on Windows, which has no signals.
if (process.env.PTA_APP) {
  process.stdin.resume().once('end', end);
}
