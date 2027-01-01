---
techniques: RL
weights: A small add-on (LoRA)
models: Tried by hand with Qwen3 0.6B and Qwen3 4B
data: Tried by hand with Harbor tasks
price: By the hour for the rented GPU. An RTX A5000 with 24 GB was $0.27 an hour on 1 January 2027
result: Stays on the rented machine, and is gone when the machine is deleted
agents: Not yet. Connecting works. No training can be started there from here
---
RunPod rents out machines with a GPU. It has no training service of its own: a training there needs a trainer that is started on the machine.

- Connect opens RunPod in the browser. Authorize there, then paste the key it shows. A key you already have works too.
- Tried by hand on 1 January 2027, not from here, with SkyRL's server on one RTX A5000: one round of agent RL on Harbor tasks.
- With Qwen3 0.6B the round ended well, and every try scored 0.
- With Qwen3 4B Instruct 2507 the model was updated, 1 of 9 tries scored 1, and saving the final state failed because the 45 GB disk was full.
