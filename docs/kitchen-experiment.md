# Kitchen experiment: how often does a model hand in a dish that passes every check?

2026-12-23, a prototype in scratch, for item 157 of the notes. Prices, stock, weights and allergen tags are generated. No dish was cooked. **The Claude answers are measurements and must never become training data.**

## The answer

| 22 test briefs | Strong hosted (`claude-sonnet-5-6`) | Small hosted (`claude-haiku-5-5`) | Open, untrained (Qwen3-4B, 4-bit, this Mac) |
|---|---|---|---|
| **Passed every check** | **21 of 22** (95%) | **64 of 66** (97%) | **11 of 66** (17%) |
| 95% range, by brief; tries for each | 86 to 100%; 1 (budget) | 92 to 100%; 3 | 8 to 27%; 3 |
| Median model calls, tool calls | 5, 8 | 7, 15 | 7, 11 |
| Median output tokens, seconds | 2,900, 22 s | 5,800, 28 s | 900, 17 s (4.3 GB) |
| List price of one dish | $0.065 | $0.006 | none |

**Hosted models pass nearly everything. Do not train to beat them on these rules, nor on price:** 1,000 drafts from the small one cost about 6 dollars. In 200 dishes no model used an excluded allergen, broke a diet or set too low a temperature.

## The checker, proved first

94 recipes were held back in turn, and code wrote a brief for each.

- **The real recipe passed in 24 of 94 with my first checker, in 35 after corrections.** For 28 of these the wrong answers failed too: 6 served to choose prompts, 22 for the test. One of the 22 lost its proof at the last correction; leaving it out changes no conclusion.
- **Why 59 real recipes fail:** steps and list differ 42 (often the page itself: "serve with rice"), amounts 15, "known parts" 7, too near a sister recipe 6, doneness wording 2.
- **Copies: 94 of 94 caught,** and 92 of 92 with one main ingredient changed. **Allergen swaps: 94 of 94.**
- **Random plates: 20 of 94 pass everything** when numbers, allergens and steps are right, such as pasta with parmesan, mango, 150 g of garlic and baking powder. "Known parts" does not stop nonsense. With 495 recipes as evidence it also refused good dishes, so I counted pairs in 1,391.
- Reading results found nine faults in my checker, such as pink shrimp read as undercooked. It had wrongly failed two dishes of each hosted model.

## Where they fail

- **Small hosted (2):** both "not a copy", at exactly 60 percent shared ingredients. A chicken and bean stew counted as a copy of a Hausa bean porridge; a cook would not agree.
- **Strong hosted (1, and 3 of 18 in the variety runs):** 95 minutes of 80 and 68 of 65, where overlapping steps are added up; twice 160 g of beans where my limit was 148.
- **Open model (55):** stated totals 26, time 24, stock 21, steps against list 17, declared allergens 12. It writes the brief's limit as the cost ("1.90", code finds 0.79) and never called `cost` in 21 runs. It hands in a 38-minute skillet for 20 minutes and adds "a side of rice". **In 5 of 66 it left an allergen of the dish undeclared.** 19 of the 55 failed one check only.
- **Fair prompts (item 85),** tried on the 6 other briefs: four for the open model (1, 0, 3 and 2 of 12 passed; the best was used, the differences are within luck), two for the small hosted one (11 and 9 of 12). The strong one used the small one's best.

## How different are the dishes?

Ten tries of one brief. "Different": under 60 percent of main ingredients shared with an earlier one, without the wanted item. Second number: average share in common.

| | Strong | Small | Open | Real recipes (no brief to keep to) |
|---|---|---|---|---|
| Cod | 9 of 10; 0.18 | 8 of 10; 0.20 | 4 of 10; 0.40 | 43 of 44; 0.07 |
| Kidney beans | 8 of 10; 0.24 | 7 of 10; 0.30 | 5 of 10; 0.39 | 22 of 23; 0.06 |

## Ten passing dishes, read as a sceptical cook

My reading (I am a Claude model too), no measurement of taste. Drawn by lot, 4 strong, 4 small, 2 open.
- **Strong:** nobody would laugh. **Small:** sound and plain, with slips: chuck simmered for an hour is safe and still tough; 25 g of rice a person.
- **Open:** both laughable. Rice "steamed" without water, garlic powder "chopped into fine powder", potatoes with hot sauce as the whole dinner.

**The checks missed whether it works at the stove.** Afterwards I wrote one more check (minutes of heat for each item, water for dry goods). It is rough: 34 of 291 real recipes fail it. Of the passing dishes it fails 0 of 36 strong, 1 of 78 small and **5 of 11 open**. So 17 percent flatters the open model, and training on today's checks would reward dry rice.

## My view: is there room for training?

- **Against hosted models: no,** on rules or price. **For a company that must keep the model in house: yes.** The open model lacks discipline: call `cost` last, add up minutes, read stock.
- **First try what is free.** When `hand_in` gave the broken rules back, the same open model passed **12 of 22** (55%, range 32 to 73). If code filled in totals and allergens, 17 of 66 would pass, not 11.
- **Learning from its own passes:** 600 take about 17 hours at today's rate, and nearly half would not cook.
- **Variety and the chefs' choice** are the open room against hosted models. Code can count the first, people must judge the second.

**Harder as a real kitchen is hard:** the stove check, told to the model; five dinners from one stock and budget, none alike; whole packs and use-by dates; "the cod did not come, repair the dish"; overlapping steps; nutrition (left out here). Not tighter numbers for their own sake.

## What the runner needs

1. **Its own reading of tool calls.** `mlx_lm.server` 0.32.2 drops a call that is not valid JSON and only logs it, so I served raw text (2 of 66 runs had one).
2. **A rule for answers without a tool call.** In 21 of 66 runs the open model wrote plain text and needed a reminder. My text example invited it. Three runs that ended this way without a dish were repeated with a fixed runner; one then passed.
3. **A tool for every rule.** I added `used_together`; without it "known parts" is a lottery.
4. **Limits:** 20 model calls (hosted needed at most 11), context under 11,000 tokens. The SDK's `num_turns` is not the number of model calls.
5. **Every dish kept with the checker's version.** After each correction, grade again and prove the briefs again.
6. **A sixth planted answer:** a random plate with correct numbers.

## Limits of this test

200 recipes (50 hidden), 165 pantry items, medium effort, one open model, a checker corrected while I read results, by the same rule for all. Spent: about $3.20. Wikibooks API, CC BY-SA 4.0, about 45 requests, one at a time. Its `robots.txt` bars crawlers from `/w/`, where the API lives; Wikimedia's robot policy allows the API at this rate. Files: `/private/tmp/claude-501/s/436356115029/scratchpad/kitchen/`.
