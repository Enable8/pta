---
techniques: SFT, DPO, RL, distillation
weights: A small add-on (LoRA)
models: 21 models
data: Chat examples, preference pairs, or an environment in code. Harbor tasks through its cookbook
price: Per token. Inkling 2 Mini has a free version
result: Can be downloaded. Some models can be put online there
agents: SFT, RL, on-policy distillation and rejection sampling with table datasets, and agent RL on Harbor tasks that run in Docker on this computer. Tried on the free Inkling 2 Mini
---
| Model | Longest text | Can be online there |
| --- | --- | --- |
| Inkling 2 Mini | 256K tokens | Yes |
| Inkling 2 Mini Base | 256K tokens | — |
| Inkling 2 Small | 256K tokens | Yes |
| Inkling-Small | 256K tokens | — |
| Nemotron-3.5-Super-VL-120B-A12B | 256K tokens | — |
| Nemotron-3.5-Lightning-30B-A3B | 256K tokens | — |
| Nemotron-3-Super-120B-A12B | 256K tokens | — |
| GLM-5.3 | 256K tokens | Yes |
| GLM-5.3-Flash | 256K tokens | Yes |
| Kimi-K3.1-Pro | 256K tokens | — |
| Kimi-K2.6 | 128K tokens | — |
| Qwen4-35B-A3B | 256K tokens | Yes |
| Qwen3.8-27B | 256K tokens | Yes |
| Qwen3.6-35B-A3B | 256K tokens | — |
| Qwen3.5-397B-A17B | 256K tokens | — |
| Qwen3.5-9B | 64K tokens | — |
| Qwen3.5-4B | 256K tokens | — |
| GPT-OSS-120B | 128K tokens | — |
| DeepSeek-V4.1-Flash | 256K tokens | — |
| DeepSeek-V4.1-Flash-1017 | 256K tokens | Yes |
| DeepSeek-V4.1-Flash-1214 | 256K tokens | Yes |

The techniques are recipes on top of the same few calls, so they are not tied to a model. A program of ours has to run during the whole training: there is no job to hand over.

Tried from here on 29 December 2026 on the free Inkling 2 Mini, with 40 public rows: sft, rl and on-policy distillation each ran to the end, in 3 to 13 minutes. Agent RL ran to the end on six small tasks in 11 minutes. Its price list names $0 for this model. The bill was not looked at. The numbers are in the skill fireworks-tinker-together.

Read in its documentation on 27 December 2026: [models](https://tinker-docs.thinkingmachines.ai/tinker/models/models_and_pricing/index.md), [recipes](https://tinker-docs.thinkingmachines.ai/cookbook/recipes/harbor-rl/index.md), [online](https://tinker-docs.thinkingmachines.ai/tinker/serving/core-concepts/checkpoint-eligibility/index.md).
