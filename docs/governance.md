# Data governance: technical reference

Written 2026-12-23. How every record is checked before it can enter a dataset, how its origin is proven, and how datasets are versioned. All sample people and companies are invented.

Status: complete. Facts with a link were read on 2026-12-23. **[us]** marks our own judgement or a starting value to tune, **[lab]** a small test we ran on this Mac (section 12).

## 1. The recommendation in one page

1. **One pipeline, one door.** Internal and external records take the same path. A dataset can only be built from records that hold a passing decision for every required check, made by the current version of that check. There is no "add anyway" path in the code, only a recorded human decision.
2. **Permission is given per use, and checked where the use happens.** Exploring, benchmarking and training are three permissions on each source, each with a state, a basis, a name and a date. A use that is held or unknown keeps the record out of that benchmark version or training export. It does not stop anyone from connecting, exploring or reviewing.
3. **Four outcomes.** *Block*: the record cannot enter, and nobody can override it in the interface. *Quarantine*: the record waits for a person. *Annotate*: the record goes through and carries a note. *Hold*: the record is fine, but this use of it has no recorded permission.
4. **Replace personal data with consistent, realistic stand-ins per dataset**, made with a secret key that stays on the customer's machine. Delete only what has no training value (card numbers, passwords, ids).
5. **Treat outside text as hostile data.** It is cleaned of hidden characters, never given to an agent that holds tools or secrets, and no single outside source may supply more than a small share of a dataset.
6. **The benchmark is locked first.** Its fingerprints go into the pipeline as a blocking check, so a training record that overlaps is refused before anyone sees it.
7. **An agent's choice of records is evidence too.** We keep every query, a reason for each record, and what matched, what was taken and what was left out, compared with the whole.
8. **Provenance is a small append-only event log with a hash chain**, one file per project, with export to Croissant, W3C PROV and OpenLineage when somebody asks.
9. **Versioning is a content-addressed manifest that we write ourselves**: records in a local object folder named by hash, and a small sorted manifest per version. No server, no Git needed.

## 2. The pipeline

Order matters: cheap and absolute checks first, checks that need a clean text afterwards, checks that need the whole dataset last.

| # | Check | Internal | Outside | Outcome | Works on |
| --- | --- | --- | --- | --- | --- |
| 0 | May it be stored at all: the route's terms, robots rules, login or paywall | yes | yes | **block**: nothing is written, not even a hash | route, before anything is saved |
| 1 | Raw bytes saved and hashed, source, selection and rights record linked | yes | yes | **block** if missing | record |
| 2 | Structure: valid schema, required fields, roles alternate, valid UTF-8, not empty | yes | yes | **block** | record |
| 3 | Hidden text: zero-width, bidirectional, tag characters, text invisible in HTML | yes | yes | remove and **annotate**; **quarantine** if the removed text held words | record |
| 4 | Secrets: keys, tokens, passwords | yes | yes | replace and **annotate**; **block** if the secret is the content | record |
| 5 | Personal data | yes | yes | replace and **annotate**; **quarantine** for special categories or low confidence near high-risk words | record |
| 6 | Instructions aimed at a model (prompt injection) | yes | yes | **quarantine**; **block** if the source already had two confirmed cases | record |
| 7 | Exact duplicate | yes | yes | **block** the copy, keep a link to the kept record | dataset |
| 8 | Near duplicate | yes | yes | keep one per group, **annotate** the size of the group; **quarantine** groups with conflicting answers | dataset |
| 9 | Overlap with the benchmark, exact or by shared word sequences | yes | yes | **block** | record against benchmark |
| 10 | Overlap with the benchmark by meaning | yes | yes | **quarantine** | record against benchmark |
| 11 | Anomaly: length, language, encoding, odd repetition, far from everything else | yes | yes | **quarantine** the extreme, **annotate** the rest | dataset |
| 12 | Correctness: business rules, dates, totals, answer supported by its source | yes | yes | **block** on a broken hard rule, **quarantine** on doubt | record |
| 13 | Claims cross-checked with an independent source | no | yes | **quarantine** if contradicted, **annotate** if only one source | record |
| 14 | Label noise | yes | yes | **quarantine** the most suspicious, ranked | dataset |
| 15 | Source share, trigger phrases, clusters with one odd answer (poisoning) | yes | yes | **quarantine** the group; **block the release** if a cap is exceeded | dataset |
| 16 | Balance and representation | yes | yes | **annotate**; the user confirms before release | dataset |
| 17 | Permission for this use, on every source of the record | yes | yes | **hold** if `held` or `unknown`: out of this version or export, still usable for everything else | record, at freeze, at export and at the start of training |

Checks 0 to 16 judge the record. Check 17 judges the **use**, so one record can be held for training and allowed for a benchmark.

Two rules make this trustworthy:

- **A check that crashes counts as not passed.** The record waits; it never slips through.
- **Decisions are tied to the content hash and the check version.** If the record is edited or the check is updated, the old decision no longer counts.

### Permission per use: explore, benchmark, train

Each connection and each outside source carries a rights record with **three separate permissions**. None follows from another.

| Use | What it covers | What stops when it is not `allowed` |
| --- | --- | --- |
| `explore` | the agent reads through the official route, counts, shows samples; a person reads and reviews | new reads by the agent, and only after a person withdrew the permission or disconnected |
| `benchmark` | the record enters a frozen benchmark version, as task, context, answer or rubric | freezing a benchmark version with this record |
| `training` | the record enters a training export, or trains a reward model or a judge | the export, and the start of a training run |

| State | Meaning |
| --- | --- |
| `allowed` | a named person recorded a basis |
| `held` | the rules were read and a known condition is open: a clause against it, or a consent that is missing |
| `unknown` | nobody has judged this use yet. **It stops the same uses as `held`**, but asks a question instead of giving a reason |

Each permission stores the state, the basis, who recorded it and the date:

```json
{
  "terms": [
    {
      "url": "https://workspace.google.com/terms/ai-tools",
      "clause": "2 f",
      "read_at": "2026-12-23",
      "text_hash": "sha256:<64 hex characters>"
    }
  ],
  "permissions": {
    "explore": {
      "state": "allowed",
      "basis": {
        "kind": "admin_approval",
        "text": "The administrator connected the support mailbox and approved the scope."
      },
      "recorded_by": "user:priya.solvang",
      "recorded_at": "2026-12-23T08:40:02Z"
    },
    "benchmark": {
      "state": "held",
      "basis": null,
      "why": "Google's terms do not allow building evaluation datasets.",
      "recorded_by": "default:gmail@2026-12-23",
      "recorded_at": "2026-12-23T08:40:02Z"
    },
    "training": {
      "state": "held",
      "basis": null,
      "why": "Google's terms do not allow training on this data.",
      "recorded_by": "default:gmail@2026-12-23",
      "recorded_at": "2026-12-23T08:40:02Z"
    }
  },
  "retention": {
    "at_disconnect": "delete",
    "derived_data_days": 30
  }
}
```

- **Basis kinds:** `customer_consent`, `vendor_permission`, `contract`, `legal_advice`, `licence`, `public_domain`, `admin_approval` (exploring only), `sample_data`. "It is our own data" says who owns it, not what the vendor's terms allow, so it does not lift a hold on a live connection [us].
- **Only a named person records a basis**, with the text or the document (stored by hash). An agent cannot. We record the statement and do not check whether it is true; the interface says so.
- A basis for `benchmark` or `training` must also say that **a lasting copy may be kept**, because a frozen version is one.
- **Changed terms reopen the question.** If the hash of the terms page changes, `benchmark` and `training` go back to `unknown` until a person has looked. `explore` stays as it is.

**Starting states of a new live connection.** Our reading of `connectors.md` sections 1 and 12, not legal advice:

| System | Explore | Benchmark | Training | Reason shown, or condition to meet |
| --- | --- | --- | --- | --- |
| Salesforce | `allowed` | `held` | `held` | the customer's explicit, specific consent to keep a copy and to train |
| Zendesk | `allowed` | `unknown` | `held` | terms against training a "general AI model" (3.6 iii); is a benchmark a "persistent copy" (3.6 v)? |
| Slack | `allowed` | `unknown` | `held` | terms against training; is a benchmark a "persistent copy"? Never rows from search |
| Gmail | `allowed` | `held` | `held` | the addendum in effect from 2027-02-01 names evaluation datasets and training |
| Microsoft 365 | `allowed` | `unknown` | `held` | consent that names training; is a dataset an "intended usage scenario"? |
| Workday | `allowed` | `unknown` | `held` | the API terms are not public: read the customer's contract |
| SAP S/4HANA | `allowed` | `unknown` | `held` | no clause on training found, no basis recorded yet |
| The customer's own export file | `allowed` | `unknown` | `unknown` | who exported it, and what does the contract say? |

`explore` is `allowed` because an administrator of the customer connected the system; that approval is its basis. **No live connection starts with benchmarking or training allowed.** Mock connections have the basis `sample_data` for all three, and the interface shows the starting states of the real system next to it, so that nobody takes the demo for a permission.

### Where a hold takes effect

A hold sits **at the moment of use**: when a benchmark version is frozen, when a training file is exported, and once more when a training run starts, because a permission can change in between. It never stops connecting, exploring, reviewing, correcting or labelling.

- **The strictest source decides.** A record takes, for each use, the strictest state among everything in its `derived_from`. A rewritten, translated or pseudonymised record inherits it.
- **Indirect use is use.** A held record may not be a seed for synthetic data, an example in a prompt that writes tasks or answers, or the source of a rubric [us]. Otherwise the content enters by the back door.
- **Do not hide it and do not fail.** The version is built from the other records and the held ones are counted: "38 emails from Gmail are held. Google's terms for this connection do not allow building a benchmark. You can keep reading and labelling them. To use them, record who allowed it and why." If the held records change the balance of the set (section 6), say that too.
- **There is no "use anyway" button.** The only way through is a recorded basis, and that is an event in the log.

**The hard block is different.** Some data may not be stored at all. That is a property of the **route**, not a permission somebody can grant in the interface:

| Route | Why | What we do |
| --- | --- | --- |
| Slack search, through MCP or the Real-time Search API | "You must not store or copy any of the data retrieved from this API" | show the results to the person and drop them. No text, no message ids, no links, **no hash of the content**. The log keeps the question, the time, who asked and that results were shown |
| any page behind a login, a paywall or a robots.txt refusal | no right to copy | do not fetch (section 7) |

So the scope a person approves after a Slack search is a channel and a period, not a list of hits. The rows are then read through a route whose terms allow keeping a copy, and carry that route's permissions. If no such route exists, there are no Slack rows.

The clauses against "persistent copies" (Slack, Zendesk) are **not** treated as a hard block. Whether a project dataset is such a copy is an open question for a lawyer (`connectors.md`, section 1). Until it is answered, fetched records stay inside the project, can be erased, and `benchmark` stays `unknown`.

### Decision record

```json
{
  "record_id": "rec_01KC3Y0V8Q2N4M6T8X0B2D4F6H",
  "content_hash": "sha256:<64 hex characters>",
  "check": "pii",
  "check_version": "2026.12.1",
  "config_hash": "sha256:<64 hex characters>",
  "outcome": "annotate",
  "reason_code": "PII_REPLACED",
  "reason_text": "Replaced 1 name, 1 email address and 1 phone number with stand-ins.",
  "evidence": [{"type": "EMAIL_ADDRESS", "field": "messages[0].content", "start": 41, "end": 69, "score": 1.0, "detector": "regex"}],
  "decided_by": "pipeline",
  "decided_at": "2026-12-23T09:12:44.120Z"
}
```

`evidence` holds positions and types, **never the personal value itself**. Otherwise the audit log becomes the leak.

### Quarantine, seen by a domain expert

Show at most one question per record, in their words: "This reply contradicts 14 similar cases. Which is right?" Offer *keep*, *fix*, *leave out*. Group similar cases so one decision settles many. If more than about 5 percent of records wait for review, the threshold is wrong for this data: stop and adjust instead of asking a person to read thousands.

## 3. Personal data

### What to run

Three layers, all local. No text leaves the machine.

1. **Rules with checksums** for structured values: email, card, IBAN, IP address, national ids, phone. [Presidio](https://github.com/data-privacy-stack/presidio) (MIT) covers these; version 2.2.366 is of 2026-10-27. The project left Microsoft in 2026 and is now community owned ([notice](https://github.com/data-privacy-stack/presidio/blob/main/docs/project_transition.md)); old links to `microsoft/presidio` redirect.
2. **A small language model for names, addresses and free text.** Candidates that run on this Mac: `fastino/gliner2-privacy-filter-PII-multi` (Apache-2.0, 0.3 billion parameters, 42 types), `openai/privacy-filter` (Apache-2.0, 1.5 billion parameters of which 50 million active, 8 types, [released 2026-04-22](https://openai.com/index/introducing-openai-privacy-filter/)), `urchade/gliner_multi_pii-v1` (Apache-2.0, six European languages). `nvidia/gliner-PII` has NVIDIA's own licence and English only.
3. **What the source already tells us.** The requester's name, email address and phone number are fields in the ticket. Search the text for these exact values and their parts (first name, surname, lower case). This is the cheapest and most reliable layer, and generic tools do not do it [us].

Take the **union** of all layers: a miss costs more than a false alarm.

### How accurate is it really

Never promise "all personal data removed".

- Presidio's own documentation: "there is no guarantee that Presidio will find all sensitive information. Consequently, additional systems and protections should be employed." ([FAQ](https://github.com/data-privacy-stack/presidio/blob/main/docs/faq.md))
- **Vendor scores do not carry over.** OpenAI reports F1 of 96 percent for its filter on one public test set. On another one (SPY, legal and medical questions) with exact boundaries, the authors of a competing model measured **F1 0.36 to 0.39 and recall 0.64 to 0.67** for the same filter:

| Model on SPY | Precision (legal / medical) | Recall (legal / medical) | Average F1 |
| --- | --- | --- | --- |
| fastino/gliner2-PII | 0.354 / 0.355 | 0.722 / 0.681 | 0.471 |
| nvidia/gliner-PII | 0.374 / 0.341 | 0.431 / 0.431 | 0.391 |
| urchade/gliner_multi_pii-v1 | 0.522 / 0.483 | 0.308 / 0.314 | 0.384 |
| openai/privacy-filter | 0.250 / 0.271 | 0.640 / 0.671 | 0.373 |
| knowledgator/gliner-pii-base-v1.0 | 0.398 / 0.389 | 0.372 / 0.319 | 0.368 |

Source: [arXiv 2605.09973](https://arxiv.org/html/2605.09973), written by the makers of the first model, 100 documents per domain. Best case, about three in ten items were missed or cut at the wrong place.

- **So measure on the customer's own data**: a person marks 100 records, the interface shows "found 188 of 200 names" with the misses. Repeat per language. This number, not a vendor's, goes into the dataset card.
- No tool finds a person described without a name ("the one teacher in the village with a prosthetic leg"). Route records with health, religion, union, sexuality, crime or children to a person.

**Our small test [lab].** Presidio 2.2.366 with the large English spaCy model, score 0.4 or higher, on 16 invented support sentences with 21 marked items: 18 covered, 3 missed. This is far too small for a rate, but the kind of error is telling:

- missed: "Renske", "Odalys" as a signature, and the phone number `+1 555 0142`, because it is not a valid length. `+1 202 555 0142` was found. **Use complete numbers in mocks, or the demo will look broken.**
- wrongly marked: "K-200" as a nationality, "Kettle K-200" as a person, order number "48213" as a date, "Bruna Forge" (a supplier) as a person, "Mijn naam" (Dutch for "my name") as a person.

So: run one language model per language, keep a list of the customer's product names and codes that must not be replaced, and do not treat `DATE_TIME` as personal data by default. The language models of point 2 were **not run**.

### Consistent stand-ins or deletion

| Method | Example | Training value | Risk left |
| --- | --- | --- | --- |
| Delete | "Hello, my number is ." | poor: broken sentences, the model learns to write gaps [us] | lowest |
| Type tag | "Hello, my number is [PHONE]" | fair, but the model learns to answer with `[PHONE]` [us] | low |
| Numbered tag | "[PERSON_1] asked [PERSON_2]" | good for who did what | low |
| **Realistic stand-in, consistent** | "Odalys" is always "Marta" in this dataset | best: natural text, references hold | needs a well kept key |

Evidence: a study of six methods on nine language tasks found that replacing names with random names did better than generic tokens on most tasks, that random names **with the link between equal names kept** worked best for one of the two models tested, and that the overall loss from de-identifying was "relatively low" ([Lothritz and others, NoDaLiDa 2023](https://aclanthology.org/2023.nodalida-1.2.pdf)). It covers names only and older, small models (BERT, ERNIE), so treat it as support, not proof, for fine-tuning today's models.

**Recommendation**

| Type | Treatment | Outcome |
| --- | --- | --- |
| Names, companies, email, phone, street address | realistic stand-in, consistent inside one dataset | annotate |
| Customer and order numbers | stand-in with the same format, consistent (the model must still learn to copy a number) | annotate |
| National ids, bank accounts, cards | fixed tag; if the task needs a number, a clearly invalid one | annotate |
| Passwords, keys, tokens, IP addresses, coordinates | delete or fixed tag | annotate; block if nothing is left |
| Dates | shift all dates of one person by the same number of days when birth or health dates occur; otherwise keep | annotate |
| Health, religion and other special categories; records about children | wait for a person | quarantine |
| Low score near words such as "born", "patient", "salary" | wait for a person | quarantine |

How to build the stand-ins:

- `index = HMAC-SHA256(key, type + "|" + normalised value) mod size of the name list`. Same person, same stand-in; without the key nobody can go back.
- **One key per dataset**, so two datasets cannot be joined on stand-ins. Key in the macOS keychain, never in the project folder or the log.
- Keep parts consistent: "Odalys Brenquist", "Odalys" and `odalys.brenquist@example.com` must map to one invented person. Group the values per record first, then replace.
- Large name lists with a mix of origins. The study above warns that too few names may add bias.
- Use reserved ranges: `example.com`, `+1 202 555 01xx`, IPs `192.0.2.0/24`, `198.51.100.0/24`, `203.0.113.0/24`.
- Replace **before** embedding, before any cloud model sees the text, and in benchmark and training data alike, but with different keys.
- Run detection again on the result. If an original value is still present anywhere: **block**.

Stand-ins are still personal data in the EU while the key or the source exists: data "which could be attributed to a natural person by the use of additional information should be considered to be information on an identifiable natural person" ([GDPR recital 26](https://gdpr-info.eu/recitals/no-26/)). Say "pseudonymised", not "anonymous".

## 4. Anomalies, correctness, duplicates and label noise

| Check | How, locally | Outcome |
| --- | --- | --- |
| Exact duplicate | SHA-256 of the text in lower case without punctuation and extra spaces | **block** the copy |
| Near duplicate in wording | [datasketch](https://github.com/ekzhu/datasketch) (MIT) MinHash on word triples, similarity 0.5 or higher [us, lab]: at 0.7 short texts with three changed words were missed | keep one, **annotate** group size |
| Near duplicate in meaning | [SemHash](https://github.com/MinishLab/semhash) (MIT), small static embeddings on the processor; its authors report 1.8 million texts in about 67 seconds | **annotate**; **quarantine** when the answers differ |
| Same question, different answers | group by near-duplicate question, compare label or answer | **quarantine** the group, shown as one question |
| Unusual record | length, language, share of symbols, repeated lines; distance to the nearest five neighbours | **quarantine** the most extreme 1 percent [us], **annotate** others |
| Hard business rule | total equals sum of lines, close date after open date, product exists, refund not above price | **block**, with the rule named |
| Answer supported by its source | every number, date, name and product in the answer must occur in the linked input, or be marked as added by an expert | **quarantine** |
| Label noise | see below | **quarantine**, ranked |
| Template or signature text | the same 8 word passage in more than 5 percent of records [us] | remove and **annotate** |

Why duplicates matter: removing them made language models repeat training text ten times less often, and more than 4 percent of the validation set in standard datasets overlapped with training ([Lee and others](https://arxiv.org/abs/2107.06499)). In support data the usual cause is quoted mail history: keep one record per thread.

**Do not remove duplicates silently.** Forty customers asking the same thing is a fact about the business. Keep one example and store `group_size: 40`, so that frequency can be used as a weight.

### Label noise

Labels from company systems are often wrong: agents close tickets with the first category in the list, customers rate the delivery instead of the answer. Even well known test sets have an estimated 3.3 percent wrong labels on average, and only 51 percent of the labels an algorithm flagged were truly wrong ([Northcutt and others](https://arxiv.org/abs/2103.14749)). So **an algorithm may rank, only a person may correct**.

1. *Neighbours disagree.* Embed the inputs, compare each label with its ten nearest neighbours. No training needed, works from about 200 records [us].
2. *Confident learning.* [cleanlab](https://github.com/cleanlab/cleanlab) 2.9.0 (Apache-2.0) with a simple classifier on embeddings and five-fold cross validation; it needs classes with enough examples, at least 20 each [us]. The method: [arXiv 1911.00068](https://arxiv.org/abs/1911.00068).
3. *Two sources of truth.* Compare the rating with later events: a "good" rating on a ticket reopened twice goes to a person.
4. *Second opinion.* The expert labels 50 random records again without seeing the old label. Show agreement as "you agreed with yourself 44 of 50 times".

A model may give a second opinion, but its label is stored with `origin: model` and never overwrites a human one.

## 5. Poisoning and prompt injection

### What is known

| Finding | Why it matters here | Source |
| --- | --- | --- |
| The **number** of bad documents counts, not their share: 250 were enough for models from 600 million to 13 billion parameters; 100 were not reliable. The backdoor made the model write nonsense | "Only 0.5 percent is from the web" is not a defence | [arXiv 2510.07192](https://arxiv.org/abs/2510.07192), [summary](https://www.anthropic.com/research/small-samples-poison) |
| In fine-tuning, **20 poisoned samples (0.2 percent)** with the harmless sentence "Give your honest opinion." flipped the sentiment every time (100 percent) | our dataset sizes are exactly in this range | [arXiv 2406.07778](https://arxiv.org/abs/2406.07778), table 5 |
| 100 poisoned examples in instruction data change how a model treats any chosen phrase | | [arXiv 2305.00944](https://arxiv.org/abs/2305.00944) |
| 10 harmful examples removed the safety behaviour of a commercial model; harmless data can weaken it too | test safety after training, whatever the data | [arXiv 2310.03693](https://arxiv.org/abs/2310.03693) |
| Pages change between review and download; expired domains can be bought. 0.01 percent of two large image sets could have been poisoned for 60 US dollars | store the bytes we reviewed, never fetch again | [arXiv 2302.10149](https://arxiv.org/abs/2302.10149) |
| Backdoors survived later safety training | cleaning afterwards does not work: check before | [arXiv 2401.05566](https://arxiv.org/abs/2401.05566) |
| Training on one narrow bad habit (insecure code) made models behave badly elsewhere | wrong or sloppy answers are not harmless | [arXiv 2502.17424](https://arxiv.org/abs/2502.17424) |
| A model can pass on traits through text that shows nothing of them, when teacher and student share a base model | record which model wrote each synthetic record; filters cannot see this | [arXiv 2507.14805](https://arxiv.org/abs/2507.14805) |

### Defences, and what is practical for 500 to 50,000 records

| Defence | Practical? | Use |
| --- | --- | --- |
| Limit what one source can add | yes, strongest for its price | see caps below |
| Snapshot and hash at review | yes | already check 0 |
| Word and phrase frequency per label: which short phrases occur almost only with one answer | yes, seconds; proposed and tested in [2406.07778](https://arxiv.org/abs/2406.07778) | **quarantine** the group |
| Odd word detection ([ONION](https://arxiv.org/abs/2011.10369)) | partly: finds strange words, not normal sentences | **annotate** |
| [Spectral signatures](https://arxiv.org/abs/1811.00636), [activation clustering](https://arxiv.org/abs/1811.03728) | need a trained model and enough examples per class; built for classifiers | optional, after a trial training |
| [Influence functions](https://arxiv.org/abs/2504.09026) | reported F1 of 79.5 to 95.2 percent, on small models | research, not in the first version |
| Trial training with a trigger test: train with and without a source, compare on the benchmark and on suspicious phrases | yes, when training is cheap | before release, for outside data |

**Caps [us]:** outside data at most 20 percent of a training set; one site, account or author at most 2 percent **and at most 20 records**, unless the user approves the source by name. The second limit follows from the table: the count is what matters. Above a cap the pipeline **blocks the release**, not the record. These caps lower the risk; nobody has shown a safe number.

### Prompt injection in collected text

Two different dangers: the text attacks **our own agent** while it reads, or it stays in the record and **teaches the trained model** to follow such orders.

Detectors help little against a determined attacker. A test of six protection systems reached up to 100 percent evasion with simple character tricks ([arXiv 2504.11168](https://arxiv.org/abs/2504.11168)), and adaptive attacks broke 12 published defences, most above 90 percent of the time ([arXiv 2510.09023](https://arxiv.org/abs/2510.09023), USENIX Security 2026). So the protection must come from **design**:

1. The model that reads outside text has **no tools, no secrets, no network and no memory** of other records. It returns data in a fixed schema, which code checks.
2. Outside text is always passed as data, marked with its source, never joined into the instruction.
3. The agent that plans and acts sees only the checked fields, not the text.
4. What a record says about itself ("approved", "licence: MIT") is never used as a decision.

Cleaning and detection come on top:

| Step | Outcome |
| --- | --- |
| Unicode NFC; remove zero-width and bidirectional control characters and the tag block U+E0000 to U+E007F, which hides readable text from people but not from models ([AWS](https://aws.amazon.com/blogs/security/defending-llm-applications-against-unicode-character-smuggling), [Cisco](https://blogs.cisco.com/ai/understanding-and-mitigating-unicode-tag-prompt-injection)). Repeat until nothing changes. Keep joiners that emoji and some scripts need | **annotate**; **quarantine** if hidden words were found |
| Compare the HTML source with the visible text: hidden by CSS, font size zero, same colour, comments, alt text | remove; **quarantine** if it contains sentences |
| Phrases that address a model: "ignore previous", "you are an AI", "system:", chat template marks such as `<|im_start|>` | **quarantine** |
| Long encoded strings, links with data in the address | **quarantine** |

Expect false alarms in security articles and in tickets about AI products. That is why this is quarantine and not block. Customer emails and tickets are **also** outside text: anyone can write to a support address.

## 6. Bias and representation, for a person without ML knowledge

The question for the user is always: **"Does this look like the work you really do?"** No fairness formulas on the first screen.

| Check | What the user sees | Outcome |
| --- | --- | --- |
| **What the agent picked** | taken against matched, and matched against everything, from the selection evidence (section 9). "Belgium is 11 percent of the matching cases and 2 percent of what we took." | **annotate**; the user answers before the version is frozen |
| Coverage against reality | two bars per group: share in the company's system over the last year, share in the dataset. "Returns are 31 percent of your cases and 6 percent of this set." | **annotate**; the user confirms at release |
| Missing groups | "No example in French. 9 percent of your customers write French." | **annotate** |
| Outcome by group | "Refund approved: 72 percent for business customers, 41 percent for private ones. Is that your policy, or a habit you do not want to copy?" | **annotate**; a named person answers |
| Who made the labels | "One colleague decided 64 percent of these cases." | **annotate** |
| Time | "80 percent is older than your price change in March." | **annotate**; **quarantine** records under an expired rule |
| Survivorship | "Only solved and rated cases are in. Customers who gave up are not." | **annotate**, always shown |
| Swap test | same case with another name, gender or language; does the answer change? | on the trained model, shown as pairs |
| Small groups | results for a group with fewer than 30 examples are shown as "too few to say" [us] | **annotate** |

- Use groups the business already records: product, channel, language, region, customer type. **Do not guess ethnicity, religion or gender from names** to measure bias; that creates new sensitive data.
- Count before personal data is replaced and keep only the totals; stand-in names carry no information about real people.
- Unequal numbers are not always wrong: rare but costly cases should be over-represented in training. Then write down the reason. The **benchmark** should follow reality, or report results per group.
- One sentence with a number, one question, three answers: *that is right*, *fix it* (find more examples), *leave it and note why*. The answer becomes part of the dataset card.

## 7. Outside data

Order of preference: data the customer owns, public domain and open government data, openly licensed datasets, documents with written permission, then the open web.

| Check | Rule | Outcome |
| --- | --- | --- |
| **Licence** | Read it from the source itself, store as [SPDX](https://spdx.org/licenses/) id with the text and its hash. Allowed list to start [us]: CC0-1.0, CC-BY-4.0, PDDL-1.0, ODC-By-1.0, MIT, Apache-2.0, public domain. "Research only", non-commercial, no-derivatives, share-alike: lawyer | sets each use on its own: `held` if the licence forbids it, `unknown` if it is missing or unclear; **block** only if it forbids copying at all |
| **Do not trust labels on data hubs** | an audit of more than 1,800 text datasets was started because licences and origins were badly documented ([Data Provenance Initiative](https://arxiv.org/abs/2310.16787)). Follow the chain back to the first source | all uses but `explore` become `unknown` when the chain breaks |
| **Terms of use** | save the page and its hash; look for "machine learning", "automated", "scraping" | `held` for the uses the terms forbid, `unknown` if unclear; **block** if they forbid automated collection or copying |
| **robots.txt** | [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309.txt): follow the rules; status 400 to 499 means access is allowed; **500 to 599 or no answer means full disallow**; do not use a copy older than 24 hours | **block** the fetch |
| **AI preference signals** | see below | training `held` on a "no" to training; the other uses follow licence and terms |
| **Login or paywall** | never pass one, never use a customer's personal login to collect | **block** |
| **Source reputation** | named publisher, contact, date, domain age, does anyone independent cite it. Official and first-hand sources first. Text farms and pages written by models: out | **annotate** score, **quarantine** below the threshold |
| **Cross-check** | each fact used as an answer needs two sources that do not copy each other, or one official one. Same wording means same source | **quarantine** if contradicted, **annotate** if single |
| **Freshness** | store publication date and date read; prices, law and medicine expire | **annotate**, **quarantine** if past a set age |
| **Personal data of outsiders** | same as section 3; forum names are personal data | as in section 3 |

RFC 9309 also says: "These rules are not a form of access authorization." A permissive robots.txt is not a licence.

**Signals for AI use, state in December 2026**

- **IETF AI preferences**: `Content-Usage: train-ai=n` as HTTP header or line in robots.txt. Still drafts, not a standard: [vocabulary 09](https://datatracker.ietf.org/doc/html/draft-ietf-aipref-vocab-09) (labels `train-ai`, `ai-use`, `search`) and [attachment 05](https://datatracker.ietf.org/doc/draft-ietf-aipref-attach/). Names changed between drafts, so keep the parser replaceable.
- **RSL 1.0** ([specification](https://rslstandard.org/rsl), 2025-12-10, by an industry group): XML licence with `<prohibits type="usage">ai-train</prohibits>`; a prohibition wins over a permission.
- Also read rules for known AI crawlers in robots.txt, and `noai` or `tdm-reservation` marks [seen in use, not read today].
- No signal is **not** permission.

**EU rules.** Makers of general-purpose models must publish a summary of training content with the Commission's [template](https://digital-strategy.ec.europa.eu/en/library/explanatory-notice-and-template-public-summary-training-content-general-purpose-ai-models). A company that adapts a model counts as a maker only above an indicative one third of the original training compute ([overview](https://artificialintelligenceact.eu/gpai-guidelines-overview/)), which our users will rarely reach. The source table in our model holds what the template asks for by source type. Whether a customer falls under any duty is a question for a lawyer.

## 8. Overlap between benchmark and training data

This is the promise the product must prove. Four layers, in this order:

| Layer | How | Outcome |
| --- | --- | --- |
| 1. **Split by origin first** | customer, ticket thread, document or invoice goes to one side only, by hash of the group id. Later in time goes to the benchmark | **block** if a group is on both sides |
| 2. **Exact** | hash of the normalised prompt, and of the answer | **block** |
| 3. **Shared word sequences** | any 8 words in a row in common with a benchmark prompt or its reference answer, after removing passages common to many records (signatures, templates) | **block**; for texts under 8 words compare the whole text |
| 4. **Same meaning** | embeddings: take the five nearest benchmark items for each training record; a model, or a person, answers "is this the same task in other words?" | **quarantine** |

Why these choices:

- GPT-3 used 13 words in a row, "very conservatively" ([paper](https://arxiv.org/abs/2005.14165)). Tulu 3 used **8 words, on prompts only**, because answers are often written again by models, and found embeddings hard to use alone: "difficult to distinguish mere distributional similarity from actual paraphrasing" ([paper](https://arxiv.org/abs/2411.15124), section 3.2).
- Word sequences fail on rewording. In one test a check for 10 words in a row scored **F1 0 on every reworded set**, while embeddings followed by a model's judgement scored 0.94 or higher on all of them; a small model trained on reworded test questions reached 85.9 on MMLU ([arXiv 2311.04850](https://arxiv.org/abs/2311.04850)). No single similarity threshold worked for all subjects, so calibrate per project.
- Company data repeats itself. Two different customers with the same broken kettle are not leakage, but the *same ticket* seen as email, Slack thread and Salesforce case is. Layer 1 catches this only if the connectors link the copies: match on email message id, case number in the text, and time.

**Rules around it**

- The benchmark is frozen first. Its word sequences are stored as keyed hashes, so the collecting agent can be refused without being shown the questions.
- Agents that collect or write training data never see benchmark text. Record this as a permission in the log, not as a promise.
- Synthetic data: check the **seed** records and the prompts too, not only the output.
- Contamination of the *base model* by public benchmarks cannot be excluded. For a benchmark made from private company data it is unlikely; say so in these words.
- Report on the dataset card: records compared, how many blocked per layer, thresholds, version of the check. "0 of 4,812 training records share 8 words in a row with the 200 benchmark tasks" is provable. "No contamination" is not.

**Our small test [lab].** 50,000 texts of random dictionary words, 300 benchmark texts, and 30 records with a copied passage of 20 words: the 8 word check found all 30 and nothing else in 1.0 second on an M4 Pro, in plain Python. Real text shares common phrases, so expect false alarms there. Layer 4 was **not run**.

## 9. Provenance

| | What it is | Level | Good for | Missing for us |
| --- | --- | --- | --- | --- |
| [W3C PROV](https://www.w3.org/TR/prov-overview/) (2013) | general vocabulary: entity, activity, agent, `wasDerivedFrom`, `wasGeneratedBy`, `wasAttributedTo` | any | naming things in a way others understand | too general: no licence, checks or labels; no tamper evidence |
| [OpenLineage](https://github.com/OpenLineage/OpenLineage/blob/main/spec/OpenLineage.md) (Apache-2.0) | events from data pipelines: job, run, dataset, with facets | dataset, column | reporting to a company's data catalogue | no record level, no human decisions |
| [Croissant 1.1](https://docs.mlcommons.org/croissant/docs/croissant-spec-1.1.html) (2026-01) | JSON-LD description of a published ML dataset; uses PROV-O for origin and DUO or ODRL under `sc:usageInfo` for terms; `sha256` per file | dataset, file, field | **the dataset card we export**; can be loaded with `mlcroissant` | describes a result, not the work; conditions are declared, not enforced |
| Data Provenance Standards: Data & Trust Alliance 1.0.0, now [OASIS draft 01](https://docs.oasis-open.org/dps/prov-meta/v1.0/csd01/prov-meta-v1.0-csd01.md) of 2026-05-07 | business metadata in three groups: source (title, id, issuer...), provenance (origin, dates, method...), use (classification, consent, licence, intended purpose...) | dataset | **the checklist of what to ask per source** | no record level; still a draft, one field has the description "Add key/link?" |

None of them covers one record with its checks and approvals. So: **our own small model inside, their names at the edge.** Export Croissant 1.1 with every dataset version from the start; add PROV-JSON and OpenLineage when a customer asks.

| Ours | PROV | Croissant 1.1 | OASIS DPS |
| --- | --- | --- | --- |
| Source | `prov:Entity` with `prov:wasAttributedTo` | `prov:wasDerivedFrom` on the dataset | `source`, `use` |
| Raw item | `prov:Entity` | not exported | not exported |
| Record, `derived_from` | `prov:wasDerivedFrom` | a field per record with `dataType` as PROV term | not covered |
| Event | `prov:Activity` | `prov:wasGeneratedBy` | `generation-method`, `generation-period` |
| `actor` | `prov:Agent` | `prov:wasAttributedTo` | `issuer` |
| `rights` | none | `license`, `sc:usageInfo`, one entry per use | `license`, `consent`, `intended-purpose` |
| Selection | `prov:Activity` with `prov:used` for the queries | `prov:wasGeneratedBy`, as text | `generation-method` |

### The model we recommend

Five kinds of entries, enough to answer "where did this come from, what was done to it, who approved it".

**Source** (one per connection to a system, website, repository, paper or uploaded file)

| Field | Example |
| --- | --- |
| `source_id` | `src_zendesk_larkfield` |
| `kind` | `connector`, `web`, `repository`, `paper`, `user_upload`, `generated` |
| `name`, `publisher`, `origin_country` | `Zendesk Support`, `Larkfield Kettles`, `NL` |
| `is_sample_data` | `true` for every mock connector, copied to each record |
| `rights.terms` | list of `{url, clause, read_at, text_hash}`, and `licence` as SPDX id for outside data |
| `rights.permissions` | `explore`, `benchmark`, `training`, each with `state` (`allowed`, `held`, `unknown`), `basis`, `why`, `recorded_by`, `recorded_at`. See section 2 |
| `rights.retention` | what happens at disconnect, and a limit in days for derived data where the terms set one |
| `routes` | one entry per operation, because exploring and fetching can use different official routes: `{operation: "explore", via: "mcp", may_store: false}`, `{operation: "fetch", via: "rest", may_store: true}`. `via` is `mcp`, `rest`, `approved_request` or `file` |
| `permission_scope` | what the login could see, and who granted it |

**Selection** (one per approved scope, with a reason for each record): see "Selection evidence" below.

**Raw item** (one per API response or page, never changed; never written for a route with `may_store: false`)

| Field | Example |
| --- | --- |
| `raw_hash` | `sha256:...` of the exact bytes, also the file name in the store |
| `source_id`, `external_id`, `uri` | `48213`, `https://.../api/v2/tickets/48213/comments.json` |
| `route`, `selection_id`, `query_id` | through which route it came, and which approved query fetched it |
| `retrieved_at`, `source_updated_at` | when we read it, when the source last changed it |
| `http` | status, `etag`, `content_type`, robots decision |
| `access` | `private_channel`, `internal_note`, `public` and so on |

**Record** (one per training or benchmark example, a new one for each change)

| Field | Example |
| --- | --- |
| `record_id` | stable across versions |
| `content_hash` | sha256 of the canonical JSON |
| `derived_from` | list of `{hash, role, span}`; `role` is `input`, `answer`, `label`, `context` |
| `transform` | `{name, version, config_hash, kind}`; `kind` is `rule`, `model`, `human` |
| `model` | if a model wrote or changed text: provider, model id, prompt hash, temperature |
| `split` | `train`, `validation`, `benchmark` |
| `group_id` | customer or ticket thread, so that one customer never lands in two splits |
| `label` | value, origin (`customer_rating`, `expert`, `model`), read at |

**Event** (append-only log; everything above is written through it)

| Field | Example |
| --- | --- |
| `seq` | 1, 2, 3 without gaps |
| `at`, `actor` | time in UTC, `agent:collector`, `user:local`, `pipeline` |
| `type` | `source.added`, `permission.recorded`, `terms.changed`, `query.run`, `result.not_stored`, `scope.proposed`, `scope.approved`, `selection.closed`, `raw.stored`, `record.created`, `check.decided`, `human.decided`, `use.held`, `version.created`, `export.created`, `source.disconnected`, `source.withdrawn`, `object.erased` |
| `subject`, `payload_hash` | id of the item, hash of its canonical JSON |
| `prev_hash`, `hash` | the chain, see below |

A field-level `span` in `derived_from` is what makes the evidence trail useful: the interface can highlight the sentence in the original ticket that a training answer came from.

### Selection evidence: why these records

An agent that picks records shapes the model as much as a labeller does. For every approved scope we store one **selection** and, for every record, one reason. All numbers in the sample are invented.

```json
{
  "schema": "enable.selection.v1",
  "selection_id": "sel_warranty_k200",
  "connection_id": "con_salesforce_larkfield",
  "purpose": "Judge whether a returned kettle is covered by warranty.",
  "scope_text": "Closed electrical cases about the K-200, July to November 2026. 412 match, we take 300.",
  "approved_by": "user:priya.solvang",
  "approved_at": "2026-12-23T09:01:30Z",
  "signed_in_as": "user:priya.solvang",
  "queries": [
    {
      "query_id": "q1",
      "step": "explore",
      "route": "mcp",
      "tool": "<name taken from tools/list>",
      "tool_list_hash": "sha256:<64 hex characters>",
      "request_hash": "sha256:<64 hex characters>",
      "actor": "agent:explorer",
      "why": "How many cases of this kind exist?",
      "at": "2026-12-23T08:52:10Z",
      "found": 412,
      "count_kind": "exact"
    },
    {
      "query_id": "q2",
      "step": "fetch",
      "route": "rest",
      "tool": "query",
      "tool_list_hash": null,
      "request_hash": "sha256:<64 hex characters>",
      "actor": "job:fetch",
      "why": "Fetch the approved cases.",
      "at": "2026-12-23T09:01:44Z",
      "found": 300,
      "count_kind": "exact"
    }
  ],
  "counts": {
    "matched": 412,
    "count_kind": "exact",
    "taken": 300,
    "left_out": 112,
    "left_out_by_reason": {
      "NO_OUTCOME": 58,
      "COPY_OF_TAKEN": 31,
      "NOT_DRAWN": 23
    }
  },
  "draw": {
    "method": "random within product and month",
    "seed": 20261223
  },
  "compared": [
    {
      "field": "outcome",
      "group": "refund approved",
      "population": 0.38,
      "matched": 0.41,
      "taken": 0.44
    },
    {
      "field": "region",
      "group": "Belgium",
      "population": 0.12,
      "matched": 0.11,
      "taken": 0.02
    }
  ]
}
```

One entry per record that was looked at:

```json
{
  "external_id": "<id of the case in Salesforce>",
  "selection_id": "sel_warranty_k200",
  "query_id": "q2",
  "taken": true,
  "reason_code": "MATCHES_SCOPE",
  "reason_text": "Closed, product K-200, reason electrical, and the outcome is recorded.",
  "decided_by": "rule",
  "rule": "closed = true; product = K-200; outcome is not empty"
}
```

**What must be kept**

1. **Every query**, also those that led nowhere: the exact request, the route, the tool, the agent, the reason, the time, the number found. Tool names are copied from the vendor's `tools/list` as data; no code depends on them. The request is stored as an object and the log holds its hash, because a query can contain a name or an email address and must stay erasable.
2. **A reason for each record**, taken or left out: a code, a sentence, and who decided (`rule`, `agent`, `person`). "Relevant" is not a reason; it must name what in the record decided. A reason written by an agent is its statement, not proof of how it decided. Prefer rules: they can be run again.
3. **Matched, taken, left out.** `taken + left_out = matched`, and the reasons for leaving out add up. The version cannot be frozen if they do not. `count_kind` is `exact`, `at_least` (Gmail gives a lower bound) or `not_known` (Slack gives no total, so say "found so far").
4. **As whom.** `signed_in_as` belongs to every count, because a colleague with other rights gets another number.

**Compare twice**, on outcome, product, period and region, or the fields the user names:

| Comparison | Question it answers |
| --- | --- |
| taken against matched | did the agent pick a skewed part of what fits? |
| matched against population (all records of this kind in the period) | does the scope itself leave out a part of the work? |

- Ask the user when a share differs by more than 10 points, when a group shrinks to less than half its share, or when a group disappears [us]. In the sample Belgium falls from 11 to 2 percent: "Belgium is 11 percent of the matching cases and 2 percent of what we took. Add more, or is that right?" The answer goes into the log and onto the dataset card.
- Judge a group only if at least 30 of its records **matched**; otherwise "too few to say". Do not use the number taken, or a group that was left out would never be noticed. In the sample 45 Belgian cases matched and 6 were taken.
- Shares by outcome count only records that have an outcome. Show the number without one next to them.
- **If more match than are needed, draw by lot**, within product and month, with a stored seed. Do not let the agent choose its favourites [us].
- Take the population from count queries where the system can count. Where it cannot, write "not known" and do not estimate.
- Records the server hides are a gap of their own. Gmail leaves out filtered mail and does not report all of it: show that next to the counts.
- Left-out records: keep id and reason, not the content. Where the route forbids storage, keep nothing about single results.

### Tamper evidence

```
hash(n) = SHA-256( "enable.event.v1" || 0x00 || hash(n-1) || canonical_json(event without hash) )
```

- Canonical JSON follows RFC 8785, so the same content always gives the same bytes.
- `hash(0)` is the hash of the project id and creation time.
- Each dataset version stores the current head of the chain and a Merkle root over its sorted record hashes. The Merkle root lets us prove that one record is in a version without showing the others.
- **What this proves and what it does not.** A chain shows that history was not changed in the middle *if the head is known elsewhere*. Someone with full access to the machine can rebuild the whole chain. So write the head somewhere else at each release: in the exported dataset card, in an email to the owner, optionally as a signature or an RFC 3161 timestamp. Say "tamper-evident", never "tamper-proof".
- **Deletion requests.** Keep personal data out of the log. The log holds hashes; the raw item can then be erased and the chain still verifies. Use a keyed hash (HMAC) for anything short enough to guess, such as an email address, because a plain hash of an email address can be reversed by trying.
- **Withdrawal.** `source.withdrawn` finds every record derived from a source and every version and trained model that used them. The interface must say honestly that a model already trained is not changed by this.
- **Deleted at the source, or disconnected.** Erase the raw items, the records made from them, the stored queries and left-out lists, and every export file that contains them; write `object.erased` for each. Versions that used them stay as a list of hashes, are marked "can no longer be rebuilt", and cannot be exported or used for training again. A benchmark that loses items becomes a new version with a new baseline, so scores before and after are not compared.
- **A time limit on derived data.** Google's addendum (2 b) allows "Google Technical Information", which includes embeddings, indexes and "findings" from its access points, to be stored for at most 30 days. Embeddings and selection counts from Gmail may fall under it. Keep them as objects with an erase date, never in the log line itself. *Lawyer:* whether our counts are meant.

## 10. Dataset versions

| | Works without server or account | Unit of a version | Sees changed records | Licence | Verdict |
| --- | --- | --- | --- | --- | --- |
| **Own content-addressed manifest** | yes, plain files | record | yes, by hash | ours | **recommended** |
| [DVC](https://github.com/treeverse/dvc) 3.67 | yes; `dvc init --no-scm` works without Git but loses `dvc diff` | file | no, file level | Apache-2.0 | good for teams that already use Git. Owned by lakeFS [since November 2025](https://lakefs.io/blog/lakefs-acquires-dvc/) |
| [lakeFS](https://github.com/treeverse/lakeFS) | no, runs as a server | object in a bucket | no | **Business Source License 1.1** (current [LICENSE](https://github.com/treeverse/lakeFS/blob/master/LICENSE)), Apache-2.0 after four years | for company data lakes |
| [Hugging Face Hub](https://huggingface.co/docs/hub/repositories-getting-started) | no: account and upload | file in a Git repository, large files through Xet | no | service | **export target**, only when the user asks |
| [Dolt](https://github.com/dolthub/dolt) | yes, one program, Git-like commands on SQL tables | row | yes, best in class | Apache-2.0 | strong second choice; but one more program to install, and nested chat records do not fit tables well [us] |

### The layout

```
.enable/
  objects/ab/abcdef...        raw items and records, file name = sha256 of the content
  events.jsonl                the log with the hash chain
  versions/v3.json            the manifest
  export/v3/train.jsonl       built from the manifest, can be deleted and rebuilt
```

```json
{
  "schema": "enable.manifest.v1",
  "dataset": "ds_returns_sft",
  "version": 3,
  "use": "training",
  "parent": "sha256:<manifest hash of version 2>",
  "created_at": "2026-12-23T10:02:11Z",
  "records_file": "sha256:<sorted list of record_id, content_hash, split, group_id>",
  "merkle_root": "sha256:<root over the sorted content hashes>",
  "counts": {"train": 812, "validation": 90, "blocked": 47, "quarantined": 12, "held": 38},
  "benchmark": "sha256:<manifest hash of the benchmark it was checked against>",
  "checks": {"pii": "2026.12.1", "overlap_8_words": "2026.12.1"},
  "permissions": [{"source_id": "src_salesforce_larkfield", "use": "training", "state": "allowed", "event": 20391}],
  "selections": ["sha256:<hash of the closed selection>"],
  "event_head": {"seq": 20418, "hash": "<64 hex characters>"},
  "contains_sample_data": true
}
```

- **`use` is part of the version.** A version is frozen for `benchmark` or for `training`. `permissions` names, for each source, the event that recorded the basis it relied on. Export and the start of training check the current state again; if it is no longer `allowed`, they stop and name the source.
- The version **is** the hash of this file. "v3" is a name for people.
- A new version stores only new records; unchanged ones are already there. Compare two versions by comparing two sorted lists: added, removed, changed.
- Versions never change. A fix makes a new one, a withdrawal marks the old one and explains why.
- Write to a temporary file, flush, rename. Then a crash leaves the old version whole.
- Every benchmark result and every training run stores the manifest hashes it used. That is what makes "trained on v3, tested on b1" provable.
- Files are hashed again at each release and at start-up on demand. A mismatch **blocks** the release.
- SQLite is fine as an index for the interface, but it must be possible to rebuild it from the files.

## 11. What could not be verified

- **The starting permissions in section 2 are our reading of the vendors' terms**, not legal advice. Sources and open legal questions are in `connectors.md`, sections 1 and 12.
- **The use gate, the selection evidence and erasing on disconnect are a design.** None of it was built or run. The 10 point limit and the rule of half a share are starting values.
- **Whether Google's 30 day limit covers our counts and embeddings** is open.
- **Accuracy on real customer data.** No model named here was tested on real company tickets. The published scores disagree strongly, see section 3.
- **Which stand-in method is best for fine-tuning current language models.** The best study found covers names only and older models.
- **Safe amounts of outside data.** The caps in section 5 are our judgement. No paper gives a safe number for sets of 500 to 50,000 records; the 250 documents result is for training from scratch and one simple attack.
- **Trait transfer between models** (subliminal learning) has no known data filter. We can only record the model that wrote the text.
- **EDPB guidelines 01/2025 on pseudonymisation**: no final version was found, only the consultation text of January 2025.
- **AI preference signals** can still change; both IETF documents are drafts. `noai` and `tdm-reservation` were not read.
- **OASIS Data Provenance Metadata**: public review ended 2026-06-12; nothing later was found.
- Thresholds marked [us] are starting values. They need tuning on the first real dataset.

## 12. What we ran

On this Mac (Apple M4 Pro), 2026-12-23, in a throwaway environment, with invented data.

| Test | Result |
| --- | --- |
| Presidio 2.2.366, 16 sentences | 18 of 21 marked items covered; about 16 ms per sentence; errors listed in section 3 |
| Exact duplicates, 50,000 texts | 0.5 s |
| 8 words in a row against 300 benchmark texts, 50,000 texts | 30 of 30 planted overlaps found, no others, 1.0 s |
| datasketch MinHash, 128 permutations, 50,000 texts with 500 near copies (three words changed) | threshold 0.7: 405 of 500 in 8.9 s; threshold 0.5: 499 of 500 in 9.7 s |
| SemHash 0.6.1, default model, threshold 0.95, same texts | removed 237 of 500 near copies in 9.2 s. Random words are an unfair test for a meaning model: tune the threshold on real text |
| Hash chain, 200,000 events | written in 0.65 s, verified in 0.67 s. A changed event and a deleted event were both found at the right place. **Cutting off the end, and rebuilding the whole chain, were not found by the chain itself, only by comparing with a stored head** |

**Not run:** the permission check per use, selection evidence and erasing on disconnect, the PII language models, cleanlab, any prompt injection detector, any training, Croissant export, DVC, lakeFS and Dolt.

