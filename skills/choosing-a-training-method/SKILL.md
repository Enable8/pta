---
name: Choosing a training method
description: Whether a goal needs a decision model or an LLM, when to train at all, and when to choose examples (SFT) or practice tasks (RL)
---
## Decision model or LLM

Ask what comes out. If you can write down all possible answers before you see a case, it is a decision. If the answer has to be written, or takes several steps with tools, it is an LLM.

| | Decision model | LLM |
| --- | --- | --- |
| Gives | one answer of a fixed list | text, or work done with tools |
| Typical | sort, route, approve, flag, yes or no | reply, draft, research, plan |
| Benchmark | table with a short list of answers, at most 20 | free text: a table of prompts and a grader, which is a decision model that answers questions about each text. Work in steps: Harbor tasks that code can check |
| Training data | tagged rows (table) | Harbor tasks, or a table of good answers |
| Existing models to measure | decision models and LLMs | LLMs |

- A goal with both parts is two models. Start with the decision, which is easier to measure and cheaper.
- Pulling a value out of a text, such as an amount or a name, has no fixed list. Take an LLM.
- What is trained from here for a decision is a small LLM that learned to say only the answers of the list. It gives no probability, as the ready decision models do. Say so when the person needs one.

## Whether to train at all

- The benchmark answers this. Measure ready-made models with a good prompt, and compare only with the best prompt. In one of our own trials the same untrained model got between 23 and 91 of 155 cases right, depending only on the prompt.
- Do not train below 50 examples, when the task changes every week, or when nobody can say what the right answer is.
- Good reasons to train: many requests, cost per request, speed, or data that may not leave the company.

## Examples or practice

| | Examples (SFT) | Practice tasks (RL) |
| --- | --- | --- |
| Dataset | table | harbor |
| Choose it when | the records hold the right answers | the result can be checked by code, but the way to it differs |
| Typical | sorting, extracting, answering in the house style | agents that use tools over several steps |
| Needs | 100 rows or more, better 500 to 2,000 | tasks that a base model solves sometimes, not never and not always |
| Cost | lower | higher, and harder to get right |

From here, examples train with sft, and practice comes in two forms. rl takes a table whose answer column holds the one right answer. agent_rl takes Harbor tasks: the model works on each task several times in a container, one script at a time, and tries that earn more from the tests of the task become more likely. It runs at Tinker or Fireworks with the containers in Docker on this computer, every task must have passed its check, and the tasks of the benchmark are not practised on. opd is neither: the model learns to choose its words as a teacher model would.

When both would work, choose examples. When there are few examples and a good check, choose practice. The two combine well: examples first, then practice.

## The two demos people ask about

- **Is this commit malicious?** One answer from a short list, so a table with SFT. The difficulty is finding enough real malicious commits, not the training.
- **An agent for recipe ideas.** Several steps and no single right answer, so Harbor tasks that check what can be checked: allergens, stock, cost.

## Say what is known

Give the price and the share of right answers side by side. Whether a cheaper model with fewer right answers is worth it is for the person to decide.
