import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';

const DATA = mkdtempSync(join(tmpdir(), 'pta-'));
Object.assign(process.env, {
  DATA_DIR: DATA,
  PRIME_API_KEY: 'of-the-owner',
  LOGIN: 'true',
  GITHUB_CLIENT_ID: 'id',
  GITHUB_CLIENT_SECRET: 'secret',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
});

const { as, mine } = await import('../server/who.ts'),
  { write, writeJson } = await import('../server/files.ts'),
  records = await import('../server/records.ts'),
  { servers } = await import('../server/mcp.ts'),
  sets = await import('../server/datasets.ts');
const chats = await import('../server/chats.ts'),
  training = await import('../server/training.ts'),
  { LEAD } = await import('../server/team.ts'),
  { models } = await import('../server/models.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
after(async () => {
  await chats.closeAll();
  rmSync(DATA, { recursive: true });
});

void test('without a person there is no data', () => {
  assert.throws(() => mine('datasets'), /Nobody is signed in/);
  assert.throws(() => sets.listDatasets(), /Nobody/);
  assert.throws(() => as('../ann', () => null), /not the id/);
});
void test('one person sees nothing of another', async () => {
  as('ann', () => sets.createDataset('secret', 'table', 'Hers'));
  assert.deepEqual(
    as('bob', () => sets.listDatasets()),
    [],
  );
  assert.throws(() => as('bob', () => sets.getDataset('secret')), /no dataset/);
  const chat = as('ann', () => chats.createChat('Hello'));
  await as('ann', () => chats.openChat(chat.id));
  await assert.rejects(
    as('bob', async () => chats.openChat(chat.id)),
    /no such chat/,
  );
  assert.equal(
    as('bob', () => training.connected('prime')),
    false,
  );
});
void test('systems and their records belong to one person', async () => {
  as('ann', () => {
    writeJson(mine('mcp.json'), [
      {
        id: 'linear',
        name: 'Linear',
        url: 'https://mcp.example.com/',
        header: 'Authorization',
        ask: false,
        tools: [],
        checked: null,
        error: null,
      },
    ]);
    write(mine('chats', 'one', 'kept.jsonl'), '{"system":"linear","file":"linear/a.jsonl","ids":["ENG-1"]}\n');
    assert.deepEqual(
      servers().map((s) => s.id),
      ['linear'],
    );
  });
  await as('ann', async () => {
    await assert.rejects(records.recordsOf('one', null, ['linear:ENG-1']), /no open sandbox/);
  });
  await as('bob', async () => {
    assert.deepEqual(servers(), []);
    await assert.rejects(records.recordsOf('one', null, ['linear:ENG-1']), /not kept/);
  });
});
void test('what an agent does lands with the person of its chat', async () => {
  faux.setResponses([
    fauxAssistantMessage([fauxToolCall('list_local_datasets', {}, { id: 'c1' })], { stopReason: 'toolUse' }),
    fauxAssistantMessage([fauxText('Done.')]),
  ]);
  const chat = as('bob', () => chats.createChat('Look')),
    seen: Array<string> = [];
  as('bob', () => sets.createDataset('of-bob', 'table', 'His'));
  await as('bob', () => chats.send(chat.id, 'Look'));
  const stop = await as('bob', () =>
    chats.follow(chat.id, null, async (u) => {
      for (const i of u.items) {
        if (i.type === 'result') {
          seen.push(i.text);
        }
      }
    }),
  );
  for (let i = 0; i < 200 && !seen.length; i++) {
    await new Promise((r) => {
      setTimeout(r, 25);
    });
  }
  await stop();
  assert.match(seen[0], /of-bob/);
  assert.doesNotMatch(seen[0], /secret/);
  assert.ok(existsSync(join(DATA, 'users/bob/chats', chat.id, 'session.sqlite')));
});
void test('agents, skills, servers and triggers of one person are unseen by another, and none reach into the network', async () => {
  const team = await import('../server/team.ts'),
    triggers = await import('../server/triggers.ts'),
    { checkAddress } = await import('../server/address.ts');
  as('ann', () => {
    team.editRole('builder', { prompt: 'Hers' });
    triggers.addTrigger(team.addRole({ name: 'Cook', description: 'Cooks' }).id, {
      on: 'project',
      minutes: 0,
      tools: [],
      message: 'Cook',
      where: 'new',
      enabled: true,
    });
  });
  assert.equal(
    as('ann', () => team.roleOf('builder').prompt),
    'Hers',
  );
  as('bob', () => {
    assert.notEqual(team.roleOf('builder').prompt, 'Hers');
    assert.throws(() => team.roleOf('cook'), /no agent/);
    chats.createChat('Hello');
  });
  assert.ok(as('ann', () => chats.listChats()).every((c) => c.trigger === undefined));
  for (const url of [
    'http://localhost/mcp',
    'https://127.0.0.1/',
    'https://10.1.2.3/',
    'https://169.254.169.254/',
    'https://[::1]/',
    'https://[::ffff:10.0.0.1]/',
    'https://[fd00::1]/',
    'https://localhost/',
  ]) {
    await as('bob', () => assert.rejects(checkAddress(url), /https|private/));
  }
});
void test('the key for other apps opens the models of its own person only', async () => {
  const { endpoint, endpointOf } = await import('../server/endpoint.ts'),
    at = new Date().toISOString();
  const keyOf = async (who: string) => {
    as(who, () =>
      writeJson(mine('runs', `of-${who}`, 'run.json'), {
        id: `of-${who}`,
        where: 'mac',
        dataset: 'd',
        base_model: 'a/b',
        examples: 1,
        settings: { max_steps: 1, learning_rate: 1, batch_size: 1, seq_len: 1 },
        created: at,
        status: 'trained',
        provider_run: '1',
        finished: at,
        error: null,
      }),
    );
    const it = await as(who, () => endpointOf(`of-${who}`, ''));
    assert.ok(it.on);
    return { authorization: `Bearer ${it.key}` };
  };
  const ann = await keyOf('ann'),
    bob = await keyOf('bob'),
    seen = async (headers: Record<string, string>) => {
      const { data }: { data?: Array<{ id: string }> } = await (await endpoint.request('/models', { headers })).json();
      return data?.map((m) => m.id);
    };
  assert.deepEqual([await seen(ann), await seen(bob), await seen({})], [['mac/of-ann'], ['mac/of-bob'], undefined]);
  assert.equal(
    (
      await endpoint.request('/chat/completions', {
        method: 'POST',
        headers: bob,
        body: JSON.stringify({ model: 'mac/of-ann', messages: [{ role: 'user', content: 'Hi' }] }),
      })
    ).status,
    404,
  );
});
