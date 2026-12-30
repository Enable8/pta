---
name: Prime Intellect
description: What training at Prime Intellect needs, how to choose settings for mcp__training__sft, and its limits
---
From its documentation, read on 23 and 24 December 2026, and the help of its CLI 0.36.1. Nobody here has run a training there yet, so treat the settings as a start, not as proven.

## What it does

- Hosted training rents whole GPUs by the hour and trains all weights of the model. The older cheap adapter service is retired.
- Hosted SFT is a beta that Prime Intellect has to enable for the account. Runs need a funded wallet.
- Any Hugging Face model that its trainer supports can be the base.

## Settings for mcp__training__sft

- **base_model**: start small. `Qwen/Qwen3-4B` for sorting and extracting.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows.
- **batch_size**: 8.
- **learning_rate**: 2e-5, the value in its own SFT example. This is full training: rates known from LoRA are about ten times higher and would damage the model.
- **seq_len**: long enough for the longest prompt and answer together. Count about 4 characters per token and leave room. A cut row loses its end, and that is where the answer stands.

## Limits to tell the person

- A run has no spending limit of its own. It ends after its last step.
- The trained weights stay there in a raw form. A copy in the usual Hugging Face form has to be requested from its support. Team accounts can put a checkpoint online there.
- **Harbor tasks cannot be sent from here yet.** Prime Intellect takes RL tasks from a registry with images that are built in advance, not from a folder. Training from here works for table datasets only.
