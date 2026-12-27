import { createModels } from '@earendil-works/pi-ai/models';
import { anthropicProvider } from '@earendil-works/pi-ai/providers/anthropic';
import { azureProvider } from '@earendil-works/pi-ai/providers/azure';
import { openrouterProvider } from '@earendil-works/pi-ai/providers/openrouter';
import { PiCredentials } from './auth.ts';

export const models = createModels({ credentials: new PiCredentials() });
for (const provider of [anthropicProvider(), openrouterProvider(), azureProvider()]) { models.setProvider(provider); }
export const modelOf = (model: string) => { const at = model.indexOf('/'); return { provider: model.slice(0, at), modelId: model.slice(at + 1) }; };
