import { stringIn } from '../../server/shapes.ts';
import type { Item, RunDetails } from '../../server/shapes.ts';
import type { Job } from './work.tsx';

export const STEPS = [
  ['goal', 'Goal'],
  ['benchmark', 'Benchmark'],
  ['dataset', 'Dataset'],
  ['training', 'Training'],
  ['try', 'Try it'],
] as const;
const KINDS: Record<string, string> = { decision: 'A decision model.', llm: 'An LLM.' };
export type StepId = (typeof STEPS)[number][0];
export type Finished = Partial<Record<StepId, { result: string; name: string | null }>> & {
  /** The training that was asked for last. Whether it is done is for the run to say. */ run?: string;
};

/** Read from the conversation, so nothing else has to remember it. The lead says from which step on the work has to be done again. */
export function finishedOf(items: Array<Item>, handedTo: (call: string) => Array<Item> = () => []): Finished {
  const passed = new Set(items.flatMap((i) => (i.type === 'result' && !i.failed ? [i.call] : [])));
  let done: Finished = {};
  for (const b of items.flatMap((i) => (i.type === 'assistant' ? i.blocks : []))) {
    if (b.type !== 'call' || !passed.has(b.id)) {
      continue;
    }
    // The trainer starts it in its own conversation. In older chats the lead did.
    const started =
      b.name === 'delegate'
        ? finishedOf(handedTo(b.id)).run
        : b.name.startsWith('mcp__training__') && b.name !== 'mcp__training__read_training'
          ? String(b.args['name'])
          : undefined;
    if (started !== undefined) {
      done.run = started;
    }
    if (b.name !== 'finish_step') {
      continue;
    }
    const at = STEPS.findIndex(([id]) => id === b.args['step']);
    if (at < 0) {
      continue;
    }
    const from = STEPS.findIndex(([id]) => id === b.args['reopen']);
    if (from > at) {
      done = Object.fromEntries(STEPS.slice(0, from).flatMap(([id]) => (done[id] ? [[id, done[id]]] : [])));
    }
    done[STEPS[at][0]] = {
      result: [KINDS[stringIn(b.args, 'model') ?? ''], String(b.args['result'])].filter(Boolean).join(' '),
      name: stringIn(b.args, 'name') ?? null,
    };
  }
  return done;
}
/** Whoever started a training is not done before it ends: they watch it, and work again each time something wakes them. */
export const jobsNow = (
  jobs: Array<Job>,
  run: Pick<RunDetails, 'id' | 'status' | 'settings' | 'progress'> | null | undefined,
  talkOf: (conversation: number) => { items: Array<Item>; live: { busy: boolean } } | undefined,
): Array<Job> =>
  jobs.map((job): Job => {
    const it = job.state === 'done' && job.conversation !== null ? talkOf(job.conversation) : undefined;
    if (it?.live.busy) {
      return { ...job, state: 'working' };
    }
    return it && run?.status === 'running' && finishedOf(it.items).run === run.id
      ? {
          ...job,
          state: 'watching',
          at: run.progress ? `Step ${run.progress.step} of ${run.settings.max_steps}` : 'Getting the model ready',
        }
      : job;
  });
