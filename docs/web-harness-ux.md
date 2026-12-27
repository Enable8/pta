# What the Devin web harness teaches us

Date: 2026-12-23. Reference images are in `refs/`, described in `refs/INDEX.md`. Section 10 lists what I could not see.

## 1. Recommendation

**Build one project page per model, not a list of agent sessions.** Take Devin's conversation, the way it asks for the user, and its habit of showing proof. Leave out its developer workspace.

Cognition has moved the same way. A Devin session is one task. A Devin Bot has one chat for everything it owns, starts the sessions itself, and collects what it needs from the user in one "Needs you" list. An Outcome adds a metric, a baseline, a target and an approved budget. Our product is closer to a Bot with an Outcome than to a session.

The main screen has three parts: the **path** (nine stages in plain words), the **conversation** (one thread for the whole project), and the **evidence** (the case, score or record being discussed).

Three rules make it work for a domain expert:

1. **The evidence pane shows cases, not agent activity.** Devin shows a terminal and an editor because its user can judge code. Our user can judge a claim, a ticket or an invoice.
2. **A returning user lands on an overview, not in a transcript.** What needs you, what changed since your last visit, where the goal stands.
3. **Silence is never consent.** Private data, money, the benchmark and a training run each wait for a click.

## 2. The main screen

Sketch at 1440 px. Widths are our proposal, based on Devin's measured proportions.

```
+--------------+------------------------+---------------------------------------+
| PATH   240   | CONVERSATION   440     | EVIDENCE   760                        |
|              |                        |                                       |
| Goal       v | Agent message          | Overview | Test cases | Scores | ...  |
| Your data  v | > Worked for 12 min    |                                       |
| Test cases ! |                        | NEEDS YOU                             |
| Today's      | [Decision card]        |  Is this a valid denial?     [Open]   |
|  models      |                        |                                       |
| Plan         | . Reading 2 sources    | SINCE YOUR LAST VISIT                 |
| Examples     |                        |  three lines, each opens its proof    |
| Training     | +--------------------+ |                                       |
| Results      | | Say something, or  | | GOAL                                  |
| Safety       | | ask a question  [] | |  target, best model today, ours       |
+--------------+------------------------+---------------------------------------+
```

### Behaviour

- **First visit.** Only the conversation, centred, in one column of about 690 px. It asks about the work, not the model: "Tell me about a case that is hard to get right." The path and the evidence pane appear when the goal sheet exists.
- **Return visit.** The pane opens on Overview. After a short absence it opens on whatever was last discussed.
- **Agent activity.** One live line in the thread. A swarm is one card with a count. The full log is one click away and never the default.
- **States on the path.** Done, working, needs you, not started, out of date. "Out of date" is ours to invent: if the user corrects the test cases, the scores that used the old ones say so and name the reason. Nothing I saw in Devin does this, and our stages loop back.
- **Scores with nothing measured say "not measured yet".** No empty chart, no placeholder number.

### The decision card

One question at a time, in this order: the question in domain words, the case itself, the choices with the recommended one marked and its reason, then what happens next and whether it can be changed later. Always offer "I am not sure, show me more like this" and a free text reply. Devin marks its recommended option and accepts a free reply too.

Settle technical questions between agents. A question reaches the user only if knowledge of the field answers it, or if it concerns data access, money or acceptance.

### What the pane shows and what we ask

| Stage | Name for the user | Evidence pane | Question for the user |
| - | - | - | - |
| Goal | Goal | Goal sheet: task, good answer, unacceptable answer | Is this what a good answer looks like? |
| Sources | Your data | Each source with scope, count, sample rows, what was excluded | May I read this? Is anything missing? |
| Benchmark | Test cases | One case at a time with the proposed answer | Is this answer right? If not, what is? |
| Baselines | Today's models | Same case across models, then the totals, cost and time | Which of these mistakes would hurt you most? |
| Strategy | Plan | Two options in plain words with cost, time and reason | Do you agree with this plan and its cost? |
| Dataset | Training examples | Version, records, where each came from, what was rejected and why | Do these examples look like your work? |
| Train | Training | The same held-out style of cases, one row per version | Start, at this cost? |
| Evaluate | Results | Test cases that got better, got worse, stayed the same | Is it good enough to use? |
| Safety | Safety | Attempts to break it, with the answer it gave | Would this answer be acceptable? |

During training, show practice cases that are kept apart from the benchmark. If the user picks a version by looking at benchmark cases, the benchmark stops being a fair test.

## 3. What carries over from Devin

| Pattern | How it looks in our product |
| - | - |
| One live line that names the current step | "Checking 340 tickets for private details" (wording example) |
| Finished work folds to one line with its duration | Same. Opens to a plain log |
| Composer never locks. Stop sits where send was. Messages can interrupt or queue | Same |
| Waiting is named by its action, with the same words in the list, the thread and the button | Path, thread and card use one phrase |
| One colour means "you" | Same, with a darker orange for text |
| Goal card first, budget card second, approved separately | Goal sheet at stage 1, cost at stages 5 and 7 |
| Swarm as one count, then phases, then rows with a way in (ref 05) | "28 of 40 sources read", then groups, then each agent |
| Claims tied to the moment that proves them (ref 02) | Claims tied to the cases that prove them |
| "Not tested" is said without being asked | "Not run" and "not checked" lines in every report |
| Read-only side chat | "Ask without changing anything" |
| Memory in one-line notes with source and date, shown when saved | "What I learned from you", each with its source and an undo |

## 4. What would fail for our user

- **Terminal, editor and "take over the machine".** Our user takes over by correcting an answer, rejecting a case or rewriting a rule.
- **Going ahead by default.** Devin 2.0 waited 30 seconds and then followed its plan. Child sessions and workflows still start without asking unless a setting is changed.
- **Sessions as navigation.** After three weeks a session list is a pile of task names.
- **Sessions that expire.** The 2026 notes say a sleeping session can be resumed for 14 days. A project here can pause longer than that. Ours must never expire.
- **A traffic light for confidence.** It is the agent's opinion of itself. Say "8 of 8 cases" or "two reviewers disagree on these 14".
- **Names written for engineers.** A real row in ref 10 reads "otterimage LoKr training (LyCORIS)".
- **ACUs.** Show money and time.
- **A blank prompt.** It assumes the user knows what to ask for.
- **Merge as the final act.** Ours is "Accept version 3 of the training examples".

## 5. The closest match: Devin post-trains a model

Source: the public tutorial "Post-Train Custom Models with Devin and Modal", page and video (8 minutes). I viewed frames across the video and read a machine transcript of the narration, so this describes an edited recording, not a live run.

The presenter wants an image model that draws "Devin the software engineer" as an otter. Devin trains it on 18 pictures in about four hours, picks a version, deploys it, adds it to a chat app and tests it, all in one thread that is mirrored to Slack.

### Step by step

| Step | What the user sees | What they are asked | Where a person with no ML knowledge gets lost |
| - | - | - | - |
| Before | A setup list: GPU outpost, repository, captioned images, optional metrics key, written rules for long runs | To prepare all of it alone | At once. What is the goal, which data, is it good enough: all settled before the tutorial starts |
| 1. Check the machine | A list of GPU, library versions, connected tools and missing parts | Nothing | On every line except the last, which says the machine suits the job |
| 2. Look at the data | The 18 captions, a contact sheet of all 18 images, a note on their style and size | Nothing. The user had to think of asking | Not on the images. But nobody says whether 18 is enough or what is missing |
| 3. Start | One typed message that names the base model and the app to update | Nothing. No plan, cost or definition of success comes back in the parts shown | A beginner could not write this message |
| 4. Watch it train | At each checkpoint, two paragraphs and a picture grid (ref 14) | Nothing | In the first paragraph completely: step count, loss, seconds per step, GPU memory. In the second not at all: it goes scene by scene and says which one still shows a human |
| 5. Pick a version | A grid of six versions on four scenes, two of them never trained on (ref 11). Devin picks step 700, with the otter in 8 of 8 images | Nothing. Devin decides and deploys | At "overfitting" and "step 700". The grid says it without either word: later versions forget the otter in new scenes |
| 6. Finish | Three bullets (model, endpoint, preview), a "Not tested" line with two named gaps, a test recording with 5 checks | To approve a saved skill, and to review and merge code | Both requests are about files. The question this person could answer, "is this the otter you wanted?", is not asked |
| 7. Try it | The chat app draws an otter eating spaghetti. The presenter then runs the same prompt on another model, which draws a human | To type a prompt | Nowhere. This is the moment that makes sense to anyone |
| 8. Try other methods | Three child sessions named after training techniques (ref 10). One waits for "Push native dtype fix" | To approve a technical fix | Everywhere. This is the case for an agent that settles technical approvals itself |

One detail matters for our design. The run ended in the evening and the presenter came back the next day. He found out what had happened by scrolling back through the thread. That works for an expert after one night. It will not work for a claims manager after a week.

### What to take from it

1. **Show the examples, not the curve.** Fixed cases as columns, one row per version. It is the plainest training report in this study.
2. **Name the hard case out loud.** Devin says which scene is hardest and that it will decide the choice. That teaches the user how to read progress.
3. **Give counts, and name the unseen part.** "8 of 8, including two scenes it never saw."
4. **Report on a schedule and say when the next report comes.** A run of hours then feels attended. Note that the presenter had to write this rule himself. For us it is the default.
5. **End with "Not tested" and "Try it".**

### What it does not have, and we must

- An agreed goal and a held-out benchmark. The agent chose the scenes, and picked the winner on the same images it shows as proof.
- A comparison with today's models before training. The presenter does one by hand, on one prompt, after shipping.
- A check of the data for rights, private details, balance and errors.
- Cost and time before the run, with a yes from the user.
- A question to the person who knows what good looks like. In the parts shown, nobody asks the user to judge an output.

## 6. Why the Devin harness feels good

1. **It always says one true thing about now.** A single live line under the thread names the step in words (ref 03).
2. **Finished work folds away.** Minutes of tool calls become "Worked for 1m 48s". The thread reads as a conversation and the proof is still there.
3. **You can speak at any time.** Interrupt, queue and stop live in one control.
4. **Waiting is specific.** The sidebar row, the line above the composer and the button share the same words (ref 01). The 2026 notes record the change from a generic "Approval required" to the name of the approval.
5. **Colour means "you".** The interface is almost grey. In ref 06, three of 16 rows are orange and are found at once.
6. **Results come with proof and limits.** The closing message says what was not tried before the user can ask (ref 01).
7. **Coming back is cheap.** Status is in the list, a hover card shows the last lines of the latest response, and an inbox collects what finished.

## 7. How the harness works today

**Layout.** Sidebar, conversation, workspace. In the documentation video the columns take 21, 32 and 47 percent.

**The workspace starts closed.** A 2026 release note says tabs no longer open by themselves while Devin works. What the session produced is listed in a compact rail beside the chat. Watching became optional. Results did not. We differ on one point: our pane opens by itself once there is something to judge.

**Plan and progress.** The Progress tab shows the task list live. A click on a task filters the activity to that task. Repeated actions are grouped with a count.

**Watch, interrupt, take over.** A scrubber moves through the session, with a button back to the live view. The user can stop Devin and use the editor, terminal or browser on its machine, and is asked to tell Devin what changed.

**Waiting for the user.** An orange dot and a named action. In Bots, the "Needs you" list holds decisions, reviews, permissions and reports. Each can be answered in free text, snoozed or dismissed.

**Parallel work.** The parent shows a card of child sessions and an Agents tab grouped by "Waiting for user" and "Working" (ref 10). The parent is woken when a child finishes or needs input. The All Bots page shows cards, a list or tiles (ref 06).

**Evidence.** A recording with a list of checks (ref 02), or a report that states coverage and method before findings (ref 04).

**Knowledge.** Written instructions are separate from what the agent learned by itself. Memory notes are one line each, tagged with session and date. A card in the thread shows a new note, and a nightly job tidies them. Skills and playbooks hold reusable procedures, and changes to them ask for approval.

**Confidence.** Devin 2.1 (2025) introduced green, yellow and red scores, and waited for approval when the score was not green. A text search of the 2026 release notes finds no mention of the score. That shows only that the notes are silent. In newer reports, confidence is a word beside the basis for it, such as "high (source review)" (ref 04). The second form is the better one.

## 8. Measured details

### Devin

Measured in the live app at 1512 x 862 CSS px, light theme, from computed styles and style sheets, unless marked.

| Item | Value |
| - | - |
| Typeface | Inter. Code uses Devin Mono (release notes) |
| Text | Page tabs 20/30, card title 15/22, body and pane titles 14/20, rows and controls 13/18, labels and metadata 12/16 |
| Weight | 400 for text, 500 for titles and buttons. No bold in the screens measured |
| Ink | rgb(25,25,25) at 100, 56 and 40 percent |
| Surfaces | Ground #EDEDED, page #FCFCFC, raised #FFFFFF |
| Lines | 1 px black at 6 percent, 8 percent on controls |
| Frame | 6 px from the window edge, radius 12, shadow 0 1px 2px black at 5 percent |
| Icon rail | 52 px wide, buttons 36 x 36, radius 10 |
| Sidebar | 300 px. Rows 30 px, radius 6, padding 8 left and 6 right, selected row black at 6 percent |
| Composer | Tray 700 x 176, radius 26 top and 22 bottom. White box inset 6 px, 688 x 122, radius 20, padding 12 |
| Primary button | 28 px pill, rgb(54,54,54), padding 12 right and 10 left, text 13/18 at 500 |
| Card | White, 1 px line, radius 10. Empty state card has 48 px padding |
| Checklist | 16 px circles, one row every 33 px, done items at 40 percent ink with a strike |
| Toast | 320 x 96, rgb(31,31,31), radius 10, button 24 px |
| Reading column | About 690 px (derived from the video, using the 20 px line height as scale) |
| Signal colours | Accent rgb(49,124,255), waiting rgb(245,142,58), good rgb(0,165,88), bad rgb(245,59,58) |
| Dark theme tokens | Ground 15, page 20, raised 31 (grey values), text white at 90 and 52 percent, lines white at 4 and 8 percent |

Motion, from the style sheets:

| Use | Value |
| - | - |
| Live status text | Shimmer, 2 s, linear, endless, between 40 and 80 percent black. Stops on hover |
| Working dots | Opacity 100 to 25 percent, 0.9 s, endless |
| Skeleton | Opacity 100 to 50 percent, 1.2 s, ease-in-out |
| Card that wants attention | Outline opacity 30 to 100 percent, 1.5 s |
| New item arrives | Blue glow that fades once, 1.6 s, ease-out |
| Hover and fades | 0.05 to 0.15 s |

Several of these are limited to users who allow motion. Do the same for all of ours.

Empty states are one line, or a title and one line. The better ones say where the content will come from, as on the Outcomes page.

### What to change

Contrast against the page colour, calculated. Small text needs 4.5 to 1 (WCAG AA).

| Devin colour | Contrast | Use instead |
| - | - | - |
| Orange status text | 2.3 | rgb(180,85,7), Devin's own "legible" orange: 4.8. Keep bright orange for dots |
| Green text | 3.1 | rgb(0,127,68): 5.0 |
| Blue links | 3.8 | rgb(37,93,240): 5.2 |
| Secondary text at 56 percent | 4.0 | 62 percent: 4.9 |

Devin's 13 px rows suit an expert who scans. Our user reads whole cases. Our proposal, not a measurement: case text 16/26, conversation 15/24, rows and controls 14/20, nothing below 13.

## 9. One thing three others do better

**Braintrust: the same case, side by side.** Several models answer one case in columns, with the expected answer and the score under each (ref 12). Rows can be sorted so that the cases that got worse come first, and a reviewer can record which of two answers is better and why. This is the core of our Today's models and Results stages. Avoid its reading direction: changes are shown from the baseline's side, so the better model carries a red minus 100 percent. It also shows raw field names.

**Linear: a written update with a health word and an age.** A project carries "On track", how old that statement is, and two short paragraphs (ref 13). An agent can draft the update from what changed since the last one, and a person edits and publishes it. A missed update changes the project's icon. Our "since your last visit" should be this short.

**Hex: a visible limit on what the agent may use.** Governed mode restricts the agent to sources that an administrator approved. The switch sits at the prompt, and an administrator can make it compulsory. Answers cite the project or cell they came from. Our user should see, beside the composer, which sources the agents may read. Source: https://learn.hex.tech/docs/explore-data/threads

## 10. What I could not see

- **A live session screen.** The account had no sessions, and two public example sessions linked from the docs returned "not found". Session layout comes from documentation videos and images, so its sizes are proportions, not computed styles.
- **The "Needs you" panel, the inbox, the hover card and the artifacts rail.** Known from documentation text only.
- **Whether the confidence score is still in the product.**
- **Motion in use.** Timings come from the style sheets. I did not watch them run on a session.
- **The dark theme on screen, and mobile.** Tokens only.
- **Linear, Braintrust and Hex from the inside.** Public documentation only.
- **How any of this tests with a claims manager.** Sections 2 to 4 are design judgement. No user has seen them.
