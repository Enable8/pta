---
name: Fireworks, Tinker and Together
description: What training at these three needs, how to choose settings for mcp__training__sft, rl, opd, agent_rl and rejection_sampling, and their limits
---
All three teach a model a small add-on (LoRA) from a table dataset. Fireworks and Tinker train by sft, rl, opd and rejection_sampling from here, Together by sft only. Fireworks and Tinker also train a model on Harbor tasks (agent_rl): the tasks run in Docker on this computer, and the provider lends the model. read_provider names the models that work from here.

## Settings for mcp__training__sft

- **base_model**: exactly as read_provider writes it under from_here. Fireworks and Tinker each have free models. Say so to the person: they are slower, and Tinker wants a positive balance.
- **learning_rate**: 1e-4.
- **batch_size**: 8.
- **max_steps** = rows / batch_size x passes. Take 3 passes, or up to 8 below 200 rows. Together works in whole passes, so it rounds.
- **seq_len**: above the longest prompt and answer together, at about 4 characters per token. At Fireworks and Tinker a longer row stops the training before it starts.

## Settings for mcp__training__rl and mcp__training__opd

In every step the model answers prompts_per_step prompts, each samples times, and learns from its own answers. In rl an answer earns 1 when it is the one in the answer column, where case, quotes and a full stop at the end do not matter, and else 0. That fits rows with one short right answer. With graders it earns their points, from 0 to 1, which also fits free text and answers that can be partly right. In opd a teacher grades every token of the answer, and the answer column is not used.

- **max_tokens**: room for the whole answer. The Inkling models always think first: even a one-word answer can take several hundred tokens. An answer that is cut off counts as wrong in rl.
- **seq_len**: above the longest prompt and max_tokens together.
- **samples**: 4 or more. In rl a prompt teaches nothing when all its answers are right or all are wrong, so a task the model never or always solves does not train.
- **graders** (rl): graders that somebody tried on good and bad texts (try_graders). Practice finds every gap in a grader: what gets points without being good is what the model learns to write. So read some answers of the trained model, and do not trust the reward alone. Points that hardly differ between the answers to one prompt teach little. The answers go to whoever grades them, in every step, and PTA has to stay open.
- **prompts_per_step**: 8.
- **learning_rate**: 1e-4. The cookbooks of both providers take 1e-5 to 4e-5 with far more answers in a step.
- **teacher_model** (opd): the base model itself together with a teacher_prompt. The untrained model then grades, and reads teacher_prompt in place of the system prompt. Another model as the teacher has to be of the same family. At Fireworks a free model cannot be the teacher of another model.

## Settings for mcp__training__rejection_sampling

The untrained model answers every prompt samples times, all before the first step. Exact copies and answers that were cut off are left out, all other good ones are kept, and the steps are those of sft. read_training shows under answers how many were good, and how many prompts have one.

- **samples**: 4, or 8 when few answers are good. **max_tokens** and **seq_len** as for rl.
- **graders** and **threshold**: take graders that somebody tried on good and bad texts, and a threshold between the points of the two. The answers go to whoever grades them: a model on the web, or on this computer a script or a decision model, and then nobody else reads them.
- **max_steps** = good answers / batch_size x passes. How many are good is not known before: expect rows x samples x the success of the model on the benchmark, and fewer when answers are short, because then many are copies.
- **learning_rate** and **batch_size** as for sft.

## Settings for mcp__training__agent_rl

In every step the model works on tasks_per_step tasks, samples times each. It works as it does when score_models measures it: it writes one bash script per answer and sees what it prints, in a container on this computer. A try earns the reward of the task's tests, and the model learns from the tries that went better than the others at the same task. This computer needs Harbor and Docker.

- **dataset**: Harbor tasks that passed check_task. A task that the model always or never solves teaches nothing, so choose tasks that it solves some of the time. The first steps show it: a mean reward near 0 or near 1 means too hard or too easy.
- **samples**: 4.
- **tasks_per_step**: 3. Four containers run at a time.
- **max_turns**: the answers the model gets in one try. Small tasks take 3 or 4.
- **max_tokens**: for one answer, thoughts included. 512 for small tasks. An answer that is cut off, or that calls a tool of the model's own instead of writing a bash block, ends the try at once.
- **seq_len**: the longest conversation of a try. 4096 for small tasks. A try that reaches it ends and is judged as it stands.
- **learning_rate**: 1e-4.
- The time a task gives its agent counts here too. A try that runs out of it is judged by what it left.
- What the model said in each try stays in the folder of the training, under jobs, as conversation.json.

## Going on from an earlier model (continue_from)

- The earlier model has to be of the same provider and base model. The size of the add-on stays.
- Tinker: every model trained there from here, for as long as it is not deleted there.
- Fireworks: for 30 days after its training. Older models lack what it takes, and PTA says so.
- Together: every finished job.

## Limits to tell the person

- At Fireworks and Tinker the training is led from this computer. When it sleeps or stops, the training may be lost.
- In agent_rl the tasks run in Docker on this computer, four containers at a time. What the tasks say and what their commands print goes to the provider.
- A free model at Fireworks waits in a queue at every call. A step can take several minutes, longest in rl and opd, and at times there is no free place at all.
- The test rows are answered before and after the training at Fireworks and Tinker. At Together nothing is measured.
- The trained model stays with the provider. One at Tinker or Fireworks can be asked under Try it, and measured with score_models like the others. Both send the questions or rows to the provider. One at Fireworks works for 30 days after the training. One at Together cannot be asked from here yet.
