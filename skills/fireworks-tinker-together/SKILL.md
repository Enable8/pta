---
name: Fireworks, Tinker and Together
description: What training at these three needs, how to choose settings for mcp__training__sft, rl, opd, agent_rl and rejection_sampling, their limits, and what was measured there
---
All three teach a model a small add-on (LoRA) from a table dataset. Fireworks and Tinker train by sft, rl, opd and rejection_sampling from here, Together by sft only. Fireworks and Tinker also train a model on Harbor tasks (agent_rl): the tasks run in Docker on this computer, and the provider lends the model. read_provider names the models that work from here.

## Settings for mcp__training__sft

- **base_model**: exactly as read_provider writes it under from_here. Fireworks and Tinker each have free models. Say so to the person: they are slower, and Tinker wants a positive balance.
- **learning_rate**: 1e-4.
- **batch_size**: 8.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows. Together works in whole passes, so it rounds.
- **seq_len**: above the longest prompt and answer together, at about 4 characters per token. At Fireworks and Tinker a longer row stops the training before it starts.

## Settings for mcp__training__rl and mcp__training__opd

In every step the model answers prompts_per_step prompts, each samples times, and learns from its own answers. In rl an answer is right when it equals the answer column, so rl fits rows with one short right answer. In opd a teacher grades every token of the answer, and the answer column is not used.

- **max_tokens**: room for the whole answer. The Inkling models always think first: for a one-word answer Inkling 2 Mini wrote 83 to 367 tokens, half of them 150 or more. An answer that is cut off counts as wrong in rl.
- **seq_len**: above the longest prompt and max_tokens together.
- **samples**: 4 or more. In rl a prompt teaches nothing when all its answers are right or all are wrong, so a task the model never or always solves does not train.
- **prompts_per_step**: 8.
- **learning_rate**: 1e-4 in the trials below. The cookbooks of both providers take 1e-5 to 4e-5 with far more answers in a step.
- **teacher_model** (opd): the base model itself together with a teacher_prompt. The untrained model then grades, and reads teacher_prompt in place of the system prompt. Another model as the teacher has to be of the same family, and was never tried. At Fireworks a free model cannot be the teacher of another model.

## Settings for mcp__training__rejection_sampling

The untrained model answers every prompt samples times, all before the first step. Exact copies and answers that were cut off are left out, all other good ones are kept, and the steps are those of sft. read_training shows under answers how many were good, and how many prompts have one.

- **samples**: 4, or 8 when few answers are good. **max_tokens** and **seq_len** as for rl.
- **graders** and **threshold**: take graders that somebody tried on good and bad texts, and a threshold between the points of the two. The answers go to whoever grades them: a script in the sandbox or a model on the web, or a decision model on this Mac, and then nobody else reads them.
- **max_steps** = good answers / batch_size x passes. How many are good is not known before: expect rows x samples x the success of the model on the benchmark, and fewer when answers are short, because then many are copies.
- **learning_rate** and **batch_size** as for sft.

## Settings for mcp__training__agent_rl

In every step the model works on tasks_per_step tasks, samples times each. It works as it does when score_models measures it: it writes one bash script per answer and sees what it prints, in a container on this computer. A try earns the reward of the task's tests, and the model learns from the tries that went better than the others at the same task. This computer needs Harbor and Docker.

- **dataset**: Harbor tasks that passed check_task. A task that the model always or never solves teaches nothing, so choose tasks that it solves some of the time. The first steps show it: a mean reward near 0 or near 1 means too hard or too easy.
- **samples**: 4.
- **tasks_per_step**: 3. Four containers run at a time, and 12 tries of a small task took 1 to 3 minutes.
- **max_turns**: the answers the model gets in one try. The small tasks below took 3 or 4.
- **max_tokens**: for one answer, thoughts included: 512 below. An answer that is cut off, or that calls a tool of the model's own instead of writing a bash block, ends the try at once.
- **seq_len**: the longest conversation of a try, 4096 below. A try that reaches it ends and is judged as it stands.
- **learning_rate**: 1e-4 below.
- The time a task gives its agent counts here too. A try that runs out of it is judged by what it left.
- What the model said in each try stays in the folder of the training, under jobs, as conversation.json.

## Going on from an earlier model (continue_from)

- The earlier model has to be of the same provider and base model. The size of the add-on stays.
- Tinker: every model trained there from here, for as long as it is not deleted there.
- Fireworks: for 30 days after its training. Older models lack what it takes, and Groundwork says so. Never tried.
- Together: every finished job. Never tried.

## What was measured

On 29 December 2026, on the free models, with 24 to 40 code snippets from the public dataset malicious-code-trial and 10 test rows. The model answers malicious or harmless.

| Where | Technique | Steps | Minutes | Right of 10, before and after | During the training |
| --- | --- | --- | --- | --- | --- |
| Tinker, Inkling 2 Mini | sft | 10 of 8 rows | 3.0 | 10 and 10 | loss 4.38 to 0.08 |
| Tinker, Inkling 2 Mini | sft, rows without instructions | 15 of 8 rows | 3.6 | 0 and 2 | loss 11.3 to 0.23 |
| Tinker, Inkling 2 Mini | rl, max_tokens 128 | 10 of 8 prompts, 4 answers each | 4.9 | 10 and 10 | reward 0.22 to 1.0 |
| Tinker, Inkling 2 Mini | opd, max_tokens 128 | 8 of 4 prompts, 4 answers each | 7.3 | 0 and 0 | gap 0.57 to 0.63 |
| Tinker, Inkling 2 Mini | opd, max_tokens 128 | 12 of 8 prompts, 4 answers each | 12.8 | 0 and 0 | gap 0.63 to 0.70 |
| Tinker, Inkling 2 Mini | opd, max_tokens 400 | 10 of 4 prompts, 4 answers each | 9.3 | 0 and 0 | gap 0.28 to 0.35 |
| Fireworks, Inkling 2 Small | sft | 10 of 8 rows | 10.2 | 10 and 10 | loss 7.53 to 0.03 by step 8 |
| Fireworks, Inkling 2 Small | rl, max_tokens 128 | 6 of 4 prompts, 4 answers each | 33.3 | 10 and 10 | reward 0.88, 0.88, 0.81, 0.94, 0.56 in steps 1 to 5 |
| Fireworks, Inkling 2 Small | opd, max_tokens 128 | 3 of 4 prompts, 4 answers each | 23.9 | 0 and 0 | gap 0.66 to 0.56 |

rejection_sampling ran twice at Tinker on 1 January 2027, on the free Inkling 2 Mini, only to see that it works: 16 sums with 4 answers each, all 64 good, 4 steps in about 2 minutes; and 8 prompts for a sentence with 4 answers each, of which a decision model on this Mac let 30 of 32 pass at 0.6. It was never run at Fireworks.

Loss, reward and gap are from the first step and from the last one or the one before it. The reward in rl is the share of answers that were right within max_tokens. The test rows get 1000 tokens, so there the untrained model was right already.

In opd the rows had no instructions and the teacher was the untrained model with the instructions. The gap is how much likelier the model finds its own tokens than the teacher does, per token. Every step counts it on other prompts, so it jumps. Counted at Tinker on 80 answers to the test prompts before and after, it went from 0.64 to 0.51, from 0.64 to 0.54 and from 0.34 to 0.34 in the three trainings. No test answer became the one word. At Tinker the test answers got shorter: half of them were above 3,400 characters before and below 1,200 after. At Fireworks they did not.

### Agent RL

On 29 December 2026, on the free models, with max_turns 4, max_tokens 512, seq_len 4096 and learning rate 1e-4. The tasks were eight small ones made up for this test, each asking for one fact about a file: six to learn from, two as the test. Each test task was tried 4 times before and 4 times after.

| Where | Steps | Minutes | Mean reward of the steps | Right of the 8 test tries, before and after |
| --- | --- | --- | --- | --- |
| Tinker, Inkling 2 Mini | 6 of 3 tasks, 4 tries each | 11.4 | 0.42, 0.58, 0.75, 0.92, 0.58, 0.67 | 4 and 8 |
| Fireworks, Inkling 2 Small | 3 of 3 tasks, 4 tries each | 16.6 | 0.08, 0.17, 0.50 | 0 and 6 |

Every step sees other tasks, so its reward jumps. Most failed tries ended at the first answer: the model called a tool of its own instead of writing a bash block, or its thoughts used up max_tokens. What it learned first was to answer in the form the solver reads. That night the free model at Fireworks answered without a long wait; when it queues, a task's time for its agent can run out.

## Limits to tell the person

- At Fireworks and Tinker the training is led from this computer. When it sleeps or stops, the training may be lost.
- In agent_rl the tasks run in Docker on this computer, four containers at a time. What the tasks say and what their commands print goes to the provider.
- A free model at Fireworks waits in a queue at every call. A step of sft took half a minute to 4 minutes, a step of rl or opd 1 to 8 minutes, and GLM 5.3 Flash had no free place at all that night.
- The test rows are answered before and after the training at Fireworks and Tinker. At Together nothing is measured.
- The trained model stays with the provider. One at Tinker or Fireworks can be asked under Try it, and measured with score_models like the others. Both send the questions or rows to the provider. One at Fireworks works for 30 days after the training. One at Together cannot be asked from here yet.
