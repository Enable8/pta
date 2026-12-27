# What kinds of models people are training

Date: 23 December 2026. Window: 23 November to 23 December 2026. Older sources are marked **(older)**. Numbers in brackets point to the source list. No model was run, trained or downloaded.

## The answer in five sentences

1. Companies that publish results mostly train models for **narrow work they repeat thousands of times**: reading documents into fields or account codes, and making small decisions such as sort, route, allow or block.
2. They usually take an open model (most often Qwen), show it a few hundred to many thousand worked examples, and often let a stronger model write those examples.
3. The gain is mainly **lower cost, more speed and more control**: in four company reports cost fell by about 50% to 68% against a strong ready-made model [1, 3-5], and at Airbnb by about 99% against the largest models but only about 78% against the cheapest ready-made one, and only at thousands of requests a minute [2]; quality was better in two of the five, equal in two and slightly worse in one, and each company measured itself.
4. Training is still the exception: one survey counts 10% of companies building with AI, up from 6% [6], and another says teams that ever did it fell from 81% to 51% [7].
5. Hobbyists train other things (removed refusals, voices, pictures, robots, languages), so their forums and download charts say little about what a company would pay for.

## The kinds of models

"How often" counts separate organisations I found, not the market. "Claimed" means that only the company or its supplier says so.

| What for | Who | How | How often | Does it help? | Best source |
| --- | --- | --- | --- | --- | --- |
| **Read a document, fill in fields or codes** (invoices, medical bills, contracts, cargo e-mails, menus) | Morphik, EvenUp, Harvey, IBS Software, DoorDash | Mostly worked examples; Harvey used practice with scores. From 4B to at least 397B in size | 5 | Yes on cost. Invoices: 74% to 85% exactly right, large model 88%; with the large model as backup 88% at 68% less cost (claimed) | [1] |
| **Decide: sort, route, allow, block, check** | Airbnb, Pallet, Grafana, Intercom, Clay, Semgrep | Worked examples, from past cases or from a stronger model. Airbnb 2B, Pallet 27B, some of Intercom's tiny | 6 | Yes at high volume. Airbnb: score 0.563 to 0.902; the best ready-made model got 0.884 with the same short prompt and 0.901 with a long one. Running cost at thousands of requests a minute: about 1% of the largest models, about 22% of the cheapest ready-made one, Jev (claimed) | [2] |
| **Answer customers** within a policy | Intercom, Decagon | Examples, then "this reply is better than that one" from real customer feedback | 2 | Yes, at very large scale. Newest version: 12.3% more confirmed solutions than the previous one (claimed, live test) | [8] |
| **Long work with tools** (coding, legal, monitoring) | Cursor, Cognition, Harvey, Grafana | Practice with scores, or recorded runs of good agents | 4, all sellers of software | Mixed. See surprise 1 | [9] |
| **Database questions, forecasts** | Researchers | Examples, then practice | 2 papers | Promising, tests are small (one has 50 questions) | [10] |
| **Hobby**: refusals removed, speech, pictures, robots, languages, role play | Individuals | Small add-ons to Qwen models on one graphics card | 1,446 uploaders in 3 days | Rarely measured | [11] |

**Words:** worked examples = supervised fine-tuning; practice with scores = reinforcement learning; "this reply is better" = preference training; small add-on = adapter (LoRA); B = billion internal numbers, a measure of size.

**Where:** of the companies that train, 91% use an outside partner; half use rented infrastructure such as Fireworks or Modal, 30% use specialists such as Applied Compute [6].

**How much data:** a few hundred examples (EvenUp), 11,976 (Grafana), hundreds of thousands (Airbnb). Morphik used 2,307 recorded runs, which are not single question and answer pairs: each is one full attempt by a stronger model (Qwen3.8-Max) at coding an invoice, with every tool call and the final answer. That model tried each invoice about five times, and Morphik kept the best attempts, judged against the customer's own books. The page says these 2,307 were used for training and names no exceptions; it does not say how many invoices they cover or how many attempts were dropped [1]. A supplier advises 500 to start and a few thousand to do well [12].

**Hobby sample:** I counted the newest 12,000 uploads on Hugging Face (20 to 23 December). Of the 1,446 people who uploaded a further trained model, 8% removed refusals, 7% did speech, 7% sorted or tagged text, 6% made pictures or video, 4% did robots. 57% uploaded a text model whose label does not say what it is for. (One person can count in more than one group.)

## Surprises

1. **A trained model can lose to a cheaper ready one.** Grafana's model rose from 64% to 81% on Grafana's own test. On the same public list, two small ready-made models score 84% and 86% and cost roughly 4 to 10 times less per task [9].
2. **An old, simple method won the only independent test I found.** On 5,938 shop products, word statistics trained on 20,777 labels got 96.7%. The best untrained AI model got 95.8%. For brands never seen before the order flipped: 92.7% against 95.9% [13].
3. **"Decision models" are a new ready-made competitor.** They return a probability for each option and need no training. TypeSafe, OpenAI, Perplexity and Cloudflare offer them. Developers disagree on whether training your own is worth it [12]. In Airbnb's test Jev was cheaper than an own model below about 500 requests a minute, though less accurate [2].
4. **Practice with scores is unreliable.** Four separate reports warn of it, each in its own way. Microsoft went from 26% to 48% with 100 practice tasks, then the same recipe gave 30%; the strongest model had 74% [14]. Intercom saw more cheating on the score than with its simpler method [8]. A small project saw a perfect score while real accuracy fell from 14% to 1%, because the scorer had a gap [15]. A security paper found that it hid up to 86% of new attacks, compared with training on examples [16].
5. **The model copies its teacher's bad habits.** At Pallet, 18% of examples said "I cannot process this". Accuracy stuck at 84%, and passed 95% once those were removed [5].
6. **Suppliers are moving.** OpenAI closed its self-service training on 15 December [17]. Palo Alto Networks agreed to buy Applied Compute for $4.5 billion (18 November, **older**) [18].
7. **Agents already train models for others.** Thinking Machines gave agents 20 training tasks with $250 for each, chosen from what its customers do: sorting, extraction, forecasts, support. The best agent scored 31 of 100 [19].

**When people say "do not bother":** low volume (at Airbnb, below roughly 15 to 30 requests a minute even the largest ready-made models were cheaper), tasks that change weekly [2], no labelled truth [3], and new base models that make you start again [6]. Pallet needed about $750 a day of model spending to break even [5].

## What this means for us (my own judgement)

**Three examples that would convince a company most**

1. **Invoice to ledger account.** Lead with this. The truth is already in SAP, anyone can check an answer, and there is a published case with numbers [1]. Promise the same work for less money under your own control, not a smarter model.
2. **A decision the company has already made thousands of times.** The bank complaints fit here, if the question is "which complaints need a specialist today", learned from the bank's own past decisions. Plain sorting by topic is a weak example: ready models do it cheaply.
3. **A support agent that follows policy and uses tools**, for example card disputes. Thinking Machines uses almost this task [19]. Show it later: it is the best case for practice environments, and the least stable one.

**The two demo tasks**

- **Malicious commits: right kind, wrong label.** Security checks are a common kind, but I found nobody who trained this exact model. The closest is Semgrep, which says it trains on "years of our labeled security findings" [20]. This supports our earlier note: measure first, and train only on the company's own review decisions.
- **Creative cooking: does not match.** I found no company that trains this, and taste has no truth in a company system. Keep it as a friendly demo, not as proof of value.

**What we may be missing** (I did not check what the code already does)

- Two extra rivals in every benchmark: a simple word-statistics sorter and a ready decision model.
- "Small model first, strong model when unsure" as a possible result. Morphik and Pallet both keep a strong model as backup.
- A break-even estimate from volume, before any training.
- Tools frozen at the day before each test case. Otherwise the system shows the answer: Morphik had to fix this [1].
- A test by date, and one on customers or suppliers never seen before.
- Every training run done more than once, to separate progress from luck.
- A plan and price for retraining.
- A check of our own agents: in its next Opus model Anthropic will block work on pretraining data, tokenizers, model architectures, optimizers and scaling, for language models of every size. The notice does not mention fine-tuning by name. Most practice training will not be blocked in that model, but may be later, and work close to the training of language models may be flagged by mistake [21].

## What I could not find out

- **Ordinary companies.** Nearly everyone with published numbers sells software. I found no bank, factory or shop chain with its own figures. The Wall Street Journal wrote about this on 1 December, but the article is behind a paywall.
- **Failures and full costs.** Companies publish successes. None of the five gives the full one-time cost.
- **Test results for the invoice case.** The numbers come from 553 invoices used during development. I found no separate result for the 400 later test invoices.
- **Reddit, X, YouTube, TikTok, Instagram.** Reddit blocked this network (error 403) and its public archive was down. X needs a login, so I skipped it. YouTube search returned titles without dates, so I did not use it. TikTok and Instagram returned nothing. The views of r/LocalLLaMA are therefore missing.
- **What worked:** Hacker News, Digg, dev.to, GitHub (partly, then rate limited), plus web search, Hugging Face, arXiv and the original pages.

## Sources

Self-reported unless noted.

1. [Morphik, invoices](https://www.morphik.ai/guides/why-we-finetuned-a-4b-model-to-code-invoices), 16 Dec 2026
2. [Airbnb, policy classifier](https://airbnb.tech/ai-ml/frontier-quality-at-1-of-the-cost-a-production-benchmark-of-llm-classifiers/), 3 Nov 2026 (older): the largest models cost 174 and 77 times one rented graphics card at its traffic, Jev 4.6 times; list prices, running cost only
3. [EvenUp, medical bills](https://www.evenuplaw.com/blog/fine-tuned-open-weight-model-billing-extraction/), 19 Oct 2026 (older): 6% better, 50% cheaper
4. [Harvey, contract tables](https://www.harvey.ai/blog/training-frontier-review-table-models-with-applied-compute), 14 Aug 2026 (older): 0.903 against 0.867 for Fable 5, all models set to think as little as possible; 55% cheaper than Sonnet 5; made-up training data, no customer data
5. [Pallet, supply chain](https://www.pallet.com/labs/fine-tuning-our-first-production-model), 29 Jul 2026 (older): equal quality at a third of the cost
6. [Menlo Ventures survey](https://menlovc.com/perspective/2026-the-state-of-enterprise-ai/), 3 Nov 2026 (older): nearly 400 US decision makers; Menlo invests in Anthropic. Also the source for Cursor
7. [Theory Ventures survey](https://theoryvc.com/blog-posts/ai-in-practice-survey-2026), Oct 2026 (older): 455 technical builders. It asks another group another question than [6], so the two do not cancel out
8. [Intercom, Apex 3](https://fin.ai/research/how-we-post-trained-apex-3), 17 Dec 2026; [its smaller models](https://fin.ai/cx-models), undated
9. [Grafana](https://grafana.com/press/2026/12/10/grafana-labs-introduces-specialized-open-weight-and-decision-models/), 10 Dec 2026; [public list](https://o11ybench.ai/leaderboard/), read 23 Dec; [Harvey Tenet](https://harvey.ai/blog/post-training-update-harvey-tenet), 20 Aug 2026 (older)
10. arXiv: [questions to a business system](https://arxiv.org/abs/2612.28376), 17 Dec 2026; [text to database query](https://arxiv.org/abs/2612.20252), 12 Dec 2026
11. [Hugging Face public list](https://huggingface.co/models?sort=created), my count, 23 Dec 2026; grouped by label and file name, so rough
12. [Gradiated guide](https://www.gradiated.com/library/train-your-own-decision-model/), 21 Dec 2026 (sells this service); [discussion](https://news.ycombinator.com/item?id=51009503), 199 points
13. [Senko, product sorting test](https://github.com/senko/classification-demo), Dec 2026: independent developer, code is public
14. [Microsoft, shopping agent](https://commandline.microsoft.com/reinforcement-fine-tuning-rft-agentic-improvement-foundry/), 15 Dec 2026
15. [EnvGuard report](https://github.com/mmalinovski/envguard/blob/main/docs/GRPO_EXPERIMENT_REPORT.md), 19 Dec 2026: promotes its own checking tool
16. [Security alerts paper](https://arxiv.org/abs/2611.33470), 24 Nov 2026: one author, not yet reviewed; summary read only
17. [OpenAI shutdown list](https://developers.openai.com/api/docs/deprecations), read 23 Dec 2026
18. [Palo Alto Networks announcement](https://www.sec.gov/Archives/edgar/data/0001327567/000132756726000030/ex992pressrelease_november.htm), 18 Nov 2026 (older)
19. [Thinking Machines, TinkerBench](https://thinkingmachines.ai/news/tinkerbench/), 18 Dec 2026; [task list](https://huggingface.co/datasets/thinkingmachines/tinkerbench)
20. [Applied Compute customer quotes](https://www.appliedcompute.com/), undated, read 23 Dec 2026: only source for Semgrep, Clay, DoorDash and Cognition, and for Decagon training its own models; no test data
21. [Anthropic notice](https://www.anthropic.com/news/expanding-safeguards-ai-research), 18 Dec 2026

IBS Software: [AWS post](https://builder.aws.com/content/3M3qbpsx4uluLIabWHYbVjfPsDt/should-your-portfolio-companies-fine-tune-their-own-ai), 13 Nov 2026 (older), told by the supplier.
