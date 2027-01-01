---
name: Training on this Mac
description: What training on this Mac can do, how to choose settings for mcp__training__sft and agent_rl, and what was measured here
---
Free, and the training sends nothing away. It teaches a small open model an add-on (LoRA) from a table dataset (sft), or by practice on Harbor tasks (agent_rl).

## Which base model

Take the one the person picked. They can see on the benchmark how each does before training: the lead measures that. When they picked none, take Qwen3 4B, the only one a whole project was trained with here, and say in one line that there are others. More than one can be trained on the same dataset, one after the other, and measured on the same benchmark.

| base_model | Download | Languages, by its maker |
| --- | --- | --- |
| mlx-community/Qwen3-4B-Instruct-2507-4bit | 2.3 GB | not looked up |
| mlx-community/Qwen3.5-4B-4bit | 3.0 GB | 201 |
| mlx-community/gemma-4-e4b-it-4bit | 5.2 GB | 35 and more, 140 in its first training |
| mlx-community/gemma-4-e2b-it-4bit | 3.6 GB | as E4B |
| mlx-community/Ministral-3-3B-Instruct-2512-4bit | 2.8 GB | dozens; names 11, Hebrew is not among them |
| mlx-community/granite-4.1-3b-4bit | 2.1 GB | 12 tested in its successor 4.2; Hebrew is not among them |

All answer without thinking first, in the training and after it.

For a goal that is a decision there are also two decision models, made by Jared Palmer on Qwen3.5. They read the text, the question and the answers in one go, and say how likely each answer is. Measure them on the benchmark beside the LLMs. A grader can ask them too, also after a training, and then no text leaves this Mac. Try such a grader on texts whose quality is known, as any other.

| base_model | Download |
| --- | --- |
| jaredpalmer/kev-4b | 2.7 GB |
| jaredpalmer/kev-0.8b | 1.8 GB |

## Settings for mcp__training__sft, with where "mac"

- **learning_rate**: 5e-5, but 1e-5 for Ministral: at 5e-5 it broke and gave only empty answers. Rates from other tools do not carry over: this one multiplies the add-on by 20.
- **batch_size**: 4.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows. Never less than 2: after one pass our model was worse than untrained (84 against 91 of 155), half a pass later better (105).
- For a decision model: **learning_rate** 1e-4 for Kev 0.8B and 5e-5 for Kev 4B, **batch_size** 8, 2 passes. **system_prompt** is the question about the text, such as "What is this message about?", without the list of answers: it gets that from the answer column by itself. **seq_len** has to hold the text, the question and all answers. Write the answers as words a person would understand, because the model reads them. With 100 rows or more, every tenth (at most 100) is kept out of the training, to find out how sure the model may be.
- **seq_len**: above the longest prompt and answer together, at about 4 characters per token. A longer row stops the training, it is not cut. Keep it below 2048.
- **system_prompt**: the best prompt you have for the untrained model. In one trial it alone moved the untrained model from 23 to 91 of 155 right. The same prompt is used before and after, so the comparison is fair.

## Settings for mcp__training__agent_rl, with where "mac"

The six LLMs above can practise on Harbor tasks here. The decision models cannot. The model works in Docker on this Mac, so Harbor and Docker must be installed and Docker must be running.

- Choose the settings as the skill about Fireworks, Tinker and Together says for agent_rl. The training loop is the same one.
- **learning_rate**: 1e-4 is the only one tried here. The add-on has rank 16 and is multiplied by 2, on the last 16 layers. That is not the add-on of sft on this Mac, so its learning rates say nothing here.
- **seq_len**: 4096. The Mac reads a whole conversation again at every answer, so long ones are slow.
- **continue_from**: a finished model of this Mac, as below. Tried once: one step on from a training of one step, and the weights of the first were in the second.

## Settings for mcp__training__rejection_sampling, with where "mac"

The open model first answers every prompt **samples** times, 4 to begin with, and then learns from the good answers as in sft, so the other settings are the same. **max_steps** counts good answers in place of rows. **seq_len** has to hold the prompt and max_tokens together. Kev cannot be trained this way, and it cannot be the grader here either, because two models at once do not fit. Short answers are mostly copies of each other, and a copy is kept once.

## Going on from an earlier model (continue_from)

Any finished model from this Mac can go on, decision models too. Start with a low learning rate. With Granite 4.1 3B and 18 made-up rows, two trainings in a row at 2e-5 kept what the model knew and added the new rows. At 1e-4 one gave garbage on the way and forgot the earlier rows, but a new training at 1e-4 on the same rows ended just as badly. That was one run each.

## What was measured

The LLM trainings below, and the settings above, are from before 2 January 2027. Until then each row also taught the filler token after its answer, which weighed most in short answers. Loss from before and after that day cannot be compared.

An M4 Pro with 24 GB, 878 complaints to be sorted into 11 issues, 3 passes: 81 minutes and 5.4 GB. Right on 258 new cases: 60% before, 68% after. The gain was in the common issues; with every issue counted equally there was none.

All six were also trained for under two minutes on short made-up rows, only to see that they learn. That says nothing about which one is best for a task. Memory with rows of about 1,000 tokens and batch_size 4: Qwen3, Ministral and Granite about 6 GB, Kev 0.8B 8 GB, Gemma 4 E2B 10 GB, Gemma 4 E4B 12 GB, Qwen3.5 13 GB, Kev 4B 14 GB. When the Mac has too little, lower batch_size.

Agent RL, on 1 January 2027, with Qwen3 4B on an M4 Pro with 24 GB. Three small tasks made up to test the plumbing, each asking for one fact about a file. tasks_per_step 3, samples 4, max_turns 6, max_tokens 512, seq_len 4096, learning rate 1e-4.

- 6 steps took 12 minutes: 72 tries with 139 answers, and a change of the weights in every step.
- Mean reward of the steps: 0.92, 0.83, 0.92, 0.75, 0.83, 0.92. Two tasks were solved in every try, so only the third could teach anything, and it did not get better: 3, 2, 3, 1, 2 and 3 of 4 tries right. So this shows that it runs here, not that a model learns here.
- Measured apart from that run, on single answers: one answer to a conversation of 2,000 tokens took about 5 seconds, and learning from it 9 seconds. At 9,400 tokens: 26 and 64 seconds, and 10 GB of memory.
- A stop while the tries ran ended the training, Harbor and its containers within 13 seconds.
- The other five LLMs were tried on one answer each, not on tasks: each answered, learned from it, and its add-on could be loaded again.

## Read the result with care

- The dataset needs test rows, or nothing is measured. Up to 50 are used.
- 50 test rows show only a lead of about 16 points or more. A smaller one can be luck, and so can one run.
- Look at each answer, not only at the total. Rare ones often get worse.
- Do not change the prompt after training. Change it, and train again.
