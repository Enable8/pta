import { stringIn } from '../../server/shapes.ts';
import type { Item } from '../../server/shapes.ts';

export const STEPS = [['goal', 'Goal'], ['benchmark', 'Benchmark'], ['dataset', 'Dataset'], ['training', 'Training'], ['try', 'Try it']] as const;
const KINDS: Record<string, string> = { decision: 'A decision model.', llm: 'An LLM.' };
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
    done[STEPS[at][0]] = { result: [KINDS[stringIn(b.args, 'model') ?? ''], String(b.args['result'])].filter(Boolean).join(' '), name: stringIn(b.args, 'name') ?? null };
  }
  return done;
}
/** The step after the last finished one: a step can be passed over, and projects from before the benchmark have none. */
export const currentOf = (done: Finished): StepId => STEPS[STEPS.findLastIndex(([id]) => done[id]) + 1]?.[0] ?? 'try';
