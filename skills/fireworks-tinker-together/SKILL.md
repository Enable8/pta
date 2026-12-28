---
name: Fireworks, Tinker and Together
description: What training at these three needs, how to choose settings for prepare_training, and their limits
---
From their documentation, read on 28 December 2026. Nobody here has run a training there yet, so treat the settings as a start, not as proven.

All three teach a model a small add-on (LoRA) from a table dataset. Harbor tasks cannot be sent from here yet. read_provider names the models that work from here and their prices.

## Settings for prepare_training

- **base_model**: exactly as read_provider writes it under from_here. Fireworks and Tinker each have free models. Say so to the person: they are slower, and Tinker wants a positive balance.
- **learning_rate**: 1e-4.
- **batch_size**: 8.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows. Together works in whole passes, so it rounds.
- **seq_len**: above the longest prompt and answer together, at about 4 characters per token. At Fireworks and Tinker a longer row stops the training before it starts. Together counts every row as this long, so a high value costs more there.

## Limits to tell the person

- The question before the start names the most it can cost, and the training does not start above that. A job at Together costs at least $4.
- At Fireworks and Tinker the training is led from this computer. When it sleeps or stops, the training may be lost.
- The test rows are answered before and after the training at Fireworks and Tinker. At Together nothing is measured.
- The trained model stays with the provider. It cannot be asked from here yet, and putting it online costs extra.
