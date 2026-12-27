# Can a small open model, trained on this Mac, get better at sorting complaints by issue?

Measured on 23 December 2026 on the owner's Mac. Everything here was run unless it says "not run". Scripts: `docs/research/local-training/`.

## 1. Answer

**Yes, by a modest amount. Not enough to match Sonnet.**

| On the 258 newest complaints | Correct | Share |
| --- | --- | --- |
| Always the most common issue | 86 | 33% |
| The most common issue for the product | 97 | 38% |
| Simple classifier, text only (the one in `learnability.py`) | 149 | 58% |
| Simple classifier, answers limited to the product's issues | 157 | 61% |
| Qwen3-4B, untrained, with the best prompt we found | 156 | 60% |
| **Qwen3-4B, trained** | **175** | **68%** |

- Trained against untrained: 41 cases fixed, 22 broken. Exact two-sided sign test p = 0.023. The gain is 7.4 points, and the 95% range is wide: 1.4 to 13.3.
- Trained against the better simple classifier: right alone on 36, wrong alone on 18, p = 0.020.
- **On the 100 cases that Sonnet also answered there was no gain:** untrained 66, trained 65, Sonnet 76. Sonnet alone was right on 13 of them, the trained model alone on 2, p = 0.007.
- **The gain is mostly in the common issues.** Averaged over the 11 issues with equal weight, the untrained model gets 60.2% and the trained one 60.6%.
- Cost: 81 minutes of training and 5.4 GB of memory at the peak. Answering takes about 1 second per case and 3.9 GB.

**The prompt mattered more than the training.** The same untrained model scored between 23 and 91 of 155 validation cases depending on the prompt (section 4). With the prompt that was used for Haiku, training would have looked like a huge success, and that claim would have been false.

**The product trains without a list of answers in each row. That was measured later and works as well:** 106 of 155 validation cases, against 105 with the list (section 13).

### Added by the coordinator: Haiku and Sonnet asked again, fairly

Run after this report, on the same 100 cases: the prompt of section 3, one case per call, the full text, through the local Claude login. Answers read by exact match with a listed issue. Script: `fair_baselines.py`.

| On the 100 shared cases | Correct | Before, with the poor prompt |
| --- | --- | --- |
| Haiku 5.5 | **51** | 14 (one per call), 31 (25 per call) |
| Sonnet 5.6 | **73** | 76 (25 per call) |
| Qwen3-4B untrained, best prompt | 66 | |
| Qwen3-4B trained | 65 | |

- Trained against Haiku: right alone on 27, Haiku alone on 13, sign test p = 0.04.
- Trained against Sonnet: right alone on 6, Sonnet alone on 14, p = 0.12. So the lead of Sonnet that section 1 calls significant (p = 0.007) is not significant with the fair prompt.
- Cost at list price: 0.03 dollars for Haiku, 0.54 for Sonnet.
- These are 100 cases, not 258, and the claims about Sonnet and Haiku elsewhere in this report use the older answers.

## 2. Setup

| | |
| --- | --- |
| Machine | Apple M4 Pro, 24 GB, macOS 27.2.1. In normal use: Docker, a browser, editors and other agents were running |
| Software | Python 3.12.11, uv 0.11.25, `mlx-lm` 0.32.2, `mlx` 0.33.0, `transformers` 5.27.1, `huggingface-hub` 2.8.0, `scikit-learn` 1.10.0, `numpy` 2.5.5, `pandas` 3.1.2 |
| Model | `mlx-community/Qwen3-4B-Instruct-2507-4bit`, revision `50d427756c6b1b2fe0c0a10f67fbda1fc8e82c1b` |
| Weights | `model.safetensors`, 2,263,022,417 bytes, SHA-256 `2a73c6c248601ab904e035548abd8e6abb65ea27dcb5f342fb0a8910eb44173f` (checked) |
| Where | `data/runtime/cache/huggingface`, used as `HF_HOME`. 2.1 GB on disk. The download took 81 seconds |
| Trained adapter | `data/runtime/cache/feasibility-adapter`, 29 MB |

### Licence (files read, not a legal conclusion)

- **The MLX conversion has no licence file.** A request for `LICENSE` answers 404. Its model card says `license: apache-2.0`, names `Qwen/Qwen3-4B-Instruct-2507` as the base and links to that repository's licence.
- **The original has one.** `LICENSE` in `Qwen/Qwen3-4B-Instruct-2507` (revision `cdbee75f17c01a7cc42f958dc650907174af0554`) is the standard Apache License 2.0 text, ending with "Copyright 2024 Alibaba Cloud". We saw no added conditions. The repository lists no `NOTICE` file.
- What the text asks of anyone who passes on the model or a changed version: include the licence, say which files were changed, keep the copyright notices. It gives no right to the Qwen name as a trademark.
- Open for a lawyer: whether an adapter file alone counts as a derivative work. Shipping the licence and a note of the change with it covers both readings.

## 3. Data

`prep.py` makes the same split as `docs/research/task-probe/learnability.py`: 1,370 rows, sorted by day and complaint id, newest 20 percent for testing, only issues with at least 20 older cases.

| Part | Cases | Received |
| --- | --- | --- |
| Training | 878 | 2017-04-24 to 2018-01-05 |
| Validation (newest 15 percent of the older side) | 155 | 2018-01-05 to 2018-02-19 |
| Test | 258 | 2018-02-19 to 2018-04-30 |

- **Copies across the split: none.** Compared by five-word sequences after removing case, digits, punctuation and the `XXXX` masks. A pair counts as a near copy when half of all sequences are shared, or 80 percent of the shorter text. Training to validation 0, older side to test 0. Inside the older side there are 5 pairs, inside the test cases 3.
- **Every issue belongs to exactly one product:** 5 to checking or savings, 6 to cards. "Closing an account" and "Closing your account" differ only by product. The product is known at intake, so both models are offered only its issues. No test case has an issue outside its product's list.
- Texts longer than 768 tokens were cut at the end: 65 training, 10 validation and 15 test cases. The longest text has 2,709 tokens.
- No model wrote any training text. A row is:

```text
user:      Product: <product>
           Consumer complaint narrative: <text>

           Reply with only one of these issues:
           - <issue>
           - <issue> ...
assistant: <recorded issue>
```

"Product" and "Consumer complaint narrative" are column names of the source file. The line "Reply with only one of these issues:" was written by an agent for this test. The loss covers only the answer, so the model never learns to produce that line, but the product must record its origin (item 51 of the notes).

## 4. The untrained model needs a fair prompt

All on the 155 validation cases, same model, no training:

| Prompt | Correct |
| --- | --- |
| Probe wording, list of all 11 issues before the text (as used for Haiku, one case per call) | 23 |
| Field names, list before the text. The model replied "Issue: ..." and the label score suffered | 29 |
| Probe wording, only the product's issues, before the text | 47 |
| Short prompt plus one training case per issue as examples | 82 |
| **Short prompt above, list after the text** | **91** |

For comparison on validation: always the most common 61, the simple classifier limited to the product 102.

**This casts doubt on the Haiku baseline.** Its 14 of 100 came from the wording that also took this model down to 23 of 155. In 59 of the 100 replies Haiku named an issue that does not exist for the product. Sonnet did that in none, but it saw 25 cases per call. Ask both again with the final prompt, one case per call, before showing any comparison. Not run: this task was not to call Claude.

## 5. How answers were scored

The same way for both models. For each case, `score.py` computes the probability of every allowed issue followed by the end of the turn, and takes the highest. An answer outside the list cannot occur. One case per call.

The free reply was recorded as a check. It matched the recorded issue in 153 test cases untrained and 173 trained. The untrained model named a listed issue in 237 of 258 replies, the trained one in all 258. So the trained model can be used through an ordinary chat server without restricting the answer.

## 6. Speed and memory

First 20 steps, batch of 4, 16 layers, rank 8:

| Setting | 20 steps | Peak (MLX) | Note |
| --- | --- | --- | --- |
| Stock mlx-lm loss, gradient checkpointing | about 157 s | 5.88 GB | plus 150 s for each pass over the validation cases |
| Loss computed on the answer only | 135 s | 5.35 GB | the stock loss computes 151,936 scores at every position and throws them away |
| Same, 8 layers | 101 s | 5.17 GB | quality not measured |
| Same, no gradient checkpointing | stopped | | **swap grew by 5.4 GB within 15 seconds and our guard stopped it** |

- **Always use gradient checkpointing on a 24 GB Mac.**
- **mlx-lm 0.32.2 does not group rows by length, though it means to.** `CacheDataset.itemlen()` returns the number of keys in the row, not its tokens. Batches are padded to whatever long row they contain. Grouping by real length cut the work per pass from 536,428 to 333,292 tokens.
- During the final run the lowest free memory was 39 percent, swap fell from 17.6 to 16.2 GB, and macOS never left the normal pressure level. Most of that swap was there before we started.
- Speed varied with what else the Mac was doing: 3.6 to 9.8 seconds per step. The final run handled about 250 tokens per second. **Show time as tokens divided by measured tokens per second, not as steps.** A step on short placeholder text says little about a step on real rows.
- Scoring: 1.1 seconds per case (median) on the test cases for both models, 0.66 when the Mac was quieter. Peak 3.7 GB untrained, 3.9 GB trained.

## 7. Two training runs

Both: LoRA, rank 8, scale 20, 16 layers, batch 4, 660 steps (3 passes), learning rate 5e-5 falling to 5e-6 along a cosine, 20 warm-up steps, seed 0.

**Run 1 had a format flaw, found on validation.** When mlx-lm renders a finished chat, this model's template puts an empty `<think></think>` block in front of the answer. The prompt used when answering does not have it. The model learned to say the block first. The two block tokens never got past about 50 percent probability, so they added constant noise to the loss. Run 2 renders the prompt exactly as at answering time, then adds the issue and the end of the turn. It also groups rows by length.

| | Run 1 | Run 2 (final) |
| --- | --- | --- |
| Total time | 113 min | **81 min** |
| of which training steps, validation | 94, 20 | 67, 14 |
| Seconds per step, average | 8.5 | 6.1 |
| Peak memory (MLX) | 5.38 GB | 5.38 GB |

### Learning curve of run 2 (measured)

| Step | Training loss since the last row | Validation loss per token | Validation correct of 155 |
| --- | --- | --- | --- |
| 0 | | 1.290 | 91 |
| 110 | 0.304 | 0.228 | 89 |
| 220 | 0.183 | 0.226 | 84 |
| 330 | 0.150 | 0.177 | 105 |
| 440 | 0.134 | 0.169 | 105 |
| 550 | 0.111 | 0.165 | 101 |
| **660** | 0.101 | 0.166 | **105** |

- Run 1, scored after its empty block: 106 at step 220, 104 at 440, 101 at 660.
- **Accuracy levels off at 101 to 106 of 155.** The differences between those checkpoints are noise.
- **After one pass the model was worse than untrained** (84 against 91). Stopping early without checking validation would have shipped a worse model.
- Step 660 was chosen before any test case was scored: tied best count, lowest validation loss among the ties.
- Step 330 reached the same count at half the steps, about 40 minutes.

## 8. Test result by issue

The test cases were scored once, after the choice was written down. Sections 1 and 8 come from that one pass.

| Issue | Cases | Right, untrained | Right, trained | Named by untrained | Named by trained |
| --- | --- | --- | --- | --- | --- |
| Managing an account | 86 | 58 | 75 | 78 | 106 |
| Closing an account | 28 | 20 | 21 | 30 | 27 |
| Problem with a lender or other company charging your account | 23 | 5 | 1 | 15 | 3 |
| Opening an account | 22 | 14 | 18 | 20 | 27 |
| Fees or interest | 20 | 13 | 11 | 16 | 14 |
| Other features, terms, or problems | 20 | 7 | 10 | 11 | 16 |
| Getting a credit card | 15 | 7 | 13 | 9 | 17 |
| Problem caused by your funds being low | 15 | 9 | 9 | 31 | 11 |
| Problem with a purchase shown on your statement | 11 | 10 | 9 | 19 | 15 |
| Problem when making payments | 10 | 9 | 6 | 23 | 18 |
| Closing your account | 8 | 4 | 2 | 6 | 4 |
| **All** | **258** | **156** | **175** | | |

- It gained on "Managing an account" (17 more) and "Getting a credit card" (6 more). It lost on "Problem with a lender" (5 right became 1), "Problem when making payments", "Fees or interest" and "Closing your account".
- **About half of the gain may be only knowing how common each issue is.** After the fact, we fitted one offset per issue on the validation cases and applied it to the untrained model's saved test scores: 165 of 258, against 156 and 175. This is exploratory: it was thought of after seeing the result.
- **More examples of the same kind did not help the simple classifier.** Adding up to 9,987 complaints about other companies, all older than the validation cases, moved it from 102 to 101 of 155. That points to unclear labels as the limit, not too few examples. Not tried with Qwen.

## 9. For the engineers

### Serving

**One running `mlx_lm.server` can answer with both models. No restart is needed.** It holds one model at a time and loads the other when asked.

| Request to `/v1/chat/completions` | What answers |
| --- | --- |
| Server started with `--adapter-path`, `"model": "default_model"` | trained |
| Same server, `"model": "<path of the base model>"` | untrained |
| Server started without it, `"model": "<base path>", "adapters": "<adapter folder>"` | trained |
| Server started without it, `"adapters"` set but no `"model"` | **untrained. The adapter is ignored without an error** |
| Adapter folder that does not exist | HTTP 404 |

- The first two rows fit `ensureServing`, which returns one `model` string. For a third model, use the third row or restart (ready in 1.0 to 1.3 seconds).
- The first reply after a switch took 0.7 to 3.2 seconds, later new prompts 0.35 to 1.2, once 2.8. Switching on every request: 8 replies in 4.6 and 9.3 seconds in two tries. So score all cases with one model, then all with the other.
- Repeated prompts come back in about 0.1 seconds from the server's prompt cache. Do not measure speed with a repeated prompt.
- The process grew from 2.5 to 4.9 GB after switching back. Not investigated.
- Set `HF_HUB_OFFLINE=1`. The server loads whatever `model` names, so a wrong name could otherwise start a download.
- A download of a pinned revision leaves no `refs/main`, and loading by name then fails offline. We fixed our cache by running `hf download` once more without a revision. Loading by folder path always works.

### Progress and stopping

- **Progress can be read through a callback.** `on_train_loss_report` and `on_val_loss_report` receive plain dictionaries. Call `mlx_lm.lora.train_model`, or `mlx_lm.tuner.trainer.train` if you also want your own loss and rows, as `train.py` does.
- `train_model` does not seed numpy, which decides the order of the rows. `lora.run()` does. Call `np.random.seed(seed)` yourself.
- **To stop, raise an exception from the callback.** Tested. The trainer does not save at that moment, so save in the callback first.

### Resuming

`mlx-lm` saves only the adapter. Tested with 12 short steps, stopped after 6 (`resume_check.py`):

| Resumed with | Loss at steps 7 to 12 | Largest weight difference from the unbroken run |
| --- | --- | --- |
| Unbroken run | 1.92, 1.85, 1.96, 2.00, 1.44, 1.46 | |
| Adapter only (what `--resume-adapter-file` does) | 1.85, 2.67, 2.06, 1.60, 1.64, 1.79 | 0.0030 (the largest trained weight is 0.0033) |
| Adapter, optimizer state and position in the data | 1.92, 1.85, 1.96, 2.00, 1.44, 1.46 | **0** |

With the adapter only, the step count, the learning rate schedule and the order of the rows start again. Save `optimizer.state` next to the adapter and skip the rows already used. The resumed trainer still counts from 1, so add the offset to the reported step.

### Rows

- Render the prompt with `add_generation_prompt=True`, then add the answer and `<|im_end|>`. Do not let the template render the answer for this model.
- Rows over `max_seq_length` are cut at the end, which removes the answer. `train.py` stops instead.

## 10. What this means for the demo

1. **The loop works on this Mac**, with real training, real progress and a measurable gain.
2. **Say what it is:** "The trained model sorts 68 of 100 complaints as recorded. Untrained it was 60." Beside it, show that Sonnet did better on the shared 100 cases (76 against 65). It does not meet the owner's bar of beating every other model, or of matching the best for less money.
3. **Under the product's own verdicts** (item 60) this is "better" than the untrained model only if the smallest useful difference agreed beforehand was small. The range reaches down to 1.4 points.
4. **Do not train live.** Measure speed live (2 to 3 minutes for 20 steps), then open a finished run and say when it was made.
5. **Let the product try several prompts on the untrained model first**, on validation cases. Here that was worth more than training, costs minutes, and keeps the claim honest.
6. **The labels are the likely limit.** The consumer picked the issue in a form, and some issues overlap. Having a person re-label a sample would show the ceiling, and it is the step the product is built around.
7. The money argument is thin at this size: Sonnet's 100 answers cost 0.19 dollars at list price, 25 cases per call.

## 11. Not settled

- **How much the result varies from run to run.** The final setting was trained once, with one seed.
- **Haiku and Sonnet with the same prompt, one case per call.** Not run. Their present numbers are not a fair comparison with ours.
- **Whether other settings would do better:** more layers, another learning rate, a larger model, more data for Qwen. Not run. We stopped tuning when both runs levelled off at the same place. A smaller Qwen was not needed.
- **The ceiling set by unclear labels.** Not measured.
- **Speed on a quiet Mac.** All timings were taken while other work was running.
- The sample is public, so the base model may have seen these complaints before. This applies to both rows of the comparison.
- The company's name was not replaced in these texts. The product's sample will differ there, so its numbers will too.

## 12. Commands

`S` is a scratch folder, `M` the model folder below `data/runtime/cache/huggingface/hub/`, `C` the unpacked CFPB file, `L` the folder with the saved Sonnet and Haiku answers. Run from `S`, with the scripts in `S/scripts`.

```bash
uv venv --python 3.12 .venv
VIRTUAL_ENV=$PWD/.venv uv pip install "mlx-lm[train]==0.32.2" pandas scikit-learn
export HF_HOME=<project>/data/runtime/cache/huggingface HF_HUB_DISABLE_TELEMETRY=1
.venv/bin/hf download mlx-community/Qwen3-4B-Instruct-2507-4bit
export HF_HUB_OFFLINE=1; mkdir -p work runs

.venv/bin/python -I scripts/prep.py $C work $L
.venv/bin/python -I scripts/baselines.py work                                   # validation
.venv/bin/python scripts/score.py $M work val runs/val_untrained_short.json --style short   # also: examples, probe, probe11, line_first

# speed, 20 steps
.venv/bin/python scripts/train.py $M work runs/speed --iters 20 --no-validation

# the final run. Run 1 was the same with --stock-rows
caffeinate -i .venv/bin/python scripts/train.py $M work runs/main2 --iters 660 --lr 5e-5 --warmup 20 --eval-every 110 --save-every 110
# a saved step becomes usable as a folder holding adapters.safetensors and adapter_config.json
.venv/bin/python scripts/score.py $M work val runs/val_660.json --adapter runs/ck2/660       # add --lead for run 1

# once, at the end
.venv/bin/python scripts/score.py $M work test runs/test_untrained.json
.venv/bin/python scripts/score.py $M work test runs/test_trained.json --adapter runs/ck2/660
.venv/bin/python -I scripts/baselines.py work --test
.venv/bin/python scripts/compare.py runs/test_untrained.json runs/test_trained.json
.venv/bin/python scripts/hundred.py work $L runs/test_untrained.json runs/test_trained.json

.venv/bin/python scripts/serve_check.py $M work <adapter folder> 6
.venv/bin/python scripts/resume_check.py $M work runs/resume
.venv/bin/python -I scripts/offsets.py runs/val_untrained_short.json runs/test_untrained.json runs/test_trained.json
.venv/bin/python scripts/more_data.py $C work
```

`common.py` holds the prompt and the memory guard. The guard logs free memory and swap every 5 seconds. It stops the run after three bad readings in a row: under 12 percent free, critical pressure, or swap up by more than 4 GB.

## 13. The product's own format: the case, then the answer, no list

Added with work package 6, for item 87 of the notes. Run once, on the validation cases only. The test cases were not touched.

**The format of the product learns the task. No change to it is needed.**

| On the 155 validation cases | Correct, scored as in section 5 | Free reply correct | Free reply names a listed issue |
| --- | --- | --- | --- |
| Untrained, the product's prompt (the case and nothing else) | 10 | 0 | 0 |
| Untrained, best prompt (list of issues after the text) | 91 | 91 | 155 |
| Trained with a list in every row (run 2, step 660) | 105 | 103 | 155 |
| **Trained in the product's own format** | **106** | **106** | **155** |
| Simple classifier, answers limited to the product's issues | 102 | | |
| Always the most common issue | 61 | | |

The product reads free replies, so the third column is what its screens will show. Replies are read as `readLabel` reads them.

- Own format against format with a list: right alone on 8, wrong alone on 7. No difference (p = 1). By free replies 10 and 7, p = 0.63.
- Own format against the untrained model with its best prompt: 24 fixed, 9 broken, p = 0.014. By free replies 26 and 11, p = 0.02.
- It learned the names of the issues, and which belong to which product, from the answers alone.
- It is 4 cases ahead of the simple classifier. That is not a shown advantage.

**What was run.** The same 878 training cases and 155 validation cases, cut at the same length, with the settings of run 2: 660 steps, batch 4, 16 layers, learning rate 5e-5, seed 0. Only the prompt differs: `product: ...` and `description: ...`, as `renderCase` writes them. The training was done by the worker of the product (`python/train`), not by `train.py`. The adapter is in `data/runtime/cache/own-format-adapter`.

| Step | Validation loss per token, own format | Run 2, with the list |
| --- | --- | --- |
| 0 | 12.900 | 1.290 |
| 110 | 0.196 | 0.228 |
| 220 | 0.217 | 0.226 |
| 330 | 0.158 | 0.177 |
| 440 | 0.154 | 0.169 |
| 550 | 0.172 | 0.165 |
| 660 | 0.146 | 0.166 |

- 74 minutes in all, 61 of them training steps, 5.09 GB at the peak (run 2: 81, 67 and 5.38). One pass over the rows is 277,101 tokens instead of 333,292.
- Speed went from 325 to 192 tokens per second and back to 241 during the run, with other work on the Mac. This is why the product works out the time left from tokens and measures again as it goes.

**One trap for the comparison screen.** The untrained model cannot know the names of the issues when its prompt does not list them. All 155 of its free replies on the product's prompt were wrong. "Untrained against trained, same prompt" would show 0 against 106, and most of that comes from the prompt. **Compare the trained model with the untrained one at its best prompt (91 against 106), never with the prompt named `bare`.**

**Limits.** One run, one seed. Only the last step was scored, so nothing was chosen by these numbers. But the settings of run 2 and the best prompt of the untrained model had been chosen on these same 155 cases, so all counts here are a little kind. A model trained this way also answers only with issues it saw in training: a new issue cannot be added through the prompt. Not measured: the test cases, a second seed, and the other checkpoints.

Commands, from the folder `S` of section 12, with `P` the project folder:

```bash
.venv/bin/python scripts/own_format.py $M work own
PYTHONPATH=$P/python/train/src caffeinate -i .venv/bin/python -m gw_train own/job
.venv/bin/python scripts/score.py $M work val runs/val_own.json --style bare --adapter own/out/adapter
.venv/bin/python scripts/score.py $M work val runs/val_own_untrained.json --style bare
```
