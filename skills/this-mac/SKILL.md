---
name: Training on this Mac
description: What training on this Mac can do, and how to choose settings for mcp__training__sft, rl, agent_rl and rejection_sampling
---
Free, and the training sends nothing away. It teaches a small open model an add-on (LoRA) from a table dataset (sft), or by practice: on a table with one right answer in each row (rl), or on Harbor tasks (agent_rl).

## Which base model

Take the one the person picked. They can see on the benchmark how each does before training: the lead measures that. When they picked none, take Qwen3 4B, and say in one line that there are others. More than one can be trained on the same dataset, one after the other, and measured on the same benchmark.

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

## Memory

With rows of about 1,000 tokens and batch_size 4, a training takes about 6 GB for Qwen3, Ministral and Granite, 8 GB for Kev 0.8B, 10 GB for Gemma 4 E2B, 12 GB for Gemma 4 E4B, 13 GB for Qwen3.5 and 14 GB for Kev 4B. When the Mac has too little, lower batch_size.

## Settings for mcp__training__sft, with where "mac"

Treat them as a start, not as proven.

- **learning_rate**: 5e-5, but 1e-5 for Ministral, which breaks at higher rates and gives empty answers. Rates from other tools do not carry over: this one multiplies the add-on by 20.
- **batch_size**: 4.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows. Never less than 2: after one pass a model can be worse than untrained.
- For a decision model: **learning_rate** 1e-4 for Kev 0.8B and 5e-5 for Kev 4B, **batch_size** 8, 2 passes. **system_prompt** is the question about the text, such as "What is this message about?", without the list of answers: it gets that from the answer column by itself. **seq_len** has to hold the text, the question and all answers. Write the answers as words a person would understand, because the model reads them. With 100 rows or more, every tenth (at most 100) is kept out of the training, to find out how sure the model may be.
- **seq_len**: above the longest prompt and answer together, at about 4 characters per token. A longer row stops the training, it is not cut. Keep it below 2048.
- **system_prompt**: the best prompt you have for the untrained model. It can change the result more than the training does. The same prompt is used before and after, so the comparison is fair.

## Settings for mcp__training__rl, with where "mac"

The six LLMs above can practise on a table whose answer column holds the one right answer. The decision models cannot. An answer has to be that one and nothing more, so the system_prompt has to ask for the answer alone. It needs no Docker. For free text or an answer that can be partly right, graders give the reward. A script runs on this Mac, and then nothing leaves it. An LLM reads the prompts and answers elsewhere. A decision model on this Mac cannot be the grader here.

- Choose the settings as the skill about Fireworks, Tinker and Together says for rl. The training loop is the same one.
- **learning_rate**: 1e-4. The add-on is that of agent_rl below, not that of sft on this Mac, so the learning rates of sft say nothing here.
- **max_tokens**: as short as the answer allows. The Mac writes eight answers at a time and learns from them one by one, so long answers make a step slow.

## Settings for mcp__training__agent_rl, with where "mac"

The six LLMs above can practise on Harbor tasks here. The decision models cannot. The model works in Docker on this Mac, so Harbor and Docker must be installed and Docker must be running.

- Choose the settings as the skill about Fireworks, Tinker and Together says for agent_rl. The training loop is the same one.
- **learning_rate**: 1e-4. The add-on has rank 16 and is multiplied by 2, on the last 16 layers. That is not the add-on of sft on this Mac, so its learning rates say nothing here.
- **seq_len**: 4096. The Mac reads a whole conversation again at every answer, so long ones are slow.
- **continue_from**: a finished model of this Mac, as below.

## Settings for mcp__training__rejection_sampling, with where "mac"

The open model first answers every prompt **samples** times, 4 to begin with, and then learns from the good answers as in sft, so the other settings are the same. **max_steps** counts good answers in place of rows. **seq_len** has to hold the prompt and max_tokens together. Kev cannot be trained this way, and it cannot be the grader here either, because two models at once do not fit. Short answers are mostly copies of each other, and a copy is kept once.

## Going on from an earlier model (continue_from)

Any finished model from this Mac can go on, decision models too. Start with a low learning rate, such as 2e-5. At a high one it can forget the earlier rows.

## Read the result with care

- The dataset needs test rows, or nothing is measured. Up to 50 are used.
- 50 test rows show only a lead of about 16 points or more. A smaller one can be luck, and so can one run.
- Look at each answer, not only at the total. Rare ones often get worse.
- Do not change the prompt after training. Change it, and train again.
