import type { AssistantMessage, Context, ModelThinkingLevel } from '@earendil-works/pi-ai';
import { createModels, getSupportedThinkingLevels } from '@earendil-works/pi-ai/models';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';
import { azureProvider } from '@earendil-works/pi-ai/providers/azure';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { PiCredentials } from './auth.ts';

export const models = createModels({ credentials: new PiCredentials() });
for (const provider of [anthropicProvider(), openrouterProvider(), azureProvider()]) {
  models.setProvider(provider);
}
export const modelOf = (model: string) => {
  const at = model.indexOf('/');
  return { provider: model.slice(0, at), modelId: model.slice(at + 1) };
};
export function known(id: string) {
  const { provider, modelId } = modelOf(id),
    found = models.getModel(provider, modelId);
  if (!found) {
    throw new Error(`There is no model "${id}".`);
  }
  return found;
}
/** How hard a model can be told to think. "Off" only where it can also not think. Minimal is left out: for the models here it is the same as low. */
export const effortsOf = (id: string): Array<ModelThinkingLevel> => {
  const { provider, modelId } = modelOf(id),
    found = models.getModel(provider, modelId);
  return found ? getSupportedThinkingLevels(found).filter((level) => level !== 'minimal') : [];
};
/** An effort that was chosen for a model. */
export function effortOf(model: string, effort: string): ModelThinkingLevel {
  const found = effortsOf(model).find((level) => level === effort);
  if (!found) {
    throw new Error('There is no such effort to choose for this model.');
  }
  return found;
}
export const textOf = (message: AssistantMessage) =>
  message.content.flatMap((c) => (c.type === 'text' ? [c.text] : [])).join('');
export async function complete(
  model: string,
  context: Context,
  maxTokens: number,
  signal?: AbortSignal,
): Promise<AssistantMessage> {
  const message = await models.completeSimple(known(model), context, {
    maxTokens,
    maxRetries: 4,
    ...(signal ? { signal } : null),
  });
  if (message.stopReason === 'error' || message.stopReason === 'aborted') {
    throw new Error(message.errorMessage ?? 'The model did not answer.');
  }
  return message;
}
/** Runs `work` on all items, a few at a time, and keeps their order. The first failure ends it. */
export async function several<A, B>(
  items: ReadonlyArray<A>,
  most: number,
  work: (item: A) => Promise<B>,
): Promise<Array<B>> {
  const done: Array<B> = [],
    queue = [...items.entries()];
  await Promise.all(
    Array.from({ length: most }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          done[next[0]] = await work(next[1]);
        } catch (error) {
          queue.length = 0;
          throw error;
        }
      }
    }),
  );
  return done;
}
