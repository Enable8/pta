import { stringIn } from '../../server/shapes.ts';
import type { Item } from '../../server/shapes.ts';

export const STEPS = [['goal', 'Goal'], ['dataset', 'Dataset'], ['training', 'Training'], ['try', 'Try it']] as const;
export type StepId = (typeof STEPS)[number][0];
export type Finished = Partial<Record<StepId, { result: string; name: string | null }>> & { /** The training that was asked for last. Whether it is done is for the run to say. */ run?: string };

/** Read from the conversation, so nothing else has to remember it. To finish a step again opens the ones after it. */
export function finishedOf(items: Array<Item>): Finished {
  const passed = new Set(items.flatMap((i) => (i.type === 'result' && !i.failed ? [i.call] : [])));
  let done: Finished = {};
  for (const b of items.flatMap((i) => (i.type === 'assistant' ? i.blocks : []))) {
    if (b.type !== 'call' || !passed.has(b.id)) { continue; }
    if (b.name === 'start_training') { done.run = String(b.args['training']); }
    if (b.name !== 'finish_step') { continue; }
    const at = STEPS.findIndex(([id]) => id === b.args['step']);
    if (at < 0) { continue; }
    done = Object.fromEntries(STEPS.slice(0, at).flatMap(([id]) => (done[id] ? [[id, done[id]]] : [])));
    done[STEPS[at][0]] = { result: String(b.args['result']), name: stringIn(b.args, 'name') ?? null };
  }
  return done;
}
export const currentOf = (done: Finished): StepId => STEPS.find(([id]) => !done[id])?.[0] ?? 'try';
