# Palantir + Thinking Machines Lab, and Trajectory

Research date: 2026-12-23. Written for the people designing our own product.

Labels on every claim:
- **[P: n]** published by the company itself, or by a named partner. The number is the source list in section 6.
- **[S: n]** published by a third party (press, analyst, transcript site). Not checked against the original.
- **[I]** my inference. Not published anywhere I found.

## 0. The short version

- Palantir sells the closest thing to our governance story, but it only works for data already in its ontology, and people must build that first. [I]
- Two different Palantir training routes exist and the press mixes them up. Tinker for Palantir customers is announced, not shipping. Palantir's own no-code fine-tuning inside Foundry shipped in the week of 7 December 2026. [P: 1, 6]
- Trajectory sells the closest thing to our "domain expert owns the model" story. Today it still asks for a Python harness, a Dockerfile and a grader. Its public docs say nothing about PII, provenance or leakage. [P: 20, 21; the absence is from a word search of the full docs file]
- Trajectory is moving to where we want to be. Its product engineer job ad says: "Today that takes a builder and a benchmark. We're heading to a product where a lawyer or a banker describes what good looks like, and the platform does the research for them." [P: 34]
- Trajectory appears to run on Tinker, so both neighbours share one training engine. [P: 24 says "Only Tinker checkpoints are supported" for downloads; the wider conclusion is I]

## 1. Palantir and Thinking Machines Lab (TML)

### 1.1 What is offered, and what ships

The release describes one flow: "Customers can curate decision traces into training sets in Foundry, use that data to fine-tune an Inkling model on Tinker, and run the resulting model in AIP under the permissions and audit controls they already have." [P: 1]

| Piece | State | Source |
| - | - | - |
| Inkling 2 Small and Mini, usable in AIP | Shipping. Docs dated 3 Dec 2026, "eligible commercial enrollments". An administrator must enable the family and accept terms; it may be marked Experimental. | [P: 1, 6] |
| Tinker for Palantir customers | Announced only: "will be offered to commercial customers who opt in". No date, price or region. | [P: 1] |
| Power shutoff example (Mesilla Electric) | Demonstrated on stage at AIPCon 12, 10 Dec 2026 | [P: 1] [S: 3] |
| LLM fine-tuning in Model Studio (SFT, DPO, GRPO), all inside Foundry, no Tinker | Shipping, dated 8 Dec 2026, "across all enrollments", if a trainer is installed | [P: 6] |
| AutoResearch and the Fine-Tuning Ontology | Described in a 22-page paper (file dated 24 Oct 2026) and called "our new feature" on the Q3 call. I found no docs page or availability statement. All data in the paper is "notional". | [P: 2] [S: 5] |

### 1.2 From company data to an owned model

**Step A. Systems become an ontology.** Source systems are ingested, cleaned, joined and mapped to objects and links. [P: 2]

**Step B. Decisions become data.** This is the part that matters most to us.
- The **action log** creates one object each time a user or agent submits an action, linked to every object it edited. It records who, when, action version, edited objects, and whether it was later reverted. Parameter values and surrounding context are optional extras. The docs say it answers "What decision was made, by whom, when, and in what context?" [P: 7]
- It is a per-action switch and it logs successes only. Edits made outside an action are not logged. [P: 7] So "customers arrive with much of that work already done" [P: 1] is true only where someone turned this on. [I]
- AIP chatbot sessions can be exported as events: user request, system prompt, tool call, tool result, final response. [P: 8]

**Step C. A decision becomes an episode.** An episode is the case, the action taken, and the objects that measured what followed. "Only episodes with a measured outcome can be trained on." [P: 2] A Palantir engineer puts it this way: a decision "is only a log until you actually associate it with a business outcome". He calls the link "decision lineage". [P: 4, 06:34 to 07:08, auto captions]

**Step D. Episodes become a dataset.** Select a slice of the ontology, label outcomes (success, failure, cost), set aside contradictory, incomplete and leaked episodes, add synthetic ones, split, version. The dataset record shows name, version, row count, schema, split, lineage and markings. [P: 2]

**Step E. Train.** On Tinker, or in Model Studio. A recipe is one base model, one data mixture, one technique and its settings, written down as an experiment before it runs. [P: 2]

**Step F. Evaluate, gate, deploy, learn.** Candidates are scored on held-back cases against thresholds set in advance. In production each case is accepted, overridden or failed, and "overrides and failures carry the most signal". [P: 2]

### 1.3 Mechanisms worth copying

**The time gate.** The best idea in this research. In the Mesilla demo one training problem is one device in one event, and the model predicts the chance that the utility's officer would switch it off. Each tool "sees the record as it stood when the case was posed", and a decision or patrol result that arrived later "stays out of a tool response". [S: 3] NVIDIA describes the same rule for its supply chain model: "We replay each decision with only what was knowable that day, hide the outcome." [P: 9]

**The answer key count.** "Of just over 3,000 decisions records here, more than 2,200 have an answer key." [S: 3] That one line tells a business user how much of their history is usable.

**Splitting by what would leak.** The paper splits along asset, site, fault family and period so a recipe "cannot score by recognizing a case it has already seen". [P: 2] The Mesilla demo splits by event and date, with six later events kept for the test. [S: 3]

**A reward made of two parts.** Mesilla scores the probability against the officer's recorded action, then adds "a quarter point for a grounded explanation", where a rubric checks that the citations support the answer. The held-out error (Brier score) went from 0.162 to 0.094. [S: 3]

**Failure mode names the data fix.** In the paper's example, "76% on high-ambient faults" leads straight to "upweight high-ambient episodes" and regenerate. [P: 2]

**Technique as a problem type.** Imitate (SFT), Contrast (DPO), Explore (GRPO). [P: 2] Model Studio's docs phrase it as what you have: good examples, better and worse pairs, or a reliable way to score an attempt. [P: 10]

**Result shown as a count, with the flips.** Palantir's returns tutorial: untuned small model 137/160, untuned large 152/160, tuned small 157/160. "Fine-tuning corrected 20 plans and preserved all 137 that untuned E4B got right." It then walks through one ticket that changed. [P: 11]

### 1.4 How governance and evidence are shown

| Mechanism | What a user sees | Source |
| - | - | - |
| Data Lineage | A graph of datasets, expandable up and down. Nodes can be coloured by permission, health check, out-of-date, last build and more. | [P: 12] |
| "View as" | Pick any user and the graph shows what that person can see. As of 10 Dec 2026, Workflow Lineage also explains why, for example a missing marking. | [P: 6, 12] |
| Markings | All-or-nothing labels such as PII. They travel with every derived dataset. Even an owner cannot remove one without a separate permission. | [P: 13] |
| Marking simulation | Preview which downstream datasets a label change would affect, before making it. | [P: 14] |
| Markings on model calls | An allowlist per model. It checks everything the user's session could reach, not the data in the request. | [P: 15] |
| Checkpoints | A prompt asking for a written reason before a sensitive step, stored as a record. Wired into 60+ interactions. | [P: 16] |
| Sensitive Data Scanner | Pattern scans with an automatic follow-up action. May be off by default. | [P: 17] |
| AIP Evals | Test cases, evaluators, pass or fail per case, then a debug view with inputs, trace, expected and actual. | [P: 18] |
| AIP Evolve | Agent fleet with a goal, a validation plan and limits. Ends in a proposal with results, side-by-side outputs, a confidence assessment and limitations. An agent graph shows who did what. | [P: 19] |
| AI FDE | The agent acts only under the user's own identity. Changes land on a branch as a proposal. Publishing needs approval every time. | [P: 26] |
| Model checks | Named reviewer groups approve, reject or comment. "Currently, it is not mandatory for all checks to be approved before creating a release." | [P: 27] |

Two weak spots:
- The release attaches "permissions and audit controls" to running the model in AIP. It does not say whether markings follow the data into Tinker. [P: 1, reading is I] An analyst raises the same gap, plus undisclosed region and retention. [S: 25]
- In the AutoResearch paper, a model is promoted only if it "clears every threshold", yet the model shown as the owned asset (v2.0) misses three of its four thresholds (0.88 against 0.90, 0.94 against 0.97, 0.04 against 0.02). [P: 2, comparison is I] A gate that can be ignored teaches users to ignore it. [I]

### 1.5 What the customer owns

- Release: "The customer owns the fine-tuned model weights, and the underlying data, traces, and other assets." [P: 1] On stage TML added that customers "can serve them on their preferred inference provider". [S: 3]
- TML's standard terms (10 Jan 2026) are narrower. TML keeps ownership of its own base model and claims none in "any incremental changes you create". Weights of TML's own models are not downloadable "unless we expressly agree otherwise in writing". After termination there are 30 days to export. [P: 28] These terms predate Inkling, which an analyst says is released under Apache 2.0 [S: 25], and a Palantir customer may sign different terms. Unresolved. [I]
- The practical lock-in is upstream. The weights can leave; the action log, object model and pipeline that make the next version are Palantir's. [I, also argued in S: 25]

### 1.6 Who does the work

- Forward deployed engineers. Week one is "Genesis week", spent only on the ontology: understand the data, set permissions, name "the nouns and the verbs of the enterprise". At NVIDIA the workflow itself began on day four or five. [P: 4, 01:45 to 03:29]
- Defining good is an interview: "you made this decision and this happened in your business. Is that a good thing or a bad thing?" [P: 4, 09:18 to 09:41]
- There were not enough real traces at NVIDIA, so they amplified them with synthetic data and cleaned the result. [P: 4, 04:48 to 05:40; P: 9]
- NVIDIA's result: 86.7% accuracy for the tuned 30B model, 55.5% for the much larger one, 17.5% untuned. Balanced accuracy is a much less flattering 58.6%, 42.0% and 29.0%. Dataset size and split are not disclosed. [P: 9]
- The Tinker release does not say who curates or trains. [P: 1, by absence]

### 1.7 What is missing for a domain expert

- "No-code" Model Studio still asks for a Python transform to build the conversations, a GPU queue, LoRA rank and alpha, custom Python evaluators and an administrator to register the model. [P: 11]
- Model Studio accepts datasets only, not ontology objects. [P: 29]
- Nothing found that leads a non-engineer from a goal to a dataset in one guided process. AI FDE is conversational but works in platform terms: transforms, branches, object types. [P: 26, conclusion is I]
- No external data step (web, papers, code) with source checks in any training material I read. [I]

## 2. Trajectory

### 2.1 What it is and who it is for

- "The platform for continual learning." Train, evaluate and deploy open-weight models on your own tasks. [P: 20, 21]
- Buyer today, in the CEO's words: companies "that already have their agent harness in order", "mainly for AI-native companies like Harvey and Rogo, and some larger companies as well, like NVIDIA". [P: 30]
- Customers named on the site: Harvey, Rogo, Mercor, NVIDIA, with quotes from Clay and Decagon. [P: 20]
- Founders Ronak Malde (Windsurf SWE-1, DeepMind), Michael Elabd (DeepMind), Arjun Karanam (Apple). [P: 30] 21 people in November 2026. [P: 31]
- $45M Series A led by Sequoia at a $300M valuation, 2 Nov 2026. [P: 22] The site says $60M across Series A and seed. [P: 20] An older job ad still says $15M led by Conviction, which explains the conflicting trackers. [P: 34]
- 14 open roles, none titled forward deployed or solutions. [P: 34] They present self-serve as the difference, though in May 2026 the CEO said "our research team is still ... doing some of the training runs". [P: 32, 11:58]

### 2.2 Product flow

**Route 1, from a spec. Public.** [P: 21, 23]
1. Create a project (one behaviour to improve).
2. Write a spec: tasks, a runtime image, a grader. In practice that is `harness.py`, `upload.py` and a Dockerfile.
3. Run a one-task diagnostic, then a small evaluation.
4. Optional baseline on hosted models, including closed ones.
5. Train. The guide lists 49 options in its tables, with defaults. Checkpoints appear as it runs.
6. Evaluate a checkpoint on the same spec version.
7. Deploy to a test name, then promote to the production name.

**Route 2, from production. Private beta.** Your app sends model calls through Trajectory and logs outcomes. "Without a grader. Collect traces first; Trajectory helps you define the learning signal." [P: 21]

**The interface.** Web app, SDK, CLI, and coding agent skills with a "Copy setup prompt" button. A co-founder says hands-on work is "probably like 15 minutes", excluding training. [P: 33, 14:05] That assumes traces, a harness and a grader already exist. [I]

**What it cannot take in.** The public dataset API builds SFT sets only from Trajectory's own training and evaluation runs. "Offline prompt/response imports ... are unavailable." [P: 23] I found no connector to a system of record. Trace import from LangChain, Braintrust and OpenTelemetry is listed as coming next. [P: 35] So raw company data to dataset is entirely the customer's job. [I]

### 2.3 How use becomes training signal

- **Corrections over ratings.** Thumbs up and down is "incredibly noisy". They want "the edits, the undos and the retries". [P: 33, 06:39 to 07:14]
- **Two kinds of feedback.** Some says only that something went wrong. Some also shows what right looks like, because the user corrected it or a retry worked. The second kind gets much more trust. [P: 33, 17:46]
- **Facts do not go into the weights.** "This company has been delisted" belongs in context, not training. [P: 33, 04:11] The same goes for one user's preference. [P: 33, about 18:35]
- **Continual Grading (research preview).** An expert grades a small set. A search then builds a "metagrader": a readable program that writes a grading checklist for each new task. The CEO describes choosing about 100 representative traces out of 10,000 for the expert. [P: 30, 36]
- **Group Size 1 (research preview).** Learns from a task that ran only once, so production work need not be replayed in a copy of the environment. [P: 37]
- **Asked about training on customer data,** a co-founder described sampling its distribution and generating synthetic data instead. An idea on stage, not a documented feature. [P: 33, 16:32]

### 2.4 Published numbers

Continual Grading [P: 36]:

| Test | Expert-graded tasks used | Start | Trained on learned grader | Trained on original grader |
| - | - | - | - | - |
| tau3-Bench | 60 | 80.0% | 84.9% | 87.8% |
| Banking tasks, no expert examples from that area | same 60 | 8.2% | 13.2% | 14.3% |
| Harvey LAB, all criteria met | 96 | 1.4% | 6.6% | 4.4% (intervals overlap) |

Also from that post:
- A one-line generic AI judge gave "essentially no improvement".
- A single overall score ranked legal answers correctly under 60% of the time. Checklists did better.
- Harvey's own expert judge agrees with itself only about 86% of the time.
- Expert checklists contained errors: some criteria were contradicted by the source documents. The auditor was not independent, as they admit.
- In an extra 20-round automated search for a better grader, the gains did not hold on held-out labels: "Confidence intervals overlap", and search lowered accuracy for both scalar graders. So a learned grader needs its own held-out check.
- In an earlier experiment in the appendix, "five evaluation tasks overlapped with the grader-builder's labeled examples". They disclose it. Even a careful team leaked, which is the case for an automatic check. [last sentence is I]

Handle with care:
- The headline "0% to 8.3%, matching Opus 5.5's score at 100x lower cost" [P: 22] rests on 120 held-out tasks [P: 44]. The post says "ten passes". [P: 38] Ten of 120 is 8.3%, and Opus 4.6's 6.6% is about eight, so the lead over that model is about two tasks. [I]
- The base Nemotron 3 Ultra is 0% in the June post and 0.8% in the August post. [P: 38, 39]
- On the podcast Harvey's gain is "around 4%" to "around 18%", six times cheaper. [P: 30] The nearest published figures I found are an appendix run that went from 5 of 120 (4.2%) to 17 or 19 of 120 (14.2% or 15.8%), one run per condition. [P: 36] I could not match the podcast figure exactly. In that same run the share of expert criteria met fell from 76.7% to 66.9% and 60.0%. [P: 36] One headline number can rise while another falls, so show both. [I]
- All results are self-reported. [I]

### 2.5 Governance and evidence

Claimed on the home page: you decide which data trains, every update runs through your evaluation suite and approval workflow, every training run can be audited, SOC 2. [P: 20]

Found in the docs [P: 21, 23, 24, 40]:
- Finalized datasets are fixed and versioned. A change needs a copy.
- Every claim gets a link. Their agent skill says to link the exact trajectory or comparison next to the claim, and to separate submitted, running, successful, failed and unverified work.
- Quality "findings" attach to a spec, task or attempt with evidence and a suggested fix. The customer's own code has to detect them.
- Artemis, the assistant, cannot write directly in a session. It files a request holding the exact command, config and files, plus a digest, so an approval covers only what was read. The docs warn: never decide on its `description`, "which Artemis wrote".

Gaps:
- The full docs file has zero uses of "PII", "provenance", "lineage", "leak" or "licen(c/s)e". [word search of source 21, 23 Dec 2026]
- No step checks that train and test tasks do not overlap. There are only two splits, and the docs tell users to keep a separate spec for a true final test. [P: 41, first sentence is I]
- By default a run scores validation tasks after every step, and the user then picks a checkpoint. Unless they made that separate spec, the test set helped choose the winner. [P: 23, consequence is I]
- Any organization API key can approve an Artemis request "with no person involved". [P: 40] A sign-in from a coding agent creates a key that can change everything and does not expire. [P: 42]

### 2.6 What the customer owns

- Message: "own your value function", "a model the company owns". [P: 20, 22]
- Practice: weight download is private beta and returns a 403 without access. Merged full-model export is a second permission. [P: 24]
- No public customer agreement found. The public terms cover the website only. [P: 43]

### 2.7 What is missing for a domain expert

- The starting point is a spec, which is the hard part. The CEO agrees: environment and reward are "the two parts that require a bunch of manual work". [P: 30]
- Screens and docs speak of rewards, checkpoints, group size and staleness. [P: 23]
- No help deciding whether to train at all, or what the benchmark should cover. A "spec marketplace" is planned for people who "don't know where to start". [P: 35]
- Nothing on where data came from, whether it may be used, or whether it is right. [I]

## 3. Side by side

| Question | Palantir + TML | Trajectory |
| - | - | - |
| Starting material | Ontology with logged decisions | An AI agent already in use, or a ready benchmark |
| Unit of learning | Episode: case, action, measured outcome | Trajectory: trace plus what the user did next |
| Who defines good | Business outcome, drawn out by an engineer | Expert grades a few, a learned grader does the rest |
| Leak control | Time gate, split by asset, site and period | Train and test splits, left to the user |
| Governance | Deep, inherited by derived data, built for administrators | Thin in the docs |
| People needed | Forward deployed engineers, data team, administrators | Engineers with a working harness |
| Raw records to dataset | Yes, after the ontology exists | No |
| Outside data | Not shown | Not shown |

All cells are summaries of sections 1 and 2. [I]

## 4. What this means for us

All of section 4 is recommendation. [I]

### 4.1 Borrow

1. **Episode as our record shape.** Case, what was known then, what was decided, what happened after. A closed Zendesk ticket, a paid claim and a posted journal entry all fit. Records with no outcome are shown as "no answer key", not hidden.
2. **Time gate, enforced in code.** Every benchmark case has an as-of date. Connectors and environment tools refuse anything later. Show it on the case: "The model could see 14 records. 3 later ones were hidden."
3. **Usable-history count at the Sources stage.** "3,041 claims found. 2,214 have a clear outcome. 827 do not, here is why."
4. **Split by the thing that leaks.** Ask in plain words: "Should we test on customers it has never seen, or on later months?" Store the answer as the split rule.
5. **Expert grades a few, checklists do the rest.** Pick a small varied set, ask the expert to grade and say why, generate a checklist per case, and test it on expert-graded cases it did not learn from. Show agreement as a number. Plan for about 60 to 100 graded cases, the range Trajectory published.
6. **Expert self-agreement.** Quietly repeat a few cases. If the expert agrees with themselves 86% of the time, no model should be held to 95%.
7. **Labels that travel.** PII, licence and source labels pass to every derived record, synthetic ones included. Removing one takes a named person and a written reason.
8. **Approve the exact thing.** A training or publish approval is tied to a hash of dataset version, recipe, provider and cost cap. If any changes, approval lapses. Show facts from the system apart from words the agent wrote.
9. **Result as counts and flips.** "157 of 160, up from 137. 20 fixed, 0 broken", then the cases. Show the smallest difference the test size can support.
10. **Failure mode to data fix.** Each weak spot offers one concrete next step on the dataset, which is what makes it a process and not a one-off job.

### 4.2 Do differently

1. **No ontology project first.** Build only the episode for this one goal, from the few objects it needs. Let agents propose the mapping and the expert confirm it on real examples.
2. **Three sets, always.** Training, a tuning set for picking checkpoints, and a sealed final benchmark opened only for the reported score. Count and show each opening.
3. **Prove no leakage.** Ship a report with every dataset version: exact matches, near matches, shared customers or cases, later-dated facts. State what was checked and what was not.
4. **Gates that hold.** If a threshold is missed the model is "not ready". An override needs a name and a reason and stays visible.
5. **Say what "own" means, item by item.** Dataset, benchmark, graders, recipe, adapter, merged weights. For each: can you download it today, from whom, under what terms. Read this from the provider adapter, not from marketing text.
6. **Show data leaving.** Before a submit, list which labels are in the dataset, which provider receives it, and what we do not know about region or retention.
7. **Send facts to lookup, not training.** When a correction is really a changed fact or one person's preference, say so and keep it out of the dataset.
8. **Report imbalance.** Next to accuracy, show how a baseline that always gives the most common answer does. NVIDIA's 86.7% beside 58.6% balanced shows why.
9. **Never show method names first.** Ask what the expert has: good examples, better and worse pairs, or a clear way to tell success. Keep SFT and RL one click down.

### 4.3 Open space

- **Raw records to benchmark, guided, for someone with no engineer.** Palantir needs the ontology, Trajectory needs the spec. Nobody here covers the gap between.
- **Per-record evidence trail that includes outside data.** Neither shows a web page, paper or repository entering a training set with source, date, licence and correctness check.
- **Provider neutral.** Palantir points to Inkling on Tinker or its own compute. Trajectory hosts its own flow. We can export and submit to several.
- **"Do not train" as an honest answer.** Neither leads with it. If a cheaper existing model or a better prompt already passes, say so.
- **Companies without an AI agent in production.** Trajectory learns from agent traces. A claims team has years of human decisions and no agent.

The window is closing. Palantir shipped no-code fine-tuning two weeks ago [P: 6] and Trajectory says plainly it is heading for the lawyer and the banker [P: 34]. Benchmark building and evidence are harder to copy than a train button, so put the effort there. [I]

## 5. Could not open or verify

- **Business Wire release:** 403. Read as carried by Yahoo Finance and 6ix; the text matched.
- **AIPCon 12 videos** (livestream and the TML talk): no captions available. Everything from the stage comes from Investing.com's transcript, read through a fetch tool that extracts quotes. The numbers came back the same in two reads, but I have not checked wording against audio.
- **Investing.com by direct download, qz.com, eWEEK, HPCwire:** blocked. eWEEK's piece on moving a model out of AIP would be worth reading by hand.
- **YouTube captions** for the Sequoia and AI Engineer talks: rate limited. Sequoia's own published transcript was used for the first; the AI Engineer talk was not read.
- **X posts:** not opened. Only seen quoted in press.
- **Trajectory's platform behind login:** not seen. Interface claims come from the site and docs.
- **Trajectory's customer agreement and data processing terms:** not found in public.
- **Whether all Trajectory training runs on Tinker:** not confirmed.
- **Whether markings carry into Tinker jobs, and Tinker's region and retention for Palantir customers:** not published.
- **Method note:** I fetched about 20 public pages of trajectory.ai with a script before reading its site terms, which prohibit automated scraping. I made no more scripted requests to that site after that. The docs site publishes an index for agents and was used normally.

## 6. Sources

1. Partnership release, 10 Dec 2026: https://finance.yahoo.com/technology/ai/articles/palantir-thinking-machines-lab-partner-115900367.html (original: https://www.businesswire.com/news/home/20261210962984/en/)
2. Palantir, AutoResearch and the Fine-Tuning Ontology: https://www.palantir.com/assets/xrfr7uokpv1b/71GBpNOzMizxDnonP5d7ea/67a9967e58df7b8703269d0b60a33401/AutoResearch_and_the_Fine-Tuning_Ontology.pdf
3. AIPCon 12 transcript, Investing.com: https://www.investing.com/news/transcripts/palantir-at-aipcon-12-pushes-enterprise-ai-sovereignty-93CH-5080735
4. Palantir, Sippin' Sovereignty, 14 Sep 2026: https://www.youtube.com/watch?v=O65qIwMLAqI
5. Palantir Q3 2026 call transcript, Motley Fool: https://www.fool.com/earnings/call-transcripts/2026/11/02/palantir-pltr-q3-2026-earnings-call-transcript/
6. Foundry announcements, Dec 2026: https://www.palantir.com/docs/foundry/announcements/
7. Action log: https://www.palantir.com/docs/foundry/action-types/action-log/
8. Chatbot session logging: https://www.palantir.com/docs/foundry/chatbot-studio/session-logging/
9. NVIDIA on its supply chain model, 10 Sep 2026: https://developer.nvidia.com/blog/from-wafer-out-to-first-token-codifying-supply-chain-expertise-with-nemotron-and-palantir-foundry/
10. Model Studio: https://www.palantir.com/docs/foundry/model-studio/overview/
11. Model Studio fine-tuning tutorial: https://www.palantir.com/docs/foundry/model-studio/tutorial-fine-tune-a-language-model/
12. Data Lineage: https://www.palantir.com/docs/foundry/data-lineage/overview/ , https://www.palantir.com/docs/foundry/data-lineage/node-coloring/ , https://www.palantir.com/docs/foundry/data-lineage/check-permissions/
13. Markings: https://www.palantir.com/docs/foundry/security/markings/
14. Marking simulation: https://www.palantir.com/docs/foundry/data-lineage/see-impact-marking-changes/
15. Markings on model calls: https://www.palantir.com/docs/foundry/aip/control-llm-data-access-with-markings/
16. Checkpoints: https://www.palantir.com/docs/foundry/checkpoints/overview/
17. Sensitive Data Scanner: https://www.palantir.com/docs/foundry/sensitive-data-scanner/overview/
18. AIP Evals: https://www.palantir.com/docs/foundry/aip-evals/overview/ , https://www.palantir.com/docs/foundry/aip-evals/analyze-run-results/
19. AIP Evolve: https://www.palantir.com/docs/foundry/aip-evolve/overview/
20. Trajectory home page: https://www.trajectory.ai/
21. Trajectory docs: https://docs.trajectory.ai/introduction , https://docs.trajectory.ai/concepts , full text https://docs.trajectory.ai/llms-full.txt
22. Trajectory launch post, 2 Nov 2026: https://www.trajectory.ai/field-notes/introducing-the-trajectory-platform
23. Trajectory spec and training guides: https://docs.trajectory.ai/guides/spec , https://docs.trajectory.ai/guides/training
24. Trajectory checkpoint downloads: https://docs.trajectory.ai/guides/checkpoint-downloads
25. theCUBE Research, You Own the Model. Palantir Owns the Factory: https://thecuberesearch.com/you-own-the-model-palantir-owns-the-factory
26. AI FDE: https://www.palantir.com/docs/foundry/ai-fde/overview/ , https://www.palantir.com/docs/foundry/ai-fde/security-and-governance/
27. Modeling objective checks: https://www.palantir.com/docs/foundry/manage-models/set-up-checks/
28. TML Service Terms, 10 Jan 2026: https://thinkingmachines.ai/legal/terms/
29. Model Studio FAQ: https://www.palantir.com/docs/foundry/model-studio/faq/
30. Sequoia podcast with Ronak Malde: https://sequoiacap.com/podcast/a-model-for-everyone-how-ronak-from-trajectory-is-building-products-for-continual-learning
31. Founders You Should Know, 25 Nov 2026: https://www.youtube.com/watch?v=pfAzRN7USEs
32. Delta Podcast, 28 May 2026: https://www.youtube.com/watch?v=9Cp37Vz0zzc
33. Arjun Karanam at Sequoia, 13 Aug 2026: https://www.youtube.com/watch?v=eYrMF9Cht8A
34. Trajectory jobs, read 23 Dec 2026: https://jobs.ashbyhq.com/trajectory
35. Trajectory, What we're shipping this week, 7 Dec 2026: https://www.trajectory.ai/field-notes/whats-shipping-2026-12-07
36. Continual Grading: https://www.trajectory.ai/field-notes/continual-grading
37. You Only Rollout Once: https://www.trajectory.ai/field-notes/you-only-rollout-once
38. Nemotron 3.5 Lightning on Harvey LAB, Aug 2026: https://www.trajectory.ai/field-notes/continual-learning-cheap-enough-to-meter
39. Nemotron 3 Ultra on Harvey LAB, June 2026: https://www.trajectory.ai/field-notes/harvey-nemotron-3-ultra
40. Artemis sessions API and agent skill: https://docs.trajectory.ai/guides/artemis-sessions-api , https://docs.trajectory.ai/.well-known/skills/trajectory/SKILL.md
41. Trajectory evaluations: https://docs.trajectory.ai/guides/evaluations
42. Artemis in a coding agent: https://docs.trajectory.ai/guides/artemis-coding-agents
43. Trajectory website terms: https://www.trajectory.ai/legal/terms-of-use
44. Trajectory cookbook, Harvey LAB example (1,890 train, 120 held out): https://github.com/Trajectorylabs/trajectory-cookbook/tree/main/examples/harvey_labs
