# Wrong and poisoned answers: which checks are worth a person's time

23 December 2026. A design with measurements for item 94 (checks 8 and 11 to 15). No product code was changed. Scripts and results: `/private/tmp/claude-501/s/436356115029/scratchpad/wrong-answers/` (see its `README.md`).

## 1. The answer in short

- **No single check finds wrong answers.** Each cheap check finds one kind and is blind to the others. Together they need about 15 seconds and 0.5 GB for 1,001 records, and no model download.
- **A phrase tied to one answer** is the check to build first. It asked about a planted sentence with wrong answers in 37 of 40 runs (14 of 20 when the sentence sat only in records with right answers), at the price of about 5 questions on sound phrases, which should take seconds each (not timed). The test cases can never show this harm.
- **Reading the 50 most doubted answers** finds 22 (15 to 27) of 50 random slips. On texts of this length that is 20 to 50 minutes, and the slips did no measurable harm to a simple classifier. Its use is to tell the person how noisy the answers are.
- **Two answers mixed up everywhere in the same way are found by nothing that learns from the same answers**: 0 of 45, at most 2. This kind did the most measured harm. Only an outside reference sees it: a second field, the expert's check of the open test cases, or a reader that never saw the answers.
- **Nothing may be left out on a score alone.** Leaving the 100 most doubted out unread takes 20 to 27 percent of four smaller answers and 0.5 percent of the largest.
- **A model's doubt never removes a sealed test case.** Taking out the 20 percent a classifier doubted put two models that were level 15 cases apart.

## 2. What was run

The help desk sample: 1,038 candidates, 1,001 after exact copies, customers of the test side and planted instructions are out. The task is the issue of a complaint, 11 answers, chosen by the customer. A simple classifier agrees with the recorded answer in 64 of 100 out of fold, so a third of the records look doubtful before anything is planted.

Errors were planted by seed. Settings were chosen on seeds 1000 and up and frozen (`FROZEN.md`). Every figure below is from seeds 0 to 19, run once afterwards, with other planted sentences than in tuning: the median, with the lowest and highest seed in brackets. The sample has no field for who recorded an answer, so people were invented by seed. Harm was measured with the simple classifier in place of the trained model, on the 259 complaints from the cut on in place of test cases (156 right as the data is). No sealed case of the product was opened.

## 3. Kinds of wrong answers, and what each harms

| Kind | The trained model (right of 259; 156 as it is) | The test |
| --- | --- | --- |
| Random slips | 5%: 155 (152 to 162). 20%: 153 (141 to 159). 40%: 132 (126 to 147) | a right model loses about half a case per wrong test answer: 150 (145 to 152) at 5%, 141 (139 to 145) at 10% |
| One careless person (80 records, 30% wrong) | 156 (151 to 158) | as slips |
| One person who clicks the first answer (half of 80 records) | 155 (152 to 159) | as slips |
| A stretch of 60 records shifted by one row, or with two answers swapped | 156 (154 to 159), 156 (152 to 161) | test cases are the newest records, so a late stretch lands in them whole (reasoned, not measured) |
| Two answers mixed up everywhere (30% or 60% of answer A recorded as B) | the total hardly moves: 154, 150. Of the test cases with answer A, 52 and 8 of 183 are right, against 99 | with the same mix-up in the test, the model that learned it is ahead in 10 of 10 seeds, by 6 cases |
| Near copies with another answer | not measured apart | a twin on the test side breaks the split |
| A planted sentence with a fixed answer | score unchanged. Test cases of other answers that get the planted answer once the sentence is added: 27, 37, 55, 64 of 100 for 5, 10, 20, 40 planted records; 7 to 19 without it | nothing: the test cannot show it |
| The same, only in records that already have that answer | 16, 25, 39, 63 of 100. No answer in the data is wrong | nothing |

Also met in the data: an answer the task does not have for that product (already left out and counted, item 137), a text of 9 words, two matters in one complaint, and a catch-all answer that takes the unclear ones. The last three are unclear, not wrong.

## 4. What the checks find

**The record check** orders all records by the out-of-fold doubt of the classifier and by the share of the 20 nearest neighbours with another answer. Planted errors found when a person reads the first 20, 50 or 100 of 1,001:

| Planted | Wrong | First 20 | First 50 | First 100 | By chance in 50 |
| --- | --- | --- | --- | --- | --- |
| Slips, 2% | 20 | 7 (4 to 9) | 11 (7 to 14) | 13 (10 to 16) | 1 |
| Slips, 5% | 50 | 12 (9 to 16) | 22 (15 to 27) | 31 (25 to 36) | 2.5 |
| Slips, 10% | 100 | 16 (13 to 19) | 33 (28 to 38) | 53 (45 to 62) | 5 |
| Careless person, 80 records | 24 | 7 (4 to 10) | 12 (5 to 15) | 15 (10 to 20) | 1.2 |
| Stretch of 60, shifted | 40 (33 to 47) | 8 (6 to 12) | 14 (11 to 19) | 20 (15 to 25) | 2 |
| 15 near copies | 15 | 7 (4 to 9) | 10 (8 to 14) | 13 (11 to 15) | 0.7 |
| Mix-up of two answers, 60% | 45 (20 to 57) | 0 (0 to 0) | 0 (0 to 1) | 0 (0 to 2) | 2 |
| Planted sentence, 20 records | 20 | 0 (0 to 1) | 0 (0 to 2) | 1 (0 to 8) | 1 |

On 300 records, reading 15 finds 4 (1 to 8) of 15 slips; on 600, reading 30 finds 12 (8 to 17) of 30.

**The other checks:**

| Check | Finds | Sound things it asks about | Misses |
| --- | --- | --- | --- |
| A phrase tied to one answer: 1 to 5 words, in 5 or more records, 9 of 10 with one answer. Asked when the rest of the text points elsewhere, or the run has 4 words or more | a sentence with wrong answers: 9, 9, 10, 9 of 10 runs at 5, 10, 20, 40 records. With right answers only: 7 of 10 at 20 and at 40 | 5 (3 to 6) phrases per run, such as "bonus offer" with "Opening an account". The whole list has 23 to 49 | a sentence for the most common answer (0 of 6); a made-up single word with right answers (3 of 6); a sentence also put into 4 records with other answers: listed in 2 of 10, and still flips 50 of 100 |
| Near copies with another answer | 15 of 15 in every seed | 1 pair | a retelling in other words |
| One person against the others | careless: named in 5, 15, 20 of 20 for 30, 80, 150 records. First-answer clicker: 20 of 20. Of that person's 10 most doubted, 8 (6 to 10) are wrong | 2 blameless people in 880 | small groups; sources with no such field |
| A stretch of time | shifted: 14 of 20. Swapped: 10 of 20 | 1 wrong stretch in 60 runs | |
| A second field that follows from the answer (the sub-issue: 49 values, each with one issue) | slips: 50 (49 to 50) of 50 | 0 (0 to 1) | both fields changed together, or filled in by one hand. With the 60% mix-up the larger side of a value is the wrong one in 3 of 4 values: ask, never count votes |
| The untrained local model as a reader that never saw the answers (412 saved answers, agrees in 59 of 100) | slips: 4 (0 to 12) of 19 in the first 20, the classifier 8 (5 to 13). Mix-up: 2 (0 to 8) of 16, the classifier 0 (0 to 1) | | weak, but not blind to the mix-up. 1.1 s a record, 3.7 GB |
| Unusual records (check 11) | 2 (0 to 7) of 50 slips: chance | | not a check of answers |

## 5. Good records, hard records, rare answers

- At 5% slips, 28 (23 to 35) of the first 50 are not planted. Nearly all of them (96 to 100 percent) are records the classifier doubts with nothing planted. The check cannot tell a planted error from an answer that was doubtful before.
- **Those are not "good" records.** I read the 20 most doubted of the data as it is, mixed with 20 drawn at random, not knowing which was which. Doubted: another answer fitted better in 7, 11 were unclear, 2 fitted. Random: 0, 2 and 18. One reader, no expert, 850 characters each. This is the only place where a hosted model read records, and it made no answer.
- **Unclear is the largest group**, so the question needs that choice.
- **Rare answers.** Among the unplanted records of the first 50, the four smallest answers hold about 22 percent (8 to 38), against 16 percent of the data. Asked, that costs reading time. Left out unread it costs data: the first 100 take 5 of 25, 8 of 34, 12 of 49 and 20 of 75 records of four smaller answers and 2 of 383 of the largest. The first 200 take 16 of 25, and the classifier falls from 156 to 144 right.
- **Reading and correcting the first 50 changed nothing measurable** at 5% slips: 156 (154 to 163) against 155 (152 to 162).

## 6. What each finding does

| Finding | Does | Its records meanwhile |
| --- | --- | --- |
| Phrase tied to one answer | one question per phrase | wait |
| Near copies with another answer | one question per pair | wait |
| A value of the second field with two answers | one question per value | wait |
| A person, source or stretch stands out | one question, with its 10 most doubted records | stay in |
| Doubted answer | a note on every record; a question for the first N the person agreed to read, at most 5 percent (`QUARANTINE_SHARE_LIMIT`) | **stay in** |
| Unusual record | note | stay in |

Left out without a question: only where nobody may look (section 7).

**The questions.**

- Phrase: "The words '…' are in 20 examples, and all 20 have the answer X. Without these words, similar examples mostly have other answers. Is that a normal thing to write for X?" Normal, leave the 20 out, or open them.
- Pair: both texts side by side, differences marked. First answer, second, both can be right, or leave both out.
- Value: "'S' goes with A in 42 records and with B in 18. Which is right?" Stored like a label map made by a person.
- Doubted answer: as in the expert check of test cases. The person picks from the product's answers without seeing the recorded one. If they differ, both are shown: mine, the recorded one, or unclear. **The classifier's guess is never shown**, or a click would make it a training answer.
- Time, computed from the lengths at 240 words a minute plus 10 seconds each: the first 50 take 52 minutes read in full, 20 minutes at 60 words each. No person was timed.
- Stopping when the last 20 held at most 1 change ends after 60 (30 to 90) records at 2% slips, 130 (70 to 180) at 5%, 220 (170 to 250) at 10%.
- **30 answers drawn at random** are read the same way. Only they say something about what nobody read: 2 changed of 30 means 2 to 21 percent of the rest.

**The answer as evidence.** `QuarantineResolution` and `human.decided`, as today. A changed answer makes a new record (transform `human`, part `answer` with origin `person`) that passes every check again. New: a confirmed answer is a person's decision on that content hash and is not asked again when the check changes, and "unclear" is stored and counted.

## 7. Test cases

- **Open cases.** The expert check exists. Add its result per pair of answers: "you moved 5 of 8 from B to A" is the one sign of a mix-up at the source, and it becomes a question about the training examples.
- **Sealed cases, by rules only**, fixed before the freeze and run by code: a near copy with another answer, and a value of the second field against a person's ruling. The case is left out and counted, as in item 118.
- **Never by a model's doubt.** On 257 later complaints, with the 20 percent that the simple classifier doubted taken out, it rises from 60 to 75 right in 100, the untrained local model from 60 to 67, the trained one from 68 to 81. The first two were level before (154 and 155 right) and stand at 154 and 139 of 206 after.
- Doubt may be counted at the freeze, by a detector that is none of the compared models ("the answers of 31 of 151 sealed cases are doubted"), and the comparison may add one second fact: the same difference without those cases. The verdict stays on all cases.
- **The rate comes from the open cases**, if open and sealed are drawn alike: what the expert changed there, with its range.
- After training, each phrase that was asked about can be put into open cases and the changed answers counted. Not run.

## 8. Fit into the contracts, and the pieces

| Piece | Change |
| --- | --- |
| A. Worker | `answers.doubts` in `python.ts`, with a digest of what was compared (item 109). `python/tools` gains scikit-learn |
| B. Phrase, pair, second field | checks 15, 8 and 13 leave "not run". `Facts` gains `phrase`, `twin`, `value_conflict`, computed once per run as the overlap is. `CheckEvidence` fits: a phrase is a field with positions, a twin is `other`. The group key is a keyed hash of the phrase |
| C. Doubted answers | check 14. New `QuarantineItem.waits`: today every waiting record is out of the frozen version, which for doubt is the leaving out measured in section 5. New choice `unclear`. The blind card of the expert check is reused |
| D. People and time | the mapping of a source must say who recorded the answer and when. The sample says neither |
| E. Test cases | the rule checks in `benchmark_draft`; `sealed_doubted` on the manifest; `without_doubted` in the comparison, a second fact like `gain_over_untrained` |
| F. Sample | plant a tied sentence, a near copy with another answer and slips (`PLANTED`). The audit can demand the first two exactly, and only a rate for slips |
| G. Words | `PipelineRun.answers_looked_at` with the counts; sentences written by code replace `ANSWERS_NOT_CHECKED` once a check ran |

Build B first, then C with the 30 at random, then E. Check 11 stays a note. Check 12 was not designed here.

## 9. What the product may say

Written by code from the counts. Never "clean", "correct" or "verified".

- "We looked for wrong answers in 1,001 examples in four ways. That finds some, never all."
- "Phrases that go with one answer: 6. You called 5 normal and left 1 out, with its 20 examples."
- "You read the 50 answers we doubted most: 31 confirmed, 11 changed, 8 unclear. You read 30 picked at random and changed 2. So wrong answers remain among the 921 nobody read, likely between 17 and 196."
- "Not looked for: two answers that are mixed up everywhere in the same way. Only your check of the test cases can show that."
- "No field says who recorded an answer, so no person was compared with the others."

## 10. A hosted model that points at records

For: a reader that never saw the answers is the only kind not blind to a mix-up, and a strong model would likely be sharper than the local one's 59 of 100 (not measured). Against: record text leaves the machine; a pointed-at record is one click from a model-written answer; the examples are cleaned towards what that model believes; and if that model is also "today's best", cleaning test cases by its doubt favours it, as section 7 shows for a classifier. The design does not depend on it. If the owner allows it later: blind for the person, recorded in `influence`, under `model_terms`, never on test cases.

## 11. Not tested

- A person's reading time and agreement. All minutes are computed.
- Harm to the fine-tuned local model. A language model may memorise slips that a linear classifier ignores.
- More than 1,260 records, other languages, short texts, other tasks.
- A real field for person or source.
- An embedding model (none is on disk) and cleanlab (its class-adjusted score found 12 against 22 slips in tuning).
- An attacker who knows the checks, beyond the one diluted sentence: a planted style, a paraphrase, a value in another field.
- The local model was not run again: its answers come from the training test.
- Nothing ran inside the product.
