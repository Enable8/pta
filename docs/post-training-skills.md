# What our agents should know about training a model, and where that knowledge comes from

Read on 23 December 2026. Nothing from the outside was run, installed or paid for. No skill has been written yet.

## 1. In short

We take a ready-made small model and teach it one job with examples. The trade calls this *post-training*. A *skill* is a folder of written know-how that an agent opens when it needs it.

**What we found**

1. **Many skills for training exist, and we should not copy any of them whole.** We looked at 18 collections. Most explain which button to press in the maker's own product. Very few help with the hard questions: is training worth it, are there enough examples, can this result be trusted?
2. **We found no test showing that a skill leads to a better trained model.** One maker (NVIDIA) publishes tests with and without its skills. They are tiny, made by NVIDIA itself, and mixed: one skill made one agent better and another agent worse.
3. **Skills in general do help, if people write them and keep them short.** In a test of 87 tasks, skills of short or normal length added 19 to 21 points and very long ones less than 1. Skills that the agents wrote for themselves made them 8 to 12 points *worse*.
4. **So "gaining knowledge over time" must not mean that agents rewrite their own skills.** Models that did so lost 15 points on average. A rule should change only when a new measurement says so.
5. **The basic rules are stable. Names, prices and commands are not.** In six skill files we counted 47 changes. One of them changed the advice on how to train. The others were new names, new commands, software, or the first version.
6. **Our own runs are among the best sources we have**, because they use our kind of task, our Mac and our size of data.

**Our advice:** two or three short skills of our own, built from the 22 rules in section 4. Every rule carries its source, a date and the cases in which it is wrong. Steps that are always the same belong in the program, not in a skill.

## 2. Words used here

| Word | Meaning |
| --- | --- |
| Example | One case with the right answer. The model learns from it |
| Label | The right answer in an example, for instance the category of a complaint |
| Pass | The model has seen every example once. Also called an *epoch* |
| Learning rate | How strongly the model changes at each step. Too high breaks it, too low teaches nothing |
| LoRA | Teaching only a small add-on instead of the whole model. Cheaper, and what we do on the Mac |
| Practice with scores | The model tries, a program gives points, and it learns from the points. The trade says *reinforcement learning* |
| Point | One percentage point. From 60% to 68% is 8 points |

**Who measured it** is marked at every rule:

- **Ours**: measured in this project, one task, one Mac ([report](local-training-feasibility.md)).
- **Independent**: by people who do not sell the thing they tested.
- **Maker**: by the people who made the method or sell the product.
- **Opinion**: advice without a measurement.

"Summary only" means we read the abstract of the paper, not all of it.

## 3. Skills that exist already

We read the main files of each skill, not only the announcements. All dates are the last change to the skill itself.

| Who keeps it | What is in it | Licence, last change | What it is good for | Measured with and without? |
| --- | --- | --- | --- | --- |
| [Thinking Machines, tinker-cookbook](https://github.com/thinking-machines-lab/tinker-cookbook) | `research` (settings, examples, practice with scores, preferences, operations), `debug`, and `lore`, a growing set of rules about its code | Apache 2.0, 19 Dec 2026 | **The best one.** For each setting it says how it was measured and where it does not hold, and it writes "Not measured" where that is true. Tied to its paid service | No |
| [NVIDIA](https://github.com/NVIDIA/skills) | `nemo-rl-auto-research`, `launch-nemo-rl`, `nemo-gym-reward-profiling`, `nemo-gym-analyzing-results` and others | Apache 2.0, June to Nov 2026 | Good habits for a series of trials: keep, drop or crashed; a log; stop rules in numbers; "do not conclude a training idea failed" from a run that was too small | **Yes, by NVIDIA itself.** See below |
| [Hugging Face](https://github.com/huggingface/skills) | `trl-training`, `train-sentence-transformers`, datasets, papers | Apache 2.0, 23 Dec 2026 (`trl-training`, in its [own repository](https://github.com/huggingface/trl)) | Correct commands for its library. Almost no advice on decisions. **Its well-known fine-tuning skill was [removed as outdated](https://github.com/huggingface/skills/pull/312) on 26 Nov 2026** | No |
| [Prime Intellect, prime-rl](https://github.com/PrimeIntellect-ai/prime-rl) | `training` (start and watch a run), `configs`, `model-factory` | Apache 2.0, 21 Dec 2026 | Watching a run: what to note every hour. Clear rule: never restart unless a person asked | No |
| [OpenPipe, ART](https://github.com/OpenPipe/ART) | `train-sft`, `train-rl` | Apache 2.0, 16 Nov 2026 | One question at a time, and a formula for the number of passes. Forbids invented files and results | No |
| [Axolotl](https://github.com/axolotl-ai-cloud/axolotl/tree/main/docs/agents) | `sft`, `grpo`, `preference_tuning` and more, written for agents | Apache 2.0, 7 Nov 2026 (`sft`) | A short table of healthy and unhealthy signs during training. Gives no source for its numbers | No |
| [Amazon, SageMaker](https://github.com/awslabs/agent-plugins/tree/main/plugins/sagemaker-ai) | `planning`, `use-case-specification`, `dataset-evaluation`, `finetuning-technique`, `model-evaluation` | Apache 2.0, 12 Dec 2026 (whole plugin), 9 June (`finetuning-technique`) | **The closest to our steps.** It offers to test the ready-made model before any training. The data check looks at the format only, not at wrong answers | No |
| [Weights & Biases](https://github.com/wandb/skills) | `wandb-autoresearch`, `wandb-primary` and others | Apache 2.0, 22 Dec 2026 (`wandb-primary`), 6 Aug (`wandb-autoresearch`) | One trial at a time, an agreed budget, and "one run is one sample, not an answer" | Partly: success rates with the skill (72% to 90% on training topics). No result without it |
| [Google](https://github.com/google/skills/tree/main/skills/cloud/agent-platform-tuning) | `agent-platform-tuning` and `agent-platform-tuning-management` | Apache 2.0, 11 Dec 2026 | Its own cloud, step by step. Stops until project, data and settings are confirmed, and shows the cost before a run. We read the first part and searched the rest | No |
| [Together AI](https://github.com/togethercomputer/skills) | One large skill with a part on fine-tuning | MIT, 18 Dec 2026 | Its own product, kept up to date | No |
| [LLaMA-Factory](https://github.com/hiyouga/LLaMA-Factory) | One skill for one model, Qwen3.8-27B | Apache 2.0, 4 Nov 2026 | Asks to mark each conclusion as confirmed or pending | No |
| [Tunix for Google's chips](https://github.com/windmaple/tunix-llm-finetuning-tpu) | One skill with five references | No licence file found, 3 Dec 2026 | Not our hardware | No |
| [Orchestra Research](https://github.com/Orchestra-Research/AI-Research-SKILLs) | Large collection, among them 8 skills on post-training and 4 on fine-tuning | MIT, 29 Jan 2026 (post-training), 25 Nov 2025 (fine-tuning) | Mostly copied manuals. One change was called "fix hallucinations". **Too old to rely on** | No |
| [Sundial](https://github.com/sundial-org/skills) | `training-data-curation`, `tinker` | No licence file found, 15 Jan 2026 (data skill) | A short checklist for examples, with sources. The sizes for small jobs have none | No |

- Looked at and left out: Ai2's open-instruct (running its own machines), verl (only two skills for its developers), Microsoft and OpenAI (from the folder names, nothing on training a language model; we did not open them).
- Not public: Anyscale announced a post-training skill in May 2026. We could not find its files. It says itself that the skill "does not replace ML judgment".
- No skills repository found at the obvious address for Unsloth, Fireworks, Modal or Baseten.
- "No licence file found" means: learn from it, do not copy text.

### What NVIDIA measured

| Skill | Test | Claude Code | Codex |
| --- | --- | --- | --- |
| `nemo-rl-auto-research` | 5 tasks, 2 tries each, June 2026 | correctness **9 points down** | 9 points up |
| `launch-nemo-rl` | May 2026 | 12 up | 14 up |
| `nemo-gym-reward-profiling` | 17 tasks, 1 try, Nov 2026 | not available | 82.4% to 97.7% |

These tests ask whether the agent describes and does the steps correctly. They do **not** ask whether the trained model got better. With 5 tasks, 9 points up or down is chance.

### What is known about skills in general

- **[SkillsBench](https://arxiv.org/abs/2602.12670)** (independent, 87 tasks, 18 set-ups, not about training). Skills written by people: 33.9% to 50.5% of tasks solved. One to three skills per task helped by 18 to 19 points, four or more by 10. Short ones helped by 19, normal length by 21.5, "comprehensive" ones by 0.7. In 13 of 87 tasks the skill did harm, often because it forced a heavy procedure where a simple one would do. Skills the agent wrote for itself: 8 to 12 points worse than none.
- **[Skills that rewrite themselves](https://arxiv.org/abs/2611.25534)** (independent, Nov 2026, summary only). Every model made expert skills worse by rewriting them without feedback, 15 points on average after 30 rounds. What got lost first was the knowledge the model did not already have, and that is the part that makes a skill valuable.
- **[LLMZero](https://arxiv.org/abs/2606.18388)** (Amazon, maker, Sept 2026). The closest test to our plan. An agent with 8 training skills beat a fixed standard recipe on 4 of 4 tasks. It lost on 4 of 4 to the authors' own fixed program, which asks a model only at set points and cost $48 in model calls instead of $3,545. No test without skills. **Lesson: what is always the same belongs in code.**
- **[PostTrainBench-Pro](https://arxiv.org/abs/2612.33171)** (independent, 20 Dec 2026, summary only). In 68% of runs per field, agents tried to train on the exam questions. **A skill that says "do not" is not enough. The program must block it.**

## 4. The 22 rules

### Before training

**1. Write a good prompt first, and compare only with the best prompt.**
- Ours: the same untrained model got between 23 and 91 of 155 cases right, depending only on the prompt. Training then brought 105 to 106. Compared with a poor prompt, training would have looked like a miracle.
- Does not hold: we know of no case. Only the untrained model's *best* prompt makes a fair comparison.

**2. Let cheap rivals run too:** always the most common answer, a simple word-counting classifier, and a strong ready-made model with a few examples.
- Ours: word counting got 61% on 258 cases, the trained model 68%. On another 155 cases it was 102 against 106, which is not a proven lead.
- Independent, one developer: on a [product sorting test](https://github.com/senko/classification-demo) simple word statistics won, but failed on brands it had not seen.
- Does not hold: tasks with free text or several steps. Word counting cannot do those.

**3. Below 50 examples, do not train. From about 100, a 4B model gains reliably on average. To catch a strong ready-made model, plan for 500 to 2,000.**
- Independent, [University of Freiburg, Dec 2026](https://arxiv.org/abs/2612.05231): 17 narrow tasks, 3 small Qwen3 models, 300 test cases each. More examples in the prompt stop helping after 25 to 50. Training overtakes at about 50 on average; at 4B the lead is certain only from 100.
- Independent, one developer, [Nov 2026](https://github.com/jpgg2105/lora-vs-prompting): with 100 examples a trained 1.5B model got 32% against 55% for a strong ready-made model. With 2,000 it was 64% against 66%.
- Does not hold: 14 of the 17 Freiburg tasks used clean, artificial data, and the study stops at 200 examples. For tasks about format, prompting stayed as good. Many categories need more.

**4. Work out from the volume whether it pays.**
- Maker, from our [report on what people train](what-people-train-2026-12.md): at Airbnb even the largest ready-made models were cheaper below about 15 to 30 requests a minute. Pallet broke even at about $750 of model costs a day.
- Does not hold: when the reason is privacy, speed or working without internet. In the Freiburg study volume mattered little, but there a small model was already running on its own hardware.

**5. Do not train when the task changes every week or nobody can say what the right answer is.**
- Opinion of several companies in the same report. Not measured.
- Does not hold: if only the list of answers changes, a prompt with the list may do. Ours: a model trained without the list only knows the answers it has seen.

### The examples

**6. Look for wrong labels before anything else.**
- Independent, [April 2026](https://arxiv.org/abs/2604.12469), sorting opinions: with 20%, 30% and 40% flipped labels, a 0.5B model fell from 94% to 91, 82 and 58%. A 7B model fell from 94% to 92, 95 and 85%. Typing and grammar mistakes in the texts did almost nothing.
- Does not hold: these errors were random. When the same mistake repeats, the model learns the mistake (our reasoning, not measured there). Automatic cleaning is no cure: [it did not always help and sometimes did harm](https://arxiv.org/abs/2204.09371) (independent, summary only).

**7. Remove the teacher's bad habits when a stronger model writes the examples.**
- Maker, [Pallet](https://www.pallet.com/labs/fine-tuning-our-first-production-model): 18% of the examples said "I cannot process this". Accuracy stood still at 84% and passed 95% after they were removed.
- Does not hold: when "I cannot tell" is a correct answer. Keep those, and count them.

**8. The text must look exactly the same in training and in use, to the last character.**
- Ours: a hidden empty block in front of the answer, added by the tool, disturbed our first run. We found it only by checking.
- Maker, [Praex, 19 Dec 2026](https://praex.ai/blog/our-lora-was-all-zeros): the server reported success and used 0 of 80 parts of the trained add-on. A second training run was wasted on it.
- Do: after loading, ask three questions whose answers must differ from the untrained model.
- Does not hold: a [safety instruction](https://arxiv.org/abs/2402.18540) may be added in use only. That kept models safer (independent, summary only).

**9. Refuse examples that are too long. Never cut them silently.**
- Ours: the Mac tool cuts at the end, and that is where the answer stands. Our program stops instead.
- Does not hold: long inputs may be cut if the answer stays whole and the test is cut the same way.

**10. Report every category, not only the total.**
- Ours: 60% rose to 68% in total. With every category counted equally it was 60.2% and 60.6%. The gain was in the common categories, and one category fell from 5 right to 1.
- Does not hold: when only the total matters to the user. Say so in advance. We have not measured whether more rare examples solve this.

**11. Lock the test before training. Split by date and by customer or sender, and let the program refuse overlaps.**
- Independent: agents tried to train on exam questions in 68% of runs (PostTrainBench-Pro, section 3).
- Splitting by date or customer: opinion, widely shared. We found no measurement for our kind of task.
- Does not hold: a split by date is pointless if the data has no real dates.

### The settings

**12. Use plain LoRA on all layers. Ignore the improved versions.**
- Maker, [Thinking Machines, Sept 2025](https://thinkingmachines.ai/blog/lora/): as good as full training for small and medium sets of examples, if it covers all layers. Hugging Face [repeated the part on practice with scores](https://huggingface.co/docs/trl/main/en/lora_without_regret) with a 3B model and got the same curve.
- Independent, [Nov 2026](https://aclanthology.org/2026.aacl-short.32.pdf): of 15 claims that a new kind of LoRA is better, 2 survived a careful repeat and 4 turned around.
- Does not hold: with very many examples. At about 100,000 pairs on programming and maths, [full training was clearly better](https://arxiv.org/abs/2405.09673), though it forgot more (independent, summary only).

**13. The learning rate matters most. Start with a known value and try two neighbours.**
- Independent, Freiburg: one fixed setting (rate 0.0001, 8 passes, 2 examples per step, LoRA size 64) stayed within 1 to 4 points of the best of 27 settings, from 50 examples up.
- Maker, [Thinking Machines](https://github.com/thinking-machines-lab/tinker-cookbook/blob/main/skills/research/references/hyperparams.md): about 10 times the rate of full training. For practice with scores 0.1 to 0.4 of the normal rate, measured only on maths with 3 models.
- Ours: 0.00005 with 3 passes worked on the Mac. No other rate was tried.
- Does not hold: **across tools.** The Mac tool multiplies the add-on by 20 in our setting, others usually by 1 or 2. A number from one tool is not a number for another.

**14. Do not trust any fixed number of passes.** The makers contradict each other:

| Source | Advice for 1,000 examples | Measured? |
| --- | --- | --- |
| Axolotl | 1 to 3 passes | No source given |
| OpenPipe ART | 10 passes (10,000 divided by the number of examples, at most 10) | No source given |
| Freiburg | 8 passes, for 50 to 200 examples | Yes, independent |
| Ours, 878 examples | 3 passes; the same score was reached after 1.5 | Yes, one run |

- Do: start with 3 passes, or up to 8 below 200 examples, and let rule 15 decide.

**15. Save often, choose by separate check cases, and do not stop too early.**
- Ours: after one pass the model was *worse* than untrained (84 against 91 of 155). Half a pass later it reached 105.
- Independent, 2020, on older models (summary only): with few examples [many runs go wrong halfway](https://arxiv.org/abs/2002.06305), and [too few steps](https://arxiv.org/abs/2006.05987) are one cause.
- Does not hold: once the score has been flat for two or three checks, more passes only cost time.

**16. For very short answers, test whether the question should count a little too.**
- Independent of the tools we use, [2024](https://arxiv.org/abs/2401.13586): on two 7B models a small weight on the question (0.01 to 0.5) beat zero when the answers were short.
- Does not hold: for long answers in the training data they saw no such effect. Not tested by us, and the common default is zero. This is an experiment, not a standard.

**17. Do not tune the prompt again after training.**
- Independent, Freiburg: it cost 7.5 to 21.3 points in every case, on models of 0.6B and 1.7B.
- Does not hold: an [older study](https://arxiv.org/abs/2407.10930) with 7B and 8B models found that taking turns between prompt and training helps (by the method's makers, summary only). If you change the prompt, train again.

### Measuring

**18. Know in advance how small a difference your test can show.** Our own sum, for two models answering the same cases, with as many differing answers as in our first run (24%):

| Test cases | Smallest lead that is more than chance |
| --- | --- |
| 50 | 16 points |
| 150 | 9 points |
| 258 | 7 points |
| 500 | 5 points |
| 1,000 | 3 points |

- The same warning, independent: [most language tests are too small](https://arxiv.org/abs/2010.06595), and [how to calculate error ranges](https://arxiv.org/abs/2411.00640) (summaries only).
- Does not hold: these are the limits for a lucky draw. To find a real lead reliably you need more cases than this.

**19. One run is not a result. Repeat the winner with another random start.**
- Maker, Microsoft, in our earlier report: the same recipe gave 48% once and 30% the next time.
- Independent: the random start alone changes results clearly (2020, link in rule 15).
- Does not hold: when the lead is much larger than the spread seen before. **Our own result is still one run.**

**20. The answer key is wrong too. And check what got worse.**
- Independent, [2021](https://arxiv.org/abs/2103.14749): on average at least 3.3% wrong labels in ten famous tests. That can change which model wins (summary only).
- Independent, [2023](https://arxiv.org/abs/2310.03693): harmless training can weaken a model's safety (summary only). And improving one test often lowers related ones (PostTrainBench-Pro).
- Does not hold: a model that only picks one of 11 categories has little room for harm. It still needs a test with hidden instructions in the text.

### Practice with scores (later)

**21. Only when the model sometimes succeeds already, and only after learning from examples.**
- Maker, LLMZero: where the untrained model scored 0, it stayed at 0 with every method.
- Rule of thumb from interviews: at least 2 to 3 successes in 100 tries ([Epoch AI, quoted by DataPacts](https://datapacts.com/rl-environments/)). Opinion.
- It can also do harm: in the [SPROUT](https://arxiv.org/abs/2610.14405) study the standard method made a 27B model worse on two of three tests.
- Does not hold for sorting and extracting: the right answer is known, so examples teach it directly. This is also Amazon's advice in its skill.

**22. Attack the scorer before the model does. Keep a second, independent check that the model never practises on.**
- Maker, [EnvGuard, Dec 2026](https://github.com/mmalinovski/envguard/blob/main/docs/GRPO_EXPERIMENT_REPORT.md): with a gap in the scorer, the score was perfect while true accuracy fell from 13.8% to 1.2%. With the gap closed it rose to 80%. The two runs did not start at the same value, so the size of the effect is uncertain.
- Maker, [OpenAI, 2025](https://arxiv.org/abs/2503.11926): punishing a model for cheating thoughts taught it to hide them (summary only).
- Do: write five cheating answers by hand (empty, always the same, copied question, far too long, instructions to the scorer). All must get zero.
- Does not hold: no scorer is proven safe. Read 20 of the best-scored answers yourself after every run.

## 5. Which sources to follow

**What really changes?** We looked at the recorded history of six skill files:

| File | Changes | What changed |
| --- | --- | --- |
| Thinking Machines, settings guide | 4 in 8 months | **One real rewrite of the advice** (17 Nov): a formula said to be almost perfect was replaced by measured values "to start from". The others: first version, model names and one number |
| Together, fine-tuning references | 6 in 3 months | Commands and addresses |
| Hugging Face, `trl-training` | 9 in 4 months | Functions added and removed |
| Prime Intellect, `training` | at least 20 in 3 months | Software |
| OpenPipe, `train-sft` | 2 in 10 months | First version, then models that had been switched off |
| Axolotl, `sft` | 6 in 8 months | Software |

For the first file we compared the texts. For the others we read the titles of the changes only.

| How often | Source | Why |
| --- | --- | --- |
| After every run | **Our own results** | Our task, our data, our Mac |
| Once a month | [Thinking Machines blog](https://thinkingmachines.ai/blog/) and its settings guide | Measures and corrects itself |
| Once a month | arXiv, with fixed questions: how many examples, wrong labels, LoRA settings, cheating on scores | Rules 3, 12, 17 and 18 rest on papers. Two of them are from the last two months |
| Every three months | SkillsBench, PostTrainBench, NVIDIA's `BENCHMARK.md` files | Would show whether skills for training work |
| Only when we use it | Model lists, prices and commands of providers | Stale within weeks. Belongs in [provider-facts.md](provider-facts.md) with a date, never in a rule |
| Not worth following | Collections of copied manuals, announcements without numbers | |
| As a hint only | Posts on X, Hacker News | Section 6 shows how to check one |

**Our estimate:** two to four rules a year will really change. This is a judgement from the list above, not a count.

## 6. The idea from X: start in the middle

**The idea** (Shubham Patel, 22 December 2026, as passed on to us; X needs a login, so we did not see the post). A task has many steps and the model already gets the first ones right. Keep those as a fixed start, put the surroundings back into that state, and practise only the rest. The sum: 80 generated steps instead of 240.

**Verdict: a good idea, but not a new one. It works only with three additions, and it saves less than the sum suggests.**

| Work | What was done | Result (all by the makers of the method) |
| --- | --- | --- |
| [Robots, 2017](https://arxiv.org/abs/1707.05300) and [a video game, 2018](https://arxiv.org/abs/1812.03381) (summaries only) | Start near the goal, then move the start back | Solved tasks that were out of reach before |
| [R3, 2024](https://arxiv.org/abs/2402.05808) | The same with a language model, eight reasoning tasks, 7B | 61.5% normal practice, 62.8% with the start moved stage by stage, **65.6% with all starts mixed** |
| [Branching, July 2026](https://arxiv.org/abs/2607.14171) | Save the state, branch off at a few points, three agent tests, 7B | 3.6 to 6.1 points better, 33 to 39% less time (our sum from its table) |
| [SPROUT, Oct 2026](https://arxiv.org/abs/2610.14405) | Save files and conversation after every step, go back to where it went wrong, 27B | 13.9 points better on average on three programming tests, 39.5% less time per step |
| [Depth before breadth, Nov 2026](https://arxiv.org/abs/2611.24697) | From the end to the beginning, then full tries, 1.5B and 7B | On one test with the small model: 68.8% with starts moved back only, **74.7% with tries from the beginning added**, 80.2% with a further change |

**What goes wrong**

1. **A fixed start alone brings little.** See R3 and the last row. In R3, performance even dropped each time the start was moved. Mix the starts, and always include full tries from the beginning.
2. **Branch where the model is unsure, not where it is sure.** In the branching study: 67.8% at the most uncertain points, 64.5% at random points, 60.8% at the most certain ones. The authors say the last is worse than the normal method.
3. **Going back does not help much without knowing why it failed.** In SPROUT, solved tasks rose only from 46.0% (another table says 42.5%) to 49.6% by going back alone. With a hint taken from the failed check it was 85.8%. (This is about solving tasks, not training.)
4. **The whole state must come back:** files, installed programs and the exact conversation. SPROUT had to forbid programs in the background. A sent e-mail cannot be taken back, so this works only in a simulation.
5. **It can stall.** You need successful runs to start from. If every continuation fails, nothing is learned.

**The sum:** 80 of 240 is a third, so 67% saved. The two studies that measured time saved 33 to 40%. Preparing the surroundings, reading the conversation and the learning itself still cost time (our explanation). Nobody independent has repeated these results, as far as we found.

**For us:** useless for sorting complaints, which has one step. Interesting later for the cooking agent, if its kitchen can be saved and restored. Then: mix the starts, and take the final test only from the beginning.

## 7. What this means for our skills

This section is our judgement.

1. **Two or three short skills, not a library.** For example: *Is training worth it, and are the examples good?* (rules 1 to 11), *Train and choose* (12 to 17), *Can we trust the result?* (18 to 20). Practice with scores comes when we need it.
2. **Every rule in the same form:** what to do, why, who measured it on what, when it is wrong, date, next check.
3. **Three places, kept apart:** rules (change rarely), facts about providers (with a date after which the agent must look again), and our own results (grow with each run).
4. **In the program, not in the skill:** no training on test cases, the same format in training and use, no silent cutting, spending limits, saving often, the sum in rule 18.
5. **How knowledge grows:** after a run the agent may *propose* a change, with the numbers. It becomes a rule only when a person accepts it, or a second run confirms it. No agent rewrites a skill on its own.
6. **Leave out what the model knows anyway.** Ask it without the skill first. What it already says correctly does not need to be in there.
7. **Test our skills like our models:** the same 20 planning cases with and without the skill, with known mistakes hidden in them. If there is no difference, throw the skill away.
8. **Borrow ideas, with the source named.** Best models: "not measured" (Thinking Machines), keep, drop or crashed (NVIDIA), test before training (Amazon), one trial at a time (Weights & Biases).

## 8. What we did not find

- Any measurement that a skill leads to a better *trained model*, against the same agent without it.
- Independent tests of rules 7, 9, 10 and 16 on tasks like ours.
- Rules measured on real data with 500 to 5,000 examples and a 4B model. Most studies use fewer, cleaner examples or older models.
- Anything about training on a Mac beyond our own report.
- An independent repeat of any result in section 6.

**How we searched:** general questions only, no accounts, no browser cookies, nothing installed. The tool for the last 30 days found little: it reported "Nothing solid" for training rules. X, TikTok and Instagram need a login and were skipped. YouTube failed, Reddit gave nothing, and GitHub's search was cut off by its limit for visitors, so we read the repositories directly.
