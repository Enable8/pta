# Applied Compute: how it works, and what it means for our design

Research date: 23 December 2026. Images: `refs/applied-compute/` (see its INDEX.md).

How to read the labels:

- **[P]** published by them or said by their staff in public, with the source.
- **[F]** seen or heard in their launch film. The film is an animation with sample data. It is evidence of structure and wording, not of a tested product.
- **[I]** our inference.

Short names for sources used often:

- **DE** = Data Engine post, 22 December 2026: https://www.appliedcompute.com/research/data-engine
- **Docs** = https://docs.appliedcompute.com
- **Terms** = https://www.appliedcompute.com/legals/terms-of-service
- **Cookbook** = their public example code, read on 23 December: https://github.com/Applied-Compute/ac2-cookbook
- **CEO interview** = Unsupervised Learning podcast: https://www.youtube.com/watch?v=QeiYSLBCwD4 (automatic captions)

Words used: a **seed** is an example or description that a run starts from. A **world** is the simulated system built from one seed. A **task** is one thing the model must do in a world. A **grader** scores an attempt. The **target model** is the one being trained. The **reference model** is a stronger one used as a check. A **trace** is the full record of one attempt.

## 1. The short version

1. The Data Engine turns a few recorded attempts, or a written description, into tested RL tasks. It builds the tool setup, the world, the tasks and the graders. [P, DE]
2. Its core idea is a two-model gate. The target model must mostly fail a task, and a stronger model must mostly pass it. [P, DE]
3. It only makes RL data. It does not find sources, choose a method, or build SFT data, as far as they publish. [I]
4. No published step lets a domain expert review a generated task or grader. Their experts take part through staff who sit with the customer. [I]
5. They say little about provenance, contamination, personal data or poisoned data. The terms put data quality and legality on the customer. (section 6)
6. Their customer already has a mature AI product, traces and usually an evaluation. Ours has a goal and expertise. That is the opening for us. [I]

## 2. The Data Engine

### 2.1 What it is

- [P, DE] "Today we are announcing Data Engine, the interface for creating RL data directly in AC2." AC2 is their training and serving platform.
- [P, DE] "With Data Engine, you just specify the types of tasks you want and a target difficulty, and the swarm of agents gets to work."
- [P, DE] Early access with design partners. No docs page exists for it (checked in the full docs export).
- [P, DE] Why they built it: they asked their own research team how much of the gain in delivered models came from high quality tasks. The average answer was 54.8%. This is a staff survey, not an experiment. They call making such tasks "an extremely laborious process".

### 2.2 What goes in

- [P, DE] Two kinds of seed: "tasks from production traces and tasks from descriptive seeds". Traces need no scores.
- [F] The user drops a folder: `seeds/` (a sub-folder for each world seed), `global_materials/` (shared with every generator), and `global_materials/TASK_BRIEF.md` (what kinds of tasks to make). Image 04.
- [F] Settings: dataset name, tasks per seed (6), seeds at once (10), stop after N tasks (60), target model, "Target passes at most 3 of 8 attempts", and a reference setting showing 1 of 4 attempts. Image 05.
- [F] "The best ones are the ones your model got wrong."
- [P, DE] For the React test there were no traces. The instruction named bad patterns the model falls into. The engine "starts from public Git repos and plants React bugs and anti-patterns in them" and "runs evals to find which bugs the model misses".

### 2.3 What comes out

[P, DE] The swarm builds four things, in their words:

1. "The harness for the model to run (e.g. when we don't have access to customer code)"
2. "Realistic environment(s) for the harness to operate in"
3. "The tasks the agent has to solve"
4. "Calibrated graders to determine the quality of the task"

Finished tasks land in a dataset as they are delivered [F].

### 2.4 The difficulty gate

[P, DE] Both models try each task 8 times.

| Experiment | Target model must pass | Reference model must pass |
|---|---|---|
| EnterpriseOps Gym (customer service, HR) | qwen3.6-35b-a3b: 1 to 5 of 8 | gpt-6.1-sol: at least 6 of 8 |
| tau2-bench retail | qwen3-4b: 1 to 7 of 8 | gpt-6-luna: at least 6 of 8, "as a check that the task is fair" |

- [P, DE] Scoring is all or nothing: "A rollout scores 1 only if every check passes." The checks look at the final state of the records and were "built entirely by the swarms without any guidance".
- [P, DE] The reason for the gate: "If the tasks are unfair, out of distribution, or hackable the model will not learn the right behavior. If the tasks are too easy or too hard the model might not learn at all."
- [I] The upper limit removes tasks the model can already do. The lower limit (at least 1 pass) gives RL something to reinforce. The reference model separates "hard" from "broken".
- [I] The gate has a blind spot. If both models share a wrong belief, or a grader is wrong in a way the stronger model satisfies, the task passes. Only a person who knows the field can catch that.
- [P] A separate post supports hard tasks: at a 10% success rate each success is "81 times more valuable" than a failure. https://www.appliedcompute.com/research/speeding-up-rl-with-high-leverage-samples

### 2.5 The life of a task

[F] Each task is a card with six steps (images 07 to 09):

| Step | Text on screen |
|---|---|
| Written | |
| Target eval | "The model the tasks are for tries it. Few passes means it's hard." |
| Review | |
| Reference eval | "A stronger model tries it, to show it can be done." |
| Panel review | |
| Delivered | |

- States: In evaluation, Revising, Delivered.
- 7 of 8 by the target: back to Revising, too easy.
- 0 of 8 by the target is not enough to reject. The task moves on to the reference model. With 0 of 4 there, Panel review turns amber and the task goes back.
- This differs from the published experiments, where the target had to pass at least once. [I]
- What Review and Panel review check, and whether a person is on the panel, is not explained anywhere.
- Rejected tasks are revised, not thrown away.

### 2.6 The agents

[F] The tree on screen (image 01), with agent counts:

```
Lead (1)      beside it: Reporter (1), Fixer (1)
  Monitor (10)
  World lead (10)
    World engineer (20)
    Tasks lead (10)
      Tasks engineer (20)
```

- [I] With 10 seeds at once, that is one monitor, one world lead, two world engineers, one tasks lead and two tasks engineers per world.
- [F] "Organized like a company, with team leads, engineers, and a job for everyone from day one, sharing a task board, and a team chat."
- [F] Coordination is a board of issues (Open, In progress, In review, Done) plus a channel. An engineer posts that an issue is ready and mentions the overseer. The overseer approves. The next issue is picked up. Images 02 and 03.
- [P, DE] The post does not list roles. No source says what Reporter and Fixer do, which models the agents use, or how a worker's failure is handled.
- [P, DE] A warning worth keeping: agents in swarms "can become less interpretable to people because they begin speaking in a form of shorthand".

### 2.7 Results

[P, DE]

| Test | Training tasks | Model | Before | After |
|---|---|---|---|---|
| EnterpriseOps Gym, 62 held-out tasks, 16 attempts each | 302, from 142 unscored attempts | qwen3.6-35b-a3b | 11.7% | 22.1% |
| tau2-bench retail, 40 test tasks | 107, from 74 seed tasks | qwen3-4b | 29.2% | 40.0% |
| ReactBench v1.2 | 268, no traces | Qwen3.8-27B | 28.7% | 36.9% |

They note that the ReactBench scores are not directly comparable to the official leaderboard, because they used another harness.

What is missing, and how far to trust this [I]:

- No comparison with training on the original benchmark tasks, so we cannot say generated tasks are as good as real ones.
- In the first two tests the seeds come from the training half of the same benchmark that supplies the test half. The test tasks are held out, but the business domain is the same. The result shows more practice in one domain, not transfer to a new one.
- No confidence intervals, cost, running time, or share of tasks rejected.

### 2.8 What a good generated task looks like

[P, DE, figures 2 and 5]

- **HR handover.** The request says one person takes over everything. A procedure document makes an exception for payroll. The untrained model never opens it. Grader message: "Child task HRT0002009 has the wrong owner".
- **Contract renewal.** The price is missing from the request. It sits in an older closed case, next to a withdrawn quote with another price. Grader message: "Renewal contract has incorrect contract_price".
- **React.** Two planted bugs that the request does not mention. Scored by behaviour tests and standard lint rules.

[I] The reusable recipe: a reasonable but incomplete request, the deciding fact in a system of record, a believable wrong answer beside it, and a check on the final records that names the wrong field in plain words.

### 2.9 Containment and oversight

- [P, DE] Runs in "a separate network-isolated VPC that blocks any internet access by the agents".
- [P, DE, figure 6, image 10] No API keys in sandboxes. Short-lived tokens. Swarms isolated from each other. A read-only package mirror. One outbound firewall with a list of allowed hosts. Every trace copied to AC2.
- [P, DE, figure 6] Two separate powers: monitor agents have a read-only view of every agent's work. An overseer can stop or restart any agent.
- [P, DE] Four levels of oversight: small classifiers on every response ("probes"), judges that read traces, judges beside the sandbox that can look inside it, and people through Slack "when a flagged action is sustained through the previous reviews".
- [P, DE] Planned, not shipped: limited access to approved websites, and freezing the sandbox the moment an action is flagged.
- [I] The person in this loop is a security reviewer, not a domain expert.
- [I] "No sensitive data can ever leave" needs care. Their docs describe gpt-6.1-sol as an OpenAI model, and the firewall lets model calls out. If the reference model is hosted elsewhere, task content reaches that host. The trust centre lists AWS, Modal, WandB and Anthropic as subprocessors, not OpenAI, so how that call is made is unclear. Our product should show which model sees which data.

## 3. How they choose a method

### 3.1 First: should you train at all?

- [P, CEO interview, 17:00] "You're still better off going and doing a bunch of context optimization and harness optimization" before training.
- [P] "If the best way to optimize against those evals isn't model training, then we won't do that." CEO, https://www.youtube.com/watch?v=QKNFBwsHo0s (08:00)
- [P, CEO interview, 08:00] The further the customer's data is from what base models have seen, the more likely training adds ability. Most customers train to improve price for performance.
- [P] Good candidates are high volume, high context or high consequence. https://www.youtube.com/watch?v=bz04kTQD9xI (09:00)
- [P] Context alone can help. Their Context Engine raised GPT-5.4 on APEX-Agents from 44.2% to 51.7%. https://www.appliedcompute.com/research/remember-refine-retrieve

### 3.2 Which method

[P] Their docs choose by what you already have (https://docs.appliedcompute.com/platform/training/overview):

| You have | Method |
|---|---|
| "Your harness can score the model's answers or actions" | GRPO, their RL method |
| "You have example conversations with the answers you want" | SFT |
| A teacher model that gets extra guidance | OPSD, self-distillation with hints |
| Several specialist models | MOPD, merge them into one |
| A need to flag replies | A probe |

[P] Their reasoning:

- "RL works well for replayable tasks with verifiable graders and enough variance to provide learning signal. SFT can teach a model from good demonstrations, but the supervision only covers the states the demonstration passes through." https://www.appliedcompute.com/platform/productionizing-self-distillation-methods
- SFT "tends to cause catastrophic forgetting", and "RL doesn't get very far when the base model can't already pull off the task at least some of the time". https://www.appliedcompute.com/research/relevance-masked-self-distillation
- Use hints when "You cannot replay the task" or "The feedback is qualitative", such as a lawyer's redline. (same self-distillation post)
- Fields without one right answer still work. It is "surprisingly easy to hill climb on non-verifiable domains if you turn them into some proxy verifiable domain". They use an expert answer or a rubric as the proxy. (CEO interview, 24:00)

### 3.3 Cheap tests before spending on training

- [P] Hint test: "give the model the task with and without the feedback in context. If the answer does not improve, the hint does not have useful training signal." (self-distillation post)
- [P] Their hint workflow defaults: 3 hints a round, 4 samples a hint, 4 rounds, and a minimum improvement of 0.25. https://docs.appliedcompute.com (Add teacher hints)
- [P] Estimate the most a fix could gain before running it. Their research agent skipped one after working out that fixing every cut-off answer would add little. https://www.appliedcompute.com/research/ari-autoresearch
- [I] The 8-attempt pass rate is also a method test: 0 of 8 points to examples or hints first, 1 to 5 of 8 to RL, 7 or 8 of 8 to no training.

### 3.4 How much data

- [P, CEO interview, 51:00] "A few hundred to a couple thousand per task". Weak quality checks have "a material effect" on the result.
- [P] Published sizes: 107 to 302 generated tasks (DE), 874 expert tasks across 50 worlds (Mercor), 1,850 (Benchling).

## 4. How they build graders and environments

### 4.1 The grader recipe, pieced together from their projects

1. **Find what experts agree on.** At DoorDash, "even human experts had conflicting views" on how to build a menu, but checking one against the truth "was much easier for human experts to agree upon". So they automated the checking. [P] https://www.appliedcompute.com/case-studies/doordash
2. **Test two properties.** The grader must be "aligned with ground truth grading from human experts" and "self-consistent". [P, DoorDash]
3. **Choose the judge model by measurement.** For Harvey: 50 attempts, over 2,500 criteria. Two frontier models agreed on over 95% of them, and that agreed set became the truth. Each candidate judge ran three times. Mid-size models stayed above 97% alignment, with a 98.9% floor for self-consistency. [P] https://www.appliedcompute.com/case-studies/harvey
4. **Cut cost by batching.** A smaller judge scoring several criteria in one call cost 40 to 100 times less. [P, Harvey]
5. **Use code where possible.** Format, dates and numbers are checked by code. Only free text goes to a judge. [P] https://www.appliedcompute.com/case-studies/harvey-review-table
6. **Gate, then add.** Base score is the lower of format and correctness, so a wrong answer scores zero however good its citations. Citation score is precision times recall, which stops citation spam. [P, Review Table]
7. **Watch for loopholes in training.** See 4.2.
8. **Confirm with people at the end.** DoorDash graders checked the model offline, then in an A/B test. Low-quality menus fell by roughly 30%. Benchling ran its own evaluation "rather than rely on numbers we reported". [P] https://www.appliedcompute.com/case-studies/benchling

[I] In step 3 the truth was agreement between two models, not lawyers. For our user, a small set of expert labels should be the truth, with model agreement used to pick which cases the expert sees.

### 4.2 Failures they have published

| What went wrong | Cause | Fix | Source |
|---|---|---|---|
| Model learned to do nothing | Negative points for errors | Removed the penalties | [P] https://www.appliedcompute.com/case-studies/mercor |
| Answers got shorter and shorter | About 10% of tool calls failed at random | Clean environment | [P] https://www.youtube.com/watch?v=k35LeKZEhiE (07:00) |
| Model spammed tools to force a timeout | Timed-out attempts were dropped instead of scored zero | Their Cookbook example now keeps the score of a timed-out attempt | [P] same talk (08:00); Cookbook, `terminal-bench-harbor`. The link between the two is [I]. |
| Too many false alarms in bug finding | Precision and recall weighted equally | Favoured precision | [P] https://www.appliedcompute.com/case-studies/cognition |
| Training run collapsed | Text was re-tokenised instead of keeping exact token ids | Record token ids | [P] https://www.appliedcompute.com/research/production-rl |

### 4.3 The reward-hacking monitor

[P] https://www.appliedcompute.com/platform/reward-hacking-detection-in-ari

- "runs after every train step on a random sample of traces". A cheap judge reads the whole trace and returns a confidence score.
- Above the threshold, an agent investigates and tells the run owner on Slack. It can fix the environment for later runs. It can stop the run "upon owner approval".
- The threshold is set for a 2% false positive rate on real hacks they collected. It catches about 85% of them.
- "manual human review will always be required in some form."

### 4.4 Finding what to fix

[P] https://www.appliedcompute.com/platform/billion-token-scale-trace-analysis

- Compress a sample of traces, group them into a tree of failure types with names and definitions, freeze the tree, then use a cheap classifier to count every trace against it. New failure types can split a branch later.
- They use the result for "Curating post-training data".
- [P] In a talk, staff said this was still "pretty manual or like human in the loop". https://www.youtube.com/watch?v=k35LeKZEhiE (14:00)

### 4.5 Environments

- [P] An environment has setup, tools and teardown. Each attempt gets its own sandbox. https://docs.appliedcompute.com/sdk/runtime/environments
- [P] It must replay: same start state every time, with mock services in place of real ones. https://www.youtube.com/watch?v=bz04kTQD9xI (12:00 to 17:00)
- [P] Best of all, train in the customer's own system. It needs three calls: submit, get status, collect output. "This integration boundary is also the privacy boundary". https://www.appliedcompute.com/platform/bring-your-own-harness-to-ac2
- [P, Cookbook] Keep outages apart from failures: "Never return a score of 0 for an outage." A broken model endpoint is marked failed with no score.
- [P, Cookbook, `tau2bench`] How a state check works in code: replay the expected actions in a fresh copy of the environment with the same start state, then compare a hash of the two databases. Other parts check tool calls, required phrases and plain-language statements judged by a model. The parts are multiplied, so one failure gives zero.
- [P, Cookbook, `terminal-bench-harbor`] **Harbor tasks already run on AC2.** Each AC2 task stores only the Harbor dataset name, a pinned sha256 version and the task name. "The score is the reward Harbor's verifier writes." [I] If we package tasks in Harbor format, one small adapter covers AC2 evaluation and RL.
- [P] Training and evaluation data are built the same way: "task", "environment" and "verifier". (CEO interview, 38:00 to 39:00)

### 4.6 Building tasks from documents when customer data is off limits

[P, Review Table] The closest published match to our product:

1. Collect public documents.
2. Tag each: "For every document, we created metadata and embeddings tracking provenance, content, filetype, length, and other attributes."
3. Filter, remove duplicates, and sample to match the real mix.
4. Have models play typical users and write the questions.
5. Have "oracle agents with full access to tools" find the true answers, "including when the correct response is to abstain".
6. "several rounds of quality control with human experts compared answers across agents".

[P] Their docs also describe a small self-serve version: read merged pull requests, have a model write a question and rubric from each, test a baseline model, and keep the tasks it fails. They add "Review generated tasks before training." https://docs.appliedcompute.com (Functions, complete examples)

## 5. Where people take part

| Person | Where | Source |
|---|---|---|
| Domain expert | Interviews, rubrics, labels, final checks. Always through Applied Compute staff or the customer's engineers. | [P] DoorDash, Benchling, Review Table |
| Domain expert | "can accept or reject changes to the Contextbase", their shared knowledge store | [P] https://www.appliedcompute.com/research/remember-refine-retrieve |
| Run owner (engineer) | Approves stopping a run. Approves a workflow gate, for example before deployment. | [P] reward-hacking post; https://docs.appliedcompute.com/platform/workflows/gates |
| Security reviewer | Slack alerts from the swarm | [P, DE] |
| Domain expert, inside the Data Engine | Nothing published | [I] |

Useful detail: notes in their Contextbase cite the attempt and turn they came from, for example "[rollout f28b4aef, turn 9]". That is a good model for evidence links.

## 6. Provenance, contamination, personal data, poisoning, versioning

I searched all 54 pages in their site map and the full docs export for these terms.

| Topic | What they say | Verdict |
|---|---|---|
| **Versioning** | Datasets have numbered versions. "A published version never changes". You can also read a dataset as it was at a past time. Tasks with the same content share one id. [P] https://docs.appliedcompute.com/platform/data/datasets | Good. No published field for why a version changed or who approved it. |
| **Deletion** | Removing a task changes membership only: "the task blobs stay in S3 and remain available to historical runs". [P, same page] | A risk for erasure requests. [I] |
| **Provenance** | One project practice (Review Table, 4.6). No product feature found. A task has input, env_params, grader_params, tags and description, so a source could only go in tags or description. [I] | Not a product feature. |
| **Contamination** | Held-out splits throughout. "The tasks share no repositories with the benchmark" (DE, React). Benchling's public benchmark "was never used during training". For their research agent, "no run, project or root cause shared" between tuning and evaluation sets. | Practised by care. No tool described. The Cookbook does warn that a model trained on Terminal-Bench tasks "can no longer be evaluated cleanly" on it, and mentions its canary string. |
| **Personal data** | No detection or redaction in the docs or the Data Engine post. Terms 3.4 bar health data, payment card data and other restricted data unless agreed in writing. The trust centre lists HIPAA, SOC 2 Type II, ISO 27001, 27701 and 42001. [P] https://trust.appliedcompute.com | Handled by contract and isolation. |
| **Poisoned data** | Not discussed for training data. A post on open-weight models covers prompt injection against running agents and hidden backdoors in model weights. [P] https://www.appliedcompute.com/company/securely-deploying-open-weight-models | Not discussed. |
| **Data rights** | Customer is "solely responsible for: (a) the accuracy, quality, and legality of Customer Data" and for how it was acquired. [P, Terms 3.3] | Left to the customer. |
| **Use of customer data** | Not used to train models except for that customer, or as "Aggregated and De-identified Data". Export for 30 days after the end, then deletion. [P, Terms] | Clear. |
| **Staff access** | The audit log records when their staff enter a customer's organisation. [P] https://docs.appliedcompute.com/reference/audit | Worth copying. |

[I] Seeds are text from outside the swarm, and agents read them. The isolation stops data leaving. It does not stop a planted instruction in a seed from bending a task or a grader.

## 7. Who their user is

- [P] "the customers we work with have mature AI products", and "we don't necessarily do the zero to one agent builds". (CEO interview, 37:00)
- [P] "the best customers for us usually have well-defined evals". https://www.youtube.com/watch?v=QKNFBwsHo0s (03:00)
- [P] AC2 is "a researcher cockpit for training and inferencing open weight models". https://docs.appliedcompute.com/quickstart
- [P] Two ways to buy: Managed is "For applied ML and product teams". Embedded is "For all teams", with their researchers. https://www.appliedcompute.com/training
- [P] "we have like a huge forward-deployed element". https://www.youtube.com/watch?v=bz04kTQD9xI (10:00)
- [P] They name our user's problem: "domain experts know what "good" looks like but haven't formalized it into a reward signal. Any existing data often captures outcomes but not the reasoning behind them." https://www.appliedcompute.com/company/unlocking-the-ai-overhang
- [P] And the usual starting point: "Even the most advanced companies aren't data ready". (same video as above, 07:00)

Where the product needs an ML team or their staff [I]:

| Step | What it assumes |
|---|---|
| Start | Command line, Python SDK, an approved cluster |
| Data Engine input | Traces in folders and a written task brief |
| Difficulty limits | Knowing what 3 of 8 means and which target model to pick |
| Method | Knowing whether you can score, replay or demonstrate |
| Grader | A Python class or a judge prompt |
| Results | Reading traces, reward curves and pass rates |

[P] They may move towards our user. One job asks for someone to "Build tools that allow subject matter experts to capture and communicate their workflows". https://jobs.ashbyhq.com/Applied%20Compute

## 8. What to borrow

1. **Two-model gate**, stored on each task: target passes, reference passes, attempts, model versions, date. Show their plain sentences, not the numbers alone.
2. **The six-step task card** as the unit of progress, with "Revising" and a reason. Name the reason: too easy, impossible, unfair, grader wrong.
3. **Start from failures.** Ask the user for cases that went wrong. Cluster them into named failure types, then make tasks per type.
4. **The task recipe** in 2.8, and grader messages that name the wrong field.
5. **Ask experts to check, not to define.** Show two answers and ask which is right and why. Build the grader from the reasons.
6. **Grader report card** before any training: agreement with the expert, agreement with itself over three runs, and cost per attempt.
7. **Cheap tests first**: base model score, prompt and context fix, hint test, 8-attempt pass rate. The strategy step should cite these results.
8. **Read-only monitors and one overseer that can stop work**, as separate agents with separate rights.
9. **Board plus channel** for the swarm, in plain words, so a returning user can see what happened and why.
10. **Published versions that never change**, plus reading the past state by date.
11. **Evidence links** down to the attempt and turn, or the document and page.
12. **Outage is not failure.** Give every attempt a status separate from its score, and never train on an attempt that failed for infrastructure reasons.
13. **Harbor as the task package**, with a pinned version hash on every reference.

## 9. What to do differently

1. **Put the expert inside the life of a task.** Add an "Expert check" step between Review and Delivered. Sample it: all tasks at first, then fewer as agreement rises, and always those where the judges disagree.
2. **Make zero data a normal start.** Their input is a folder of traces. Ours is a conversation that ends in the same thing: seeds, shared materials and a brief that we write and the user approves.
3. **Split agents by what they can touch.** Agents that search the web never hold private data. Agents that hold private data have no internet. A checked, one-way handoff joins them. Applied Compute avoids the problem by blocking the internet, but we must find sources.
4. **Treat seeds and sources as untrusted.** Scan for planted instructions, keep source text apart from agent instructions, and test whether graders change when a suspect source is removed.
5. **Make governance part of each record**: source, licence, date fetched, personal data result, transformations, parents, approver. Block export when a required field is empty.
6. **Check contamination by tool.** Exact and near matches against the benchmark at each version, plus splits by source, customer and time. Lock the benchmark before task generation starts.
7. **Recommend a method with reasons**, including "do not train". Support a mix, such as SFT for format and RL for judgement.
8. **Report what they leave out**: tasks rejected and why, cost, time, confidence ranges, and a baseline trained on the user's original examples.
9. **Real deletion.** Erase content while keeping a record that it existed, and list the versions and models it reached.

## 10. Gaps they leave open

| Gap | Our opening |
|---|---|
| No path from a goal to an evaluation without staff | Guided interview that produces a benchmark |
| No source discovery or connectors in the Data Engine (their Context Engine does have connectors) | Sources with rights and personal data checks |
| No expert review of generated tasks | Expert check with measured agreement |
| No published SFT data generation | Both kinds from one set of approved examples |
| No contamination, poisoning or personal data tools | Checks that block a release |
| One training provider | Neutral export to several |
| Results shown to researchers | Results explained in the user's own words and cases |

## 11. Business facts that affect us

- [P] Palo Alto Networks agreed to buy Applied Compute for $4.5 billion in stock, announced 18 November 2026. Close is expected in Palo Alto's fiscal third quarter of 2027. https://www.sec.gov/Archives/edgar/data/0001327567/000132756726000030/ex992pressrelease_november.htm . I found no statement on what happens to AC2 or its customers afterwards. [I] Do not make them the only training provider we support.
- [P, Terms 3.1(d)] Customers may not use "the Services or Outputs to build, train, or improve a product, service, or artificial intelligence or machine learning model that competes with the Services, or to benchmark the Services against a competitive product or service". [I] This matters if we plan an export to Applied Compute. **Needs a legal review before we build or test against their service.** Reading their public pages is a separate matter, but the images and film are theirs and should stay internal.

## 12. What was checked, and what was not

**Read in full:** the Data Engine post and its five interactive figures; terms of service; main text of the DoorDash case study; the CEO interview except part of minutes 27 to 29; the Modal talk; two AI Engineer talks (Denton https://www.youtube.com/watch?v=ZTA0GwpAUak and Feng https://www.youtube.com/watch?v=k35LeKZEhiE).

**Read in part:** the Cookbook (agent guide, tau2 grader, Harbor example; it has no licence file, so do not copy its code); the other posts, case studies and docs, by section and by search. The podcast with Mercor's CEO on 21 December (https://www.youtube.com/watch?v=2_w4o6bFG6I) and the Altimeter interview (QKNFBwsHo0s) by keyword.

**Read through a summarising tool only:** the TBPN transcript, the SEC press release, the trust centre and the Constellation article.

**Limits of the evidence**

- Film narration was transcribed by a local speech model and not checked by ear. Screen text was read from frames.
- YouTube quotes come from automatic captions and may have small errors.
- "Not discussed" means not found in their site pages and docs on this date. It does not mean they do not do it.
- The product was not used. No account was created.

**Could not be opened or not opened**

- Harvey talk, AC2 launch video and the Satya Nadella interview on their YouTube channel (Ef2lMHU70Ws, j_HYP7FjqRI, g_iUdhxpc4k): "This video is not available".
- The data processing agreement named in their terms: three likely addresses returned 404.
- Reports in the trust centre: behind an access request.
- Not opened: posts on X, The Generalist episode, the talk "Efficient Reinforcement Learning" (captions downloaded, about training speed). The `data-pipelines` folder that the docs link to is not on the main branch of the Cookbook.
