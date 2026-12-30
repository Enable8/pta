---
name: Training on this Mac
description: What training on this Mac can do, how to choose settings for mcp__training__sft, and what was measured here
---
Free, and the training sends nothing away. It teaches one model, Qwen3 4B, a small add-on (LoRA) from a table dataset. Harbor tasks cannot be trained here.

## Settings for mcp__training__sft, with where "mac"

- **learning_rate**: 5e-5. It worked here in the one task that was tried. Rates from other tools do not carry over: this one multiplies the add-on by 20.
- **batch_size**: 4.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows. Never less than 2: after one pass our model was worse than untrained (84 against 91 of 155), half a pass later better (105).
- **seq_len**: above the longest prompt and answer together, at about 4 characters per token. A longer row stops the training, it is not cut. Keep it below 2048.
- **system_prompt**: the best prompt you have for the untrained model. In one trial it alone moved the untrained model from 23 to 91 of 155 right. The same prompt is used before and after, so the comparison is fair.

## What was measured

An M4 Pro with 24 GB, 878 complaints to be sorted into 11 issues, 3 passes: 81 minutes and 5.4 GB. Right on 258 new cases: 60% before, 68% after. The gain was in the common issues; with every issue counted equally there was none.

## Read the result with care

- The dataset needs test rows, or nothing is measured. Up to 50 are used.
- 50 test rows show only a lead of about 16 points or more. A smaller one can be luck, and so can one run.
- Look at each answer, not only at the total. Rare ones often get worse.
- Do not change the prompt after training. Change it, and train again.
