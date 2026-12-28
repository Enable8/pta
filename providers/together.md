---
techniques: SFT, DPO, RL
weights: A small add-on (LoRA), or for some models all weights (full)
models: 40 models
data: Chat examples, preference pairs, or a reward function in code
price: Per token as a job, per GPU-minute in an own loop
result: Can be put online there for most models, or downloaded
agents: SFT with table datasets, on 9 of these models. Never tried on a real account
---
| Model | As a job: SFT, DPO | In an own loop: SFT, DPO, RL |
| --- | --- | --- |
| NVIDIA Nemotron 3.5 Super VL 120B A12B | LoRA | LoRA |
| NVIDIA Nemotron 3.5 Lightning 30B A3B | LoRA | LoRA |
| DeepSeek V4 Flash 0731 | LoRA | — |
| DeepSeek V3.1 | LoRA | — |
| DeepSeek V4 Flash | LoRA | — |
| GLM 5.3 | LoRA | LoRA |
| GLM 5.2 | LoRA | — |
| GLM 5.1 | LoRA | — |
| Qwen3.8 27B | LoRA, full | LoRA, full |
| Qwen3.6 35B A3B | LoRA | LoRA |
| Qwen3.5 9B | LoRA, full | — |
| Qwen3.5 4B | LoRA, full | — |
| Qwen3.6 27B | LoRA, full | — |
| Qwen3.5 397B A17B | LoRA | — |
| Qwen3.5 122B A10B | LoRA | — |
| Qwen3.5 35B A3B | LoRA | — |
| Qwen3.5 27B | LoRA, full | — |
| Kimi K2.7 Code | LoRA | — |
| Kimi K2.6 | LoRA | — |
| Gemma 4 31B IT | LoRA, full | — |
| Gemma 4 31B IT VLM | LoRA, full | — |
| Gemma 4 26B A4B IT | LoRA | — |
| GPT-OSS 20B | LoRA | — |
| GPT-OSS 120B | LoRA | — |
| Llama 4 Scout 17B 16E Instruct | LoRA | — |
| Llama 4 Scout 17B 16E Instruct VLM | LoRA | — |
| Llama 4 Maverick 17B 128E Instruct | LoRA | — |
| Llama 4 Maverick 17B 128E Instruct VLM | LoRA | — |
| Llama 3.3 70B Instruct Reference | LoRA, full | — |
| Meta Llama 3.1 8B Instruct Reference | LoRA, full | — |
| Mixtral 8x7B Instruct v0.1 | LoRA, full | — |
| Kimi K3 | — | LoRA |
| Kimi K3.1 Pro | — | LoRA |
| GLM 5.3 Flash | — | LoRA |
| MiniMax M3.1 Flash | — | LoRA |
| Muse Spark Open 816B A42B | — | LoRA |
| DeepSeek V4.1 Flash 1017 | — | LoRA |
| DeepSeek V4.1 Flash | — | LoRA |
| DeepSeek V4.1 Flash 1214 | — | LoRA |
| Qwen4 35B A3B | — | LoRA |

As a job, Together runs the training. In an own loop, a program of ours has to run during the whole training. Other Hugging Face models below 100B parameters can be trained as a job too, when their architecture is supported.

Read in its documentation on 27 December 2026: [jobs](https://docs.together.ai/docs/fine-tuning/supported-models.md), [own loop](https://docs.together.ai/docs/post-training/supported-models.md), [other models](https://docs.together.ai/docs/fine-tuning/byom.md).
