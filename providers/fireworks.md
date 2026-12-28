---
techniques: SFT, DPO, ORPO, RL, distillation
weights: A small add-on (LoRA), or for some models all weights (full)
models: 36 models
data: Chat examples, preference pairs, or a reward function in code. Harbor tasks through its cookbook
price: Per token on shared machines, per GPU-hour on your own
result: Can be put online there, or downloaded
agents: SFT with table datasets, on 5 of these models. Never tried on a real account
---
| Model | Weights | Weights with RL | Per token |
| --- | --- | --- | --- |
| Beam-1.0-501B-A23B-NVFP4 | LoRA | LoRA | — |
| DeepSeek V4.1 Flash | LoRA, full | LoRA, full | — |
| DeepSeek V4.1 Flash 1017 | LoRA, full | LoRA, full | Yes |
| DeepSeek V4.1 Flash 1214 | LoRA, full | LoRA, full | Yes |
| DeepSeek-V4-Flash-0731 | LoRA | LoRA | — |
| Gemma 4 26B A4B IT | LoRA | LoRA | — |
| Gemma 4 31B IT | LoRA, full | LoRA, full | — |
| GLM 5.2 FP8 | LoRA | LoRA | — |
| GLM 5.3 Flash | LoRA, full | LoRA, full | Yes |
| GLM-5.3 | LoRA | LoRA | — |
| Inkling 2 Small | LoRA, full | LoRA, full | Yes |
| Kimi K3 | LoRA | LoRA | Yes |
| Kimi K3.1 Pro | LoRA | LoRA | Yes |
| Llama 3.1 8B Instruct | LoRA | — | — |
| Ministral 3 3B Instruct 2512 | LoRA | — | — |
| Mistral Small 24B Instruct 2501 | LoRA | — | — |
| Muse Glimmer 30B | LoRA | LoRA | Yes |
| Muse Spark Open | LoRA | LoRA | Yes |
| Nemotron Lightning 3.5 30B A3B | LoRA | — | — |
| NVIDIA Nemotron 3 Super 120B A12B BF16 | LoRA | LoRA | — |
| NVIDIA Nemotron 3 Ultra BF16 | LoRA, full | LoRA, full | — |
| NVIDIA Nemotron 3.5 Super VL 120B A12B BF16 | LoRA, full | LoRA, full | Yes |
| NVIDIA Nemotron Nano 3 30B A3B | LoRA | LoRA | — |
| Qwen 3 0.6B | LoRA | LoRA | — |
| Qwen 3 14B | LoRA | LoRA | — |
| Qwen 3 32B | LoRA | LoRA | — |
| Qwen 3 4B | LoRA, full | LoRA, full | — |
| Qwen 3 4B Instruct 2507 | LoRA | LoRA | — |
| Qwen 3 8B | LoRA, full | LoRA, full | — |
| Qwen 3-VL-8B-Instruct | LoRA | LoRA | — |
| Qwen 3.5 27B | LoRA | LoRA | — |
| Qwen 3.5 9B | LoRA, full | LoRA, full | — |
| Qwen 3.6 27B | LoRA | LoRA | — |
| Qwen 3.6-35B-A3B | LoRA, full | LoRA, full | Yes |
| Qwen 3.8 27B | LoRA, full | LoRA, full | Yes |
| Qwen 4 35B A3B | LoRA | LoRA | Yes |

Which models take DPO is shown only in the catalog on its website. A program of ours has to run during the whole training: there is no job to hand over.

Read in its documentation on 27 December 2026: [models](https://docs.fireworks.ai/fine-tuning/models.md), [shared machines](https://docs.fireworks.ai/fine-tuning/training-api/serverless.md), [own machines](https://docs.fireworks.ai/fine-tuning/training-api/dedicated.md).
