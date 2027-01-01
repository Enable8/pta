---
techniques: SFT, DPO, ORPO, RL, distillation
weights: A small add-on (LoRA), or all weights (full)
models: Any open model that fits on the rented GPU
data: Whatever the trainer on the machine reads
price: By the hour for the rented GPU. An RTX A5000 with 24 GB was $0.27 an hour on 1 January 2027
result: Stays on the rented machine, and is gone when the machine is deleted
agents: Not yet. Connecting works. No training can be started there from here
---
RunPod rents out machines with a GPU. It has no training service of its own: a training there needs a trainer that is started on the machine, and that trainer decides the technique.

Connect opens RunPod in the browser. Authorize there, then paste the key it shows. A key you already have works too.
