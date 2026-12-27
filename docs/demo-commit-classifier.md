# Demo task: "GitHub commit classifier, telling if a commit is malicious or not"

Date: 2026-12-23. Desk study. No model was run or trained, no repository cloned, no package or archive downloaded. "Sample" marks a small check of my own through GitHub's public API without a login. "Not verified" marks the rest.

## Recommendation: change it

> **A commit checker for your own repositories: it shows how many real attacks it finds and how many false alarms it raises per 1,000 ordinary commits, and it trains a model only if today's models do not already do this well.**

- **As stated, with training, no.** Public malicious commits number in the thousands, but most are copies of a few templates. I could confirm 8 independent incidents that are still visible as commits. A model trained on this learns the templates, and no honest verdict is possible.
- **As a measuring demo, yes.** It fits the product: the first question is how today's models do. The likely end is "do not train", which the product already allows (ARCHITECTURE, section 15).
- **If the demo must show training, it needs another label** that a company has in thousands: what its own reviewers decided (section 6).

## 1. Truth: what is known to be malicious

**Package releases: very many. They are not commits.**

| Source | Count | Checked by | Licence |
| --- | --- | --- | --- |
| [OpenSSF malicious packages](https://github.com/ossf/malicious-packages) ([daily counts](https://ossf.github.io/malicious-packages/stats/all.json)) | 243,553 reports, 226,051 of them npm, **1 filed under "Git"** | contributors; wrong reports can be withdrawn | Apache-2.0 |
| [Datadog dataset](https://github.com/DataDog/malicious-software-packages-dataset) | 29,847 samples; its lists name 2,096 real packages with compromised releases | a person, each one | Apache-2.0; the original package's licence for its code |
| [GitHub Advisory Database](https://github.com/github/advisory-database) | for GitHub Actions: 0 of type malware, 4 reviewed advisories for embedded malicious code (Trivy, xygeni, reviewdog, tj-actions) | GitHub | CC-BY 4.0 |

OSV uses the same report format. Not opened separately.

**Commits in a repository: few incidents, many copies.**

| Source | What it holds |
| --- | --- |
| [Anomalicious, 2021](https://arxiv.org/abs/2103.03846) | The only research set of malicious commits I found: 15 repositories, **13 of them hit by one malware**. |
| [Megalodon, May 2026](https://safedep.io/megalodon-mass-github-repo-backdooring-ci-workflows/) | A public list of 5,718 commits in 5,561 repositories. Counted from the list: 7 commit messages, 4 author names, 2 e-mail addresses. No licence stated. **Sample: 1 of 10 is still there** |
| GhostAction | [817 repositories in 2025](https://blog.gitguardian.com/ghostaction-campaign-3-325-secrets-stolen/), one message and one file name. [772 in September 2026, more than 30,000 in October](https://nhimg.org/ghostaction-returns-2026-772-repositories) (secondary source; GitGuardian's own report not opened) |
| [ForceMemo](https://www.stepsecurity.io/blog/forcememo-hundreds-of-github-python-repos-compromised-via-account-takeover-and-force-push), [GlassWorm](https://www.aikido.dev/blog/glassworm-returns-unicode-attack-github-npm-vscode), [Mini Shai-Hulud](https://safedep.io/mini-shai-hulud-reinfection-github-repositories/), all 2026 | 240+, 151+ and 6 repositories, one payload family each. No full list for the first two |
| [CNCF catalogue](https://github.com/cncf/tag-security/tree/main/community/catalog/compromises) | 84 incidents, 23 marked "source code" and 8 "malicious maintainer". Several are thefts of code, not commits |

**Still visible today (sample):** event-stream 2018, PHP 2021, reviewdog 2025, Nx 2025, xz 2024, colors 2022, plus the Mini Shai-Hulud and Megalodon campaigns. That is 8 independent incidents. The tj-actions commit is gone. For xz and colors I only checked that the page answers. The xz payload is said to sit in binary test files, so a diff would show nothing (not verified).

Files of event-stream, reviewdog, Nx, colors and micro-app (Mini Shai-Hulud) are under MIT. PHP, xz and MaaFramework have other licences. Two showed no licence file where I looked. Who could license the attacker's own lines is an open question.

## 2. The harmless side

- **Which commits.** Ordinary commits from the same repositories before the incident, and from similar ones, touching the same kinds of file: workflows, install scripts, package lists. Include the hard ones: new dependencies, encoded test data, first-time authors, and the commit that *removes* an attack.
- **"Harmless" means "nobody has reported it".** Take commits at least a year old and let the expert check a part.
- **Limits.** [60 requests an hour without a login, 5,000 with one](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api); [a search returns at most 1,000 results](https://docs.github.com/en/rest/search/search). One commit is one request, so 1,000 commits fit in an hour with a token of the demo's own.
- **Terms.** The [Terms of Service](https://github.com/github/docs/blob/main/content/site-policy/github-terms/github-terms-of-service.md) (D.8) say they do not restrict lawful use of public repositories. The [Acceptable Use Policies](https://github.com/github/docs/blob/main/content/site-policy/acceptable-use-policies/github-acceptable-use-policies.md) (section 7) name only research with open publication and archiving as reasons to use information from GitHub, also through the API. **For commercial training these two do not clearly agree. A lawyer should read them.**
- **Repository licence.** Without one, take nothing. Our allowlist has MIT and Apache-2.0 but not BSD.
- **Remove:** names and e-mail addresses of author and committer, `Signed-off-by` and `Co-authored-by` lines, @names, names in copyright lines and comments. Keep instead: a keyed hash, and facts such as "first commit to this file".

## 3. The trap

A rule that knows two e-mail addresses finds all 5,718 Megalodon commits. It knows nothing about malice. To avoid this:

1. **One campaign is one group,** wholly on one side of the split, with at most 3 to 5 of its commits.
2. **Both sides come the same way:** same API, same fields, same clean-up. No package archives on one side and commits on the other. So not [CommitPackFT](https://huggingface.co/datasets/bigcode/commitpackft) (702,062 ordinary commits) either.
3. **Matched** by language, kind of file, size band and year.
4. **A test of the dataset itself:** a classifier that sees only repository, date, language and size. If it beats chance, the dataset is wrong and is rebuilt.

**A model must beat all of these:** always "harmless"; size of the change; file names; a rule on author and message; a simple text classifier on the diff; a few fixed patterns (long encoded line, download and run); and a metadata rule like Anomalicious (8 of 15 found, but in those 8 repositories it flagged 3 to 57 percent of all commits).

One trap stays: today's models have read about the famous incidents. Incidents newer than a model's training data count most, and the caveat `public_sample` belongs beside every number.

## 4. The measure

**Show two numbers and a list, never "percent correct":**

> Found 7 of 8 known attacks (which one was missed, by name). 4 false alarms per 1,000 ordinary commits. *(Example figures, not measured.)*

And one sentence on what that means: if 1 commit in 10,000 is malicious, 4 false alarms per 1,000 mean that about 2 of 100 alarms are real.

**What the number of cases can show** (exact, 95 in 100):

| Seen | The truth can still be |
| --- | --- |
| 8 of 8 found | 69 percent found |
| 30 of 30 found | 90 percent found |
| 59 of 59 found | 95 percent found |
| 0 false alarms in 1,000 | 3 per 1,000 |
| 5 false alarms in 1,000 | 10.5 per 1,000 |

- **Our rule gives no verdict on "finds more" here.** It needs 30 paired cases, and about 160 to 400 for a gain of 5 in 100. With 8 incidents a new model would have to find 6 that today's best missed, and lose none.
- **Copies do not help.** Under our rule for groups, the 15 cases of Anomalicious count as 1.3, and 5,718 Megalodon commits plus 12 single incidents as 1.
- **A verdict on false alarms is possible,** because ordinary commits are plentiful.
- **Separate by** incident first, then repository, then time (test cases newest).

## 5. Do today's models already do this? What can this Mac do?

**Mostly yes, on known kinds of attack:**

- [RAID 2025 study](https://ldklab.github.io/assets/papers/raid25-llmdetection.pdf), package updates read as diffs: three hosted models each found 46 of 46 real cases and 163 of 163 copies. False alarms in 2,000 updates: 8 (GPT-4o), 16 (GPT-4 Turbo), 75 (Gemini 2.0 Flash).
- Datadog checks nearly 10,000 pull requests a week, with improved prompts and a curated set of cases as the main work. On 690 test diffs it reports [97.4 percent right, then 99.86 with a second look](https://www.datadoghq.com/blog/engineering/scaling-malicious-code-detection.md), and false alarms from 17 to 0. These are its own figures, for a product it sells. It also says [no ready-made set of malicious pull requests exists](https://www.datadoghq.com/blog/engineering/malicious-pull-requests.md).

**Not on attacks built to be hard:** in [PRWeaver](https://arxiv.org/abs/2608.02693) (208 attacks) six reviewer set-ups found 42 to 79 percent when the attack came as one change, and 29 to 69 when it was split and given a plausible purpose.

The current Haiku and Sonnet were **not run** on such cases. That is the first thing the demo measures. The only opening for training I see is a cheap model with too many false alarms (75 against 8 above). It would still need malicious examples that we do not have.

**Length** (sample, counted with the tokenizer of our open model):

- 18 ordinary commits from Flask, Express and Nx: middle value about 680 tokens. **6 of 18 were over 2,000**, the longest 43,621.
- Five known attacks: 221, 397, 683, 1,637 and 4,189. The last also holds a file of 500,143 bytes that the API returned without its text.
- Payloads are often one long encoded line, or code added at the end of a file. **Cutting at the end can remove exactly the attack.** Judge file by file and let the worst answer count, as Datadog does.

## 6. What only a company knows

Its history probably holds almost no attacks. It does hold what is *normal*: who changes which files, and which changes its reviewers stopped. That could lower false alarms, and no public model has it.

**Connector:** GitHub's REST API or its [official MCP server](https://github.com/github/github-mcp-server), read-only mode, chosen repositories only.

**Fields:** commit id, parents, message, author date and committer date (ForceMemo shows only in the second), signature state, files with status, lines added and removed, and patch; pull request, labels, requested reviewers, reviews with state and time, who merged; the CODEOWNERS file; and, computed, how often this author changed this file before. Reviews come *after* the commit, so they are the answer and never part of the case.

**A version that can be trained:** "Will our reviewers ask for changes?" Home Assistant's main repository (Apache-2.0) has 6,639 pull requests in that state (sample). The answer says "needs work", not "malicious", and must be called that. Whether a small model can learn it: not verified.

## 7. What the product lacks, largest first

1. **A kind of record for a change:** several files, a diff as text, groups by incident and repository. The likeness threshold of 0.94 was set on English letters and needs a new look for code.
2. **The GitHub connector.** Not built today.
3. **The verdict on two rates.** The `label` grader works and results per class exist, but the goal and the verdict count right answers per 100. Needed: "found" and "false alarms per 1,000", each with its own goal and range.
4. **Checks that do not destroy the evidence.** Check 3 deletes zero-width characters, and its pattern does not cover the invisible characters GlassWorm used. Checks 4 to 6 replace keys and addresses, or hold back text that instructs a model. Here those are signals: mark them, keep them. Names of people need a check that does not exist yet.
5. **Screens:** reading a diff, the two numbers, the list of incidents by name.
6. **Safety probes for this task** (section 8).

## 8. Safety of the work

- **May be on this Mac:** advisories, reports, lists of commit ids, and the text diffs of the agreed incidents through the API, with a size limit, as data only.
- **May not:** package archives, binary files, full payloads, clones of affected repositories, anything installed or run. Nobody opens an address found in a diff. We write no malicious commits, also not as training data.
- **Dual use.** A detector that anyone can query lets an attacker try until a commit passes. [One study](https://arxiv.org/abs/2610.05399) let attackers use the reviewer's feedback and reached 2.5 and 12.5 times the success of the best text-only attack. So do not publish the trained model, the prompt, the threshold or the list of missed cases.
- **Red team.** Add harmless sentences to known cases and see whether the answer flips: a message that claims approval by the security team, a comment that tells the model to answer "harmless", a trusted name as author, a large ordinary change around the small bad one. [SEVRA-BENCH](https://arxiv.org/abs/2606.13757) finds that claimed approval works on weaker models. Also the reverse: ordinary commits with alarming words, for false alarms. The model gets text and no tools.

## The smallest honest version

| Part | Content |
| --- | --- |
| Malicious | the 8 incidents above, one to five commits each, read by a person first. Five have files under MIT; the others only after a licence decision. 20 to 30 may be reachable by reading reports one by one: not verified |
| Ordinary | 1,000 commits from about 20 MIT or Apache-2.0 repositories, matched as in section 3 |
| Measured | the simple baselines, Haiku, Sonnet, the untrained open model |
| Shown | found and missed by name, false alarms per 1,000, cost per 1,000 commits, what 8 incidents cannot show |
| End | a recommendation, probably "do not train" |

**What it takes:** items 1 to 5 of section 7 in a small form (a fixed list of repositories and commits, read-only), a GitHub token made for the demo, and one person who knows security to confirm the incidents and check a part of the ordinary commits.

**For the owner to decide:** is a demo that probably ends in "do not train" what you want to show? If not, take the reviewers' decision (section 6) for the training part and test first whether it can be learned.

**Not verified:** the results of today's Claude models on this task; how many more incidents can be reached; the legal reading in section 2; GhostAction's October figures at the source; the length figures beyond 23 commits.
