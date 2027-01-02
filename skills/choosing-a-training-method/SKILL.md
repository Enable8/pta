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
| Benchmark | table with a short list of answers, at most 20 | free text: a table of prompts and graders: code, a decision model or an LLM that gives each text points. Work in steps: Harbor tasks that code can check |
| Training data | tagged rows (table) | Harbor tasks, or a table of good answers |
| Existing models to measure | decision models and LLMs | LLMs |

- A goal with both parts is two models. Start with the decision, which is easier to measure.
- Pulling a value out of a text, such as an amount or a name, has no fixed list. Take an LLM.
- On this Mac a decision model itself can be trained (Kev). It stays one: it picks an answer of the list and says how likely each is. At the providers, what is trained for a decision is a small LLM that learned to say only the answers of the list, and it gives no probability. Say so when the person needs one.

## Whether to train at all

- The benchmark answers this. Measure ready-made models with a good prompt, and compare only with the best prompt. The prompt alone can move the same untrained model from mostly wrong to mostly right.
- Do not train below 50 examples, when the task changes every week, or when nobody can say what the right answer is.
- Good reasons to train: many requests, speed, or data that has to stay private.

## Examples or practice

| | Examples (SFT) | Practice tasks (RL) |
| --- | --- | --- |
| Dataset | table | harbor, or a table with one short right answer in each row or with graders |
| Choose it when | the data holds the right answers | the result can be checked by code, but the way to it differs |
| Typical | sorting, extracting, answering in the house style | agents that use tools over several steps |
| Needs | 100 rows or more, better 500 to 2,000 | tasks that a base model solves sometimes, not never and not always |

From here, examples train with sft, and practice comes in two forms. rl takes a table whose answer column holds the one right answer, or a table of prompts and graders that give each answer points, on this Mac, at Tinker or at Fireworks. agent_rl takes Harbor tasks: the model works on each task several times in a container, one script at a time, and tries that earn more from the tests of the task become more likely. It runs on this Mac, at Tinker or at Fireworks, always with the containers in Docker on this computer. Every task must have passed its check, and the tasks of the benchmark are not practised on. opd is neither: the model learns to choose its words as a teacher model would.

rejection_sampling stands between the two. The model answers every prompt several times before the training, the good answers are kept, and it learns from them as from examples. Good is what equals the answer column, or what the graders of the project give enough points. Choose it when

- there are prompts but few or no good answers, and graders that were tried on texts of known quality, or
- there is one right answer, and the model should learn from its own way to it, and
- the model is right some of the time. Never right leaves nothing to learn from, and always right teaches nothing new.

It makes the model do reliably what it can already do sometimes. It does not teach what the model never gets right: for that it needs examples.

When both would work, choose examples. When there are few examples and a good check, choose practice. The two combine well: examples first, then practice.

## Go on or start anew

With continue_from a training goes on from the weights of a finished model and makes a new one. The earlier model stays as it is.

- **Go on** when the model does its job and there are new or corrected rows, or to practise (rl, agent_rl) after examples (sft).
- **Start anew** when the job, the base model or the place changes, or when many of the earlier rows were wrong: a model does not forget them by itself.
- A model that learns only new rows can lose what it knew. Mix in earlier rows, and keep test rows of the earlier kind.
- No row or task of the test may be one that the model or a model before it learned from. PTA refuses that. Then take other test rows, or start anew.
- The first measurement is that of the model it goes on from, not of the untrained one.
- Only the weights come along. The optimizer starts anew, so the first steps can undo some of what the model knew. Take a lower learning rate than for a new training.

## Say what is known

Give the share of right answers of each model side by side. Which one to use is for the person to decide.
