---
techniques: SFT, RL, distillation
weights: All weights (full)
models: Any supported Hugging Face model
data: Chat examples for SFT, environments in code for RL
price: Per GPU-hour
result: Can be put online there, or downloaded in a raw form that needs converting
agents: SFT with table datasets. Never tried on a real account
---
There is no fixed list of models. A training takes any Hugging Face model that its open trainer, prime-rl, supports, or weights that you upload.

- SFT and RL are both in beta. Prime Intellect has to switch SFT on for the account.
- Distillation runs through the RL trainer and needs a teacher model that is online.
- We found no DPO in its documentation.
- LoRA is only for your own or reserved machines. The shared LoRA service is retired.

Read in its documentation on 27 December 2026: [models](https://docs.primeintellect.ai/hosted-training/models.md), [SFT](https://docs.primeintellect.ai/hosted-training/hosted-sft.md), [RL](https://docs.primeintellect.ai/hosted-training/hosted-rl.md), [algorithms](https://docs.primeintellect.ai/prime-rl/algorithms.md).
