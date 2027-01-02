import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fauxAssistantMessage, fauxProvider, fauxText, fauxToolCall } from '@earendil-works/pi-ai/providers/faux';
import type { Update } from '../server/shapes.ts';

/** Stand-ins: uv trains until the file "end" is there, and caffeinate writes down how it was called. */
const DATA = mkdtempSync(join(tmpdir(), 'pta-')),
  HELD = join(DATA, 'held');
const program = (name: string, text: string) => {
  writeFileSync(join(DATA, name), `#!/bin/bash\n${text}\n`);
  chmodSync(join(DATA, name), 0o755);
};
program(
  'uv',
  `while [ ! -e "${DATA}/end" ]; do sleep 0.05; done
echo '[{"prompt":"two","right":"2","before":"b","after":"2"}]' > "\${@: -1}/tests.json"`,
);
program('caffeinate', `echo "$@" > "${HELD}"`);
Object.assign(process.env, { DATA_DIR: DATA, PATH: `${DATA}:${process.env.PATH}` });
const { LEAD, team } = await import('../server/team.ts'),
  chats = await import('../server/chats.ts'),
  sets = await import('../server/datasets.ts'),
  training = await import('../server/training.ts'),
  { models } = await import('../server/models.ts'),
  { needed, stayAwake } = await import('../server/awake.ts');
const faux = fauxProvider();
models.setProvider(faux.provider);
LEAD.model = 'faux/faux-1';
team.find((r) => r.id === 'trainer')!.model = 'faux/faux-1';
after(async () => {
  writeFileSync(join(DATA, 'end'), '');
  await chats.closeAll();
  rmSync(DATA, { recursive: true, force: true });
});
const wait = (ms: number) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });
async function until<T>(look: () => T | undefined | false): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const found = look();
    if (found) {
      return found;
    }
    await wait(25);
  }
  throw new Error('It never happened.');
}

void test(
  'the Mac stays awake while an agent or a training is at work, and not for a question',
  { skip: process.platform !== 'darwin' },
  async () => {
    sets.createDataset('rows', 'table', 'Rows');
    await sets.addRows('rows', [
      { data: { q: 'one', a: '1', split: 'train' }, sources: [] },
      { data: { q: 'two', a: '2', split: 'test' }, sources: [] },
    ]);
    assert.equal(await needed(), false, 'nothing is going on');

    const answer = Promise.withResolvers<void>();
    faux.setResponses([
      async () => {
        await answer.promise;
        return fauxAssistantMessage(
          [
            fauxToolCall(
              'mcp__training__sft',
              {
                name: 'mine',
                where: 'mac',
                dataset: 'rows',
                base_model: 'mlx-community/Qwen3-4B-Instruct-2507-4bit',
                prompt_column: 'q',
                answer_column: 'a',
                max_steps: 5,
                learning_rate: 5e-5,
                batch_size: 4,
                seq_len: 512,
              },
              { id: 'train' },
            ),
          ],
          { stopReason: 'toolUse' },
        );
      },
      fauxAssistantMessage([fauxText('It runs.')]),
    ]);
    LEAD.tools = [...LEAD.tools, ...team.find((r) => r.id === 'trainer')!.tools];
    const chat = chats.createChat('Train it'),
      news: Array<Update> = [];
    await chats.send(chat.id, 'Train it');
    const stop = await chats.follow(chat.id, null, async (u) => {
      news.push(u);
    });
    await until(() => news.at(-1)?.live.busy);
    assert.equal(await needed(), true, 'the model is answering');
    await stayAwake();
    assert.equal(await until(() => existsSync(HELD) && readFileSync(HELD, 'utf8').trim()), '-i -t 120');
    answer.resolve();
    const question = await until(() => news.at(-1)?.live.calls.find((c) => c.status === 'sleeping'));
    assert.equal(await needed(), false, 'it only waits for the person');

    await chats.approve(chat.id, question.task!, true);
    await until(() => news.at(-1)?.live.busy === false);
    assert.equal(training.getRun('mine').status, 'running');
    assert.equal(await needed(), true, 'the agents rest and the training runs');
    writeFileSync(join(DATA, 'end'), '');
    await until(() => training.getRun('mine').status === 'trained');
    assert.equal(await needed(), false, 'the training is over');
    await stop();
  },
);

void test(
  'the Mac stays awake for a teammate while the lead rests',
  { skip: process.platform !== 'darwin' },
  async () => {
    const report = Promise.withResolvers<void>();
    let handed = false;
    faux.setResponses(
      Array.from(
        { length: 4 },
        () =>
          async ({ messages }: { messages: ReadonlyArray<{ role: string; content: unknown }> }) => {
            if (!JSON.stringify(messages.find((m) => m.role === 'user')?.content).includes('Hand it out')) {
              await report.promise;
              return fauxAssistantMessage([fauxText('Counted.')]);
            }
            if (handed) {
              return fauxAssistantMessage([fauxText('Ask me anything.')]);
            }
            handed = true;
            return fauxAssistantMessage(
              [fauxToolCall('delegate', { agent: 'trainer', title: 'Count', task: 'Count the rows' }, { id: 'count' })],
              { stopReason: 'toolUse' },
            );
          },
      ),
    );
    const chat = chats.createChat('Hand it out'),
      news: Array<Update> = [];
    await chats.send(chat.id, 'Hand it out');
    const stop = await chats.follow(chat.id, null, async (u) => {
      news.push(u);
    });
    await until(() => news.at(-1)?.live.busy === false && JSON.stringify(news).includes('Ask me anything'));
    assert.equal(await needed(), true, 'the teammate is at work');
    report.resolve();
    await until(() => news.at(-1)?.live.busy === false && news.at(-1)?.live.jobs['count'] === 'done');
    await until(() => JSON.stringify(news).includes('Counted.'));
    // The lead answers the report once more before everybody rests.
    await until(() => news.at(-1)?.live.busy === false);
    while (await needed()) {
      await wait(25);
    }
    await stop();
  },
);
