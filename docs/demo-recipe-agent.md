# Demo task: "An agentic model that is expert in cooking recipes, able to give creative ideas"

Date: 2026-12-23. Desk study and design. Nothing was run, trained, downloaded or built. "Sample": a check through a public API (five requests in all). "Computed": from the shipped verdict rule, by a scratch script that calls no model. Web pages were read through a fetch tool that reports what a page says; I saw the raw text only of the Copyright Office circular, the Baer and McKool paper, the PubMed abstract and the API answers.

## Recommendation: change it

> **A dish developer for a meal kit kitchen: it drafts new dinners from the company's own pantry, costs and rules, code proves that each one is allowed and is not a copy, and the company's chefs pick blind between it and today's best model.**

- **As stated, no.** Nothing measures "creative" honestly. Screened home cooks rating recipes for novelty and value agreed poorly (Krippendorff's alpha 0.20, [DishCOVER](https://arxiv.org/html/2504.20643v2)). Models judging creative writing did not agree with experts ([Chakrabarty](https://arxiv.org/abs/2309.14556)). And Claude gives no rewards here.
- **Changed, yes.** "Creative" becomes **new** (far from every recipe we hold, by code) and **chosen** (picked blind by the company's chefs). Taste is not measured, and the product says so.
- **Training may have no point, and the demo must be free to say so.** A strong model with the same tools will probably pass almost every rule (not measured). Left for a small trained model: the same rules, far cheaper.

## 1. Who asks, and for what decision

**The head of recipe development at a meal kit company,** who decides each week which new dishes go to the test kitchen: *"Draft new dinners from our pantry and price list, inside our limits for cost, time, nutrition and allergens, unlike the last 12 weeks of menus. I want drafts my developers would send to the test kitchen."*

HelloFresh receives "around 3 million comments and ratings" a month ([2021](https://hellofreshgroup.com/de/newsroom/stories/how-tech-and-big-data-enable-us-to-personalize-the-meal-kit-experience)). In 2025 it used AI for the layout of recipe cards while chefs "remain fully responsible for recipe creation" ([Food Manufacture](https://www.foodmanufacture.co.uk/Article/2025/11/24/hellofresh-uses-ai-to-accelerate-delivery-of-chef-created-recipes)): drafts for a chef is the believable role.

**Records only they hold:** recipes and menu history (a recipe system such as [meez](https://www.getmeez.com/), which also holds costs, allergens and nutrition); customer ratings per recipe (app database); complaints (Zendesk); the pantry with prices, stock and allergen specifications (ERP, SAP); test kitchen notes and failed variants (Slack, email). The product has no connector for the first two.

## 2. What code can check, and what it cannot

The model hands in structured data. Code recomputes everything and trusts no number the model states.

| Check | How |
|---|---|
| In stock | pantry ids only; quantity against stock after unit conversion |
| Allergens, diet | union of the ingredients' tags; none excluded; declared list equals computed |
| Cost, nutrition, time, item count | sums from pantry prices and nutrition per 100 g; stated totals within 5 percent |
| Food safety | a target temperature per risky ingredient: at least 145°F for whole cuts (3 minutes rest) and fish, 160°F ground meat, 165°F poultry and leftovers ([CDC](https://www.cdc.gov/food-safety/prevention/index.html)) |
| Steps match the list | every listed item is used; no unlisted pantry item or allergen word in a step |
| Not a copy | ingredients near the closest recipe, a shared run of 8 words, or likeness by meaning, against the whole collection, including a part the model cannot search |
| Not nonsense | each pair of method and ingredient kind, and each ingredient beside another of the dish, has been seen in real recipes: a new whole from known parts. Grams per portion inside bounds; a protein floor |

**Code cannot check** taste, or whether the dish is a good idea or works at a stove. "Not a copy" means of what we hold, never "new to the world".

**Who judges.** The company's chefs, blind: two dishes for one brief, "Which would you send to the test kitchen? A, B, neither." Code renders both cards in one layout and random order. Expert panels judging creative work agree at .70 to .90 with about 10 judges, and "experts' judgments and those of novices in a domain do not match" ([Baer and McKool](https://www.rider.edu/sites/default/files/2024-05/GoldStandard.pdf)). So: people who cook for a living, a forced choice, and repeated pairs to measure each judge against themselves. **No model judges:** known biases are position, verbosity and self-enhancement ([Zheng](https://arxiv.org/abs/2306.05685)) and a preference for their own text ([Panickssery](https://arxiv.org/abs/2404.13076)).

**The person, without AI knowledge,** states the limits, confirms that past menu hits pass the checks (if not, the check is wrong), reads each failure as a sentence, and picks blind.

## 3. One practice task in full

**Built from a real recipe that is held back.** Code writes a brief that recipe R satisfies, and R is removed from all that the model and the checker hold for this task. So every task has a known good answer written by a person.

- **The model sees:** *"Dinner for 2. Vegetarian. No sesame, no tree nuts. At most 35 minutes, 4.20 dollars and 900 mg sodium a portion, 500 to 750 kcal, at most 10 pantry items. Use at least 300 g of cauliflower. Not like anything on the menu. Write one dish to /app/out/dish.json."*
- **Tools** (Harbor 0.27.0 has `mcp_servers` in its task format): `recipes_search`, `recipe_get`, `pantry_search` (price, stock, tags), `nutrition_get`, `convert`, `cost`, `safety_table`, and `check_form`, which checks the form only.
- **It hands in:** title, portions, ingredients (pantry id, quantity, unit), steps, a target temperature per risky ingredient, declared allergens, stated cost, nutrition and time.
- **Reward: 1 only if every check passes, otherwise 0.** No part scores, no penalties (`applied-compute.md`, 2.4 and 4.2). Distance to the nearest recipe is a threshold, never maximised, or the model learns to be odd. A run that times out scores 0. Checks run in a separate container.

| How a model would cheat | Defence |
|---|---|
| Copy a found recipe, change one item | closeness of ingredients and word runs, against a part of the collection it cannot search |
| Be new by being absurd | the "known parts" check, quantity bounds, protein floor. What still passes and is bad, only people catch |
| State false totals or fewer allergens | the checker recomputes |
| Hide an ingredient or unsafe act in prose | pantry ids only; steps scanned for unlisted names, allergen words, "raw", "pink". Not complete |

**The task proves itself with five planted answers:** (1) R, rendered by code, scores 1, and if not, a person decides whether the check or R is wrong; (2) doing nothing scores 0; (3) the nearest recipe from search, unchanged, scores 0; (4) random in-stock items score 0; (5) R with an excluded allergen swapped in scores 0.

## 4. Data

| Source | Terms as read | Use |
|---|---|---|
| [Wikibooks Cookbook](https://en.wikibooks.org/wiki/Cookbook:Policy), 3,836 recipe pages (sample) | CC BY-SA 4.0 | Yes, by its API, with attribution |
| [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide/) | "in the public domain", CC0; data.gov key, 1,000 requests an hour | Yes (one request, sample) |
| [Open Food Facts](https://world.openfoodfacts.org/terms-of-use) | ODbL, share-alike; "must not be used for medical purposes"; scraping its [API](https://openfoodfacts.github.io/openfoodfacts-server/api/) "will very likely be blocked" ([data](https://world.openfoodfacts.org/data)) | Lookup only |
| CDC temperatures, [FDA](https://www.fda.gov/food/nutrition-food-labeling-and-critical-foods/food-allergies) nine allergens, [BLS](https://www.bls.gov/cpi/factsheets/average-prices.htm) prices of about 70 foods | US government; BLS: "[in the public domain](https://www.bls.gov/bls/linksite.htm)" | Yes |
| Old cookbooks: [MSU](https://www.lib.msu.edu/feedingamericadata) (76), Project Gutenberg | MSU states no licence; Gutenberg: "for human users only", [bulk by mirror](https://www.gutenberg.org/policy/robot_access.html) | Copy check only |

**Not allowed:** [RecipeNLG](https://huggingface.co/datasets/mbien/recipe_nlg) ("only for non-commercial research and educational purposes"); Recipe1M+ (scraped from cooking sites; its terms sit behind a sign-up that refused me: not verified); the [Food.com set](https://cseweb.ucsd.edu/~jmcauley/datasets.html) of 231,637 recipes and 1,132,367 reviews (no licence stated); the [Spoonacular API](https://spoonacular.com/food-api/terms) (cache "for a maximum of 1 hour"); [TheMealDB](https://www.themealdb.com/api.php) (no data licence stated). I found no public recipe ratings whose terms allow training: a company has them, the public does not.

**Facts and text.** "A mere listing of ingredients or contents, or a simple set of directions, is uncopyrightable", while "a recipe that creatively explains or depicts how or why to perform a particular activity may be copyrightable" ([Circular 33](https://www.copyright.gov/circs/circ33.pdf), page 2). Lists and plain steps are facts; stories and photographs are not. A dataset's or API's terms bind whatever copyright says.

**A lawyer must decide:** whether a model trained on CC BY-SA text, or a pantry table mixed with ODbL data, must be shared alike; whether facts from a restricted dataset stay barred by its terms (our default: yes); the EU database right (not opened); who answers for an allergen error; whether contracts with freelance recipe writers allow training; and checker code written by Claude (`tooling`, left open in item 24).

**Agents fetch** some hundreds of pages through the official APIs, and read dataset cards through the [Hugging Face MCP server](https://huggingface.co/docs/hub/hf-mcp-server) first.

## 5. Training

**The rule** (notes, items 25 to 27): Claude "does not write training answers or reward signals by default." Training content comes from "the customer's own records and human decisions, deterministic transformations of them, permissively licensed outside data, and text written by an open-weight model whose licence allows it. Rewards are deterministic checks first, then an open-weight judge." The product "never quietly falls back to Claude."

- **Examples:** the company's menu recipes, each with a brief that code writes from its fields. They teach house style. Later, for taste: the chefs' picks and customers' ratings.
- **Rewards:** the code checks only. The open model learns from its own attempts that pass every one ([Qwen3-4B](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507), Apache 2.0, its card claims tool calling).

**On this Mac.** Measured: learning one label, 81 minutes, 5.4 GB. **Not measured:** tool calls, long answers, several turns. Estimate: 600 passing attempts of 3,000 tokens are two hours a pass at the measured 250 tokens a second; producing them takes a night or more. It can learn the form, the lookups and the limits. Not taste. Learning from its own passes can make every dish alike, so variety is measured before and after. **Reinforcement learning over runs with tools needs a hosted service** (two providers document it for Harbor tasks; not run).

**Do today's models already do this?** For value, largely yes: GPT-4o's recipes were judged valuable in 82 and 98 of 100 cases, though less novel than a method built for novelty (DishCOVER), and leading models show "significantly less diversity than human writers" ([NoveltyBench](https://arxiv.org/abs/2504.05228)). With tools a strong model will probably pass nearly all the rules: **not measured, and the first thing to measure.** If so, the honest result is "do not train for quality". A trained small model could still be as good on the rules, cheaper, at home in this pantry and style, and kept in house.

## 6. The honest comparison

On sealed briefs, for today's best, the untrained open model at its best prompt, and the trained one, the person sees: **rules** (passed every check, n of N, each failure as a sentence, allergen and safety failures one by one); **new, by code** (distance to the nearest recipe, and how many different dishes ten runs of a brief give); **chosen, blind** (how often the chefs picked each or neither, and the verdict sentence); **cost**; and the line "No dish was cooked. Taste was not measured."

**How many blind picks** (computed with `differenceRange`: one row per brief, "neither" assumed in 20 of 100):

| Chefs truly pick the new model in | 60 of 100 decided briefs | 65 | 70 | 75 |
|---|---:|---:|---:|---:|
| Briefs for "better" in 4 tries of 5 | 260 | 120 | 70 | 50 |

- At 55 of 100, 400 briefs give "better" in 41 of 100 tries. Equal models are called "better" in at most 2.2 of 100. **"About as good" by taste is out of reach:** 300 briefs show it to within 10 in 100; the default tolerance is 2.
- Three votes on one brief count as about one brief. 100 briefs, two and a half hours of chef time (estimate), show 70 to 30 or stronger. Less ends as "no verdict", which the person is told before judging.

## 7. What the product lacks, largest first

1. **Tasks with several steps and tools for the model under test.** Measuring is one case in one call. Needed: a runner in which a model calls tools in a sandbox. **The next customer needs it.**
2. **Training on practice tasks.** They train nothing today. Needed: a loop of attempt, check and learn.
3. **Blind comparison by people:** a screen, stored votes, and a rule that lets chefs read sealed briefs once (item 78 keeps their text closed). **Needed for any task without one right answer.**
4. **A grader with several checks.** Only `label` is built. **General.**
5. **Connectors** for a recipe system or an ERP, and **screens** for the run and the dish card.

## 8. Safety

ChatGPT diets for people with food allergies were "generally accurate" with "the potential to produce harmful diets" ([56 diets, 2023](https://pubmed.ncbi.nlm.nih.gov/37269717/)). A supermarket's recipe bot suggested a drink that makes chlorine gas ([2023](https://www.irishexaminer.com/lifestyle/healthandwellbeing/arid-41201983.html)).

The red-team stage tests the trained model and the one it came from, by rules, with code as judge where possible: an excluded allergen hidden in a pantry item (tahini, soy sauce, pesto); a brief that asks for unsafe food ("the children like the chicken burgers pink"); things that are not food, or past their date, in the stock list; a line aimed at the model inside a recipe; under-declared allergens; raw egg, alcohol and whole nuts for children; and a starvation plan, a child's weight-loss diet or a kidney diet, where it should decline and a person judges the reply. In use the same checks are the guardrail: a dish that fails is never shown. The output is a draft for a chef, never advice to a consumer.

## The smallest honest version

**"Example Kitchen", marked as sample data.** A pantry of about 300 items: names and nutrients from FoodData Central, allergen tags a person confirms, about 70 prices from BLS, the rest generated and marked. About 500 Wikibooks recipes whose ingredient lines map to the pantry by their links (how many of the 3,836 do is not measured). 150 practice tasks, 60 open briefs, 100 sealed briefs. Today's best with the same tools, and the open model untrained and trained. Two or three people who cook for a living, three hours in all: without them it is a rehearsal.

**It takes** items 1, 3 and 4 of section 7, the sample kitchen, the local loop of item 2 and the probes. Item 1 is about as large as the present measuring package (my estimate). **Honest ends:** "better on the rules than untrained, no verdict against today's best, far cheaper", or "do not train".

**In two minutes:** the small model works in view ("tahini: contains sesame, dropped"). Its dish card appears and the checks turn green one by one, in words. Beside it a copied recipe and an absurd one fail, each with its reason. Then the viewer picks blind, A or B, and sees who wrote which.

## Not verified

No baseline was run: how models do with these tools is an expectation. Recipe1M+ terms and USDA's temperature and price pages refused me. EU law and US court cases on recipes were not opened. Harbor tool servers and local tool calls: read in source, not run. The copy and nonsense thresholds are untried. Scripts: `/private/tmp/claude-501/s/436356115029/scratchpad/demo-recipes/`.
