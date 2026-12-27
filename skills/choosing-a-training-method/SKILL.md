---
name: Choosing a training method
description: When to train at all, and when to choose examples (SFT) or practice tasks (RL)
---
## Whether to train at all

- Try a good prompt on a ready-made model first, and compare only with the best prompt. In one of our own trials the same untrained model got between 23 and 91 of 155 cases right, depending only on the prompt.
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

When both would work, choose examples. When there are few examples and a good check, choose practice. The two combine well: examples first, then practice.

## The two demos people ask about

- **Is this commit malicious?** One answer from a short list, so a table with SFT. The difficulty is finding enough real malicious commits, not the training.
- **An agent for recipe ideas.** Several steps and no single right answer, so Harbor tasks that check what can be checked: allergens, stock, cost.

## Say what is known

Give the price and the share of right answers side by side. Whether a cheaper model with fewer right answers is worth it is for the person to decide.
