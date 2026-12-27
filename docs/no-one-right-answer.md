# Tasks without one right answer (item 48): the plan

25 December 2026, read against `land15/frozen`. Nothing is built, no model was called. It builds on `docs/design/kinds-of-tasks.md`.

The person sees one letter and two replies, says which one they would send, and at the end sees how often they took each model, beside its price.

## 1. The way from the goal to the result

| Step | Works as it is | Refuses or breaks today | New |
| --- | --- | --- | --- |
| Goal | the kind `text` exists | only `label` is open (`kinds.ts:12`), refused before the card (`wish.ts:42`) | open `text` |
| Your data | fetching, permissions; Gmail and Outlook bring "what we answered" | the request written by code knows only lists (`request.ts:144`) | a recorded reply is optional |
| Tests | drawing by lot, erasing | only the grader `label` (`draft.ts:185`); no recorded answer, no test case (`records.ts:227`) | a grader "a person judges"; a recorded reply is kept apart, never as the expected answer |
| Today's models | asking, prices, limits, where records may go | 64 tokens for an answer (`runs.ts:34`); "exactly one of these" in the instruction | room for a reply, the same for all; one place that reads a reply, for the person only. The text is kept already, tied to its case, and is erased with it |
| Judging | order, sides and luck of item 31; the sentences in `compared.ts`, not in use yet | pairs are picked by "most right today" | a list of its own, in rounds of 20 |
| Result | price per 1,000 cases | the steps end on counts of "right" (`ends.ts`, `compare.ts:1173`) | "taken in x of y" |

**The picture:** across, the price per 1,000 replies; up, how often the person took the model. More than two models are each compared with the same one, or their points do not belong in one picture. A missing or cut-off reply stays in the list and is shown as it is.

**"Trained" means here:** the model has learned how your people write and what they usually offer. It knows only what stands in the letter and can make up the rest. No number says how right it is.

## 2. What the person judges, and how long it takes

- **Before a training, one round of 20:** your people's reply against one of today's models. It takes the place of today's check of 30 answers. Somebody who takes the model's reply more often would train towards replies they like less. We show the counts and no verdict.
- **Optional:** a round between two of today's models.
- **After a training:** the new model against today's, on closed cases nobody has read.

A reply seen once is recognised, so each comparison needs unread letters: 120 set aside, 60 open and 60 closed. With fewer, the page says what is still possible.

**Minutes for 20 pairs, worked out and not timed:** about 36 with letters like the sample (204 words on average) and replies of 80 words; about 18 for a dish from a list of ingredients (30 and 60 words). The reply lengths and the 30 words are assumed. Reading speed: 238 words a minute (Brysbaert 2019, from search results); deciding: the product's own guess. `compared.ts` says 30 pairs take half an hour; with the sample's letters it is about 53 minutes. The person can stop and go on another day.

**What 20 can show.** Today a list is fixed before the start, because whoever goes on until the counts look good finds a difference that is not there. Up to three rounds of 20 therefore need a stricter mark:

| After | Needed for one model | Shows, if truly taken in 8 of 10 | in 7 of 10 |
| --- | --- | --- | --- |
| 20 | 16 | 63 in 100 | 24 in 100 |
| 40 | 28 | 96 | 60 |
| 60 | 40 | over 99 | 79 |

The table holds when the person chooses in every case. With 3 in 10 "both", "neither" or "can't tell" it is 36, 81, 96 and 12, 37, 60. Without a real difference, luck passes the mark in at most 5 of 100, also when the counts after a round change how somebody answers (with today's mark, looked at three times: over 10). Below it the page says: "Luck alone can explain this difference."

**With three of today's models there are two pairs,** the first model beside each of the others. Both pairs hold the first model on the same 60 letters. Whoever read its reply to a letter in both would know who wrote it, so only one comparison goes on at a time. After the end of the first one the names show. The second one is then only half blind, and the page says before its start: "You already know replies of one of these models by name."

What the two pairs show, reckoned and not measured with people (25 December, `shownBy` in `packages/contracts/src/rounds.ts`). With two pairs the mark is stricter than in the table above. The person chooses in every letter:

| Letters for each pair | Both pairs without names | Shows, if truly taken in 8 of 10 | in 7 of 10 | Price |
| --- | --- | --- | --- | --- |
| the same 60, one pair after the other (three rounds) | no | over 99 in 100 | 69 in 100 | as now |
| 30 each (rounds of 20 and 10) | yes | 77 | 29 | as now |
| 60 each, from a test of 120 | yes | over 99 | 69 | twice as many replies from every model |

**Decided by the coordinator on 25 December:** the first way. The third one is on the list of ideas, and nobody builds it now.

**When too few letters can tell two models apart, the end of a comparison says that.** Only a letter in which the person took one of the two counts for it. In up to 6 such letters (up to 7 with two pairs) no count is enough, not even one model in all of them. The page then says, for example: "You chose one of the two in 6 letters. That is too few to tell them apart."

## 3. What a model may learn from

- **Only replies that people of the company wrote.** We ask once: "Did people write these replies?" Only a clear yes trains. "Sent from our mailbox" proves nothing, it can be an automatic reply.
- **Never a model's reply,** also not one the person took. The choices are a measurement.
- The checks that need a list of answers cannot run on free text, and the page of the examples says so.
- **Without recorded replies** the way ends at "today's models, chosen by you". The goal card says so at the start.

## 4. Personal data and orders to the AI

- **In the letter:** the page marks the line: "This reads like an order to an AI. Look whether a reply follows it." The search found 21 of 100 such letters in our test, so no mark never means "safe". Replies are plain text without links or pictures, and are sent nowhere.
- **In a model's reply:** today one phone number holds the whole answer back. Here only that place is covered, on both sides alike.
- **In your people's replies:** today a found detail is covered inside the example, and the model would learn to write the cover. Proposal: such a reply stays out and is counted before the yes. The search does not find names (0 of 3 in our test), so the request says: "The model can repeat a name from these replies."
- **Not fully blind:** a person may recognise a colleague's style. The page says so.
- The tries on misuse read an answer from a list (`gradeProbe`). Until that is rebuilt, Safety says "not measured yet".

## 5. The pieces, each useful alone, in this order

| | A person can then | Owners | Enough as a stand-in |
| --- | --- | --- | --- |
| **A** | set such a goal, compare two of today's models in one round, see count and price, with the marks of section 4 | architect (kind, grader, reply, rounds), agents (goal card), data (optional reply), eval (cases, asking, judging), designer | the sample's letters; a model with fixed replies |
| **B** | go on to rounds two and three, add models, see the picture | eval, designer | the same |
| **C** | compare their people's replies with a model's | data, governance, eval, designer | the sample mailbox; a language model wrote its replies, and the page says so |
| **D** | train on their people's replies and judge the new model | governance, train, eval, designer | a stand-in trainer and small cases in tests; the sample mailbox must give 0 examples |
| **E** | see the tries on misuse, use the model on new letters (54) | eval, designer | a model with fixed replies |

A is the largest and stays closed until its last part is in. A real check of C and D needs a real mailbox, and so the user's yes.

## 6. To decide before A

1. Open the kind when it works up to "today's models, chosen by you", before D? The design opens a kind only when it works to the result. *Proposal: yes, that is a result, and the card says that training is not possible yet.*
2. Up to three rounds of 20 with the stricter mark, instead of one fixed list of 30? *Proposal: yes.*
3. Replies with a found personal detail stay out of training? *Proposal: yes. If that is more than half of a real mailbox, we look again.*
4. May a person train without the round of 20? *Proposal: yes, as with today's check, and the result carries a mark.*
