---
techniques: SFT, RL
weights: A small add-on (LoRA)
models: 8 models
data: Table datasets for SFT and RL, Harbor tasks for RL
price: Free
result: Stays on this Mac, in data/runs
agents: Yes, SFT and RL with table datasets (sft, rl), and RL with Harbor tasks (agent_rl)
---
| Model | Techniques | Weights |
| --- | --- | --- |
| Qwen3 4B Instruct 2507 (4-bit) | SFT, RL | LoRA |
| Qwen3.5 4B (4-bit) | SFT, RL | LoRA |
| Gemma 4 E4B (4-bit) | SFT, RL | LoRA |
| Gemma 4 E2B (4-bit) | SFT, RL | LoRA |
| Ministral 3 3B Instruct 2512 (4-bit) | SFT, RL | LoRA |
| Granite 4.1 3B (4-bit) | SFT, RL | LoRA |
| Kev 4B (4-bit), a decision model | SFT | LoRA and head |
| Kev 0.8B, a decision model | SFT | LoRA and head |

RL here is practice on a table with one right answer in each row, or with graders (rl), or on Harbor tasks with the containers in Docker on this Mac (agent_rl). opd is not done here.

This is what PTA can do on this Mac, not all that the Mac could do.
