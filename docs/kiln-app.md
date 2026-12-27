# Kiln desktop app, looked at from the inside

24 December 2026, version 1.3.1 (released 3 December), in a clean macOS 27 VM with the sample project from Kiln's own repository.
Screenshots: `docs/research/kiln-app/` (33 pictures). First without, then with a free Kiln login. No provider key was used, so no model of ours was run or trained.

## What it is
A menu bar icon that starts a local web server (port 8757) and opens it in the browser. A workbench for prompts, evals, search, tools and fine-tuning. The person leads through 13 menu items.

## Seen in the app
- Setup requires a name and email; submitting also calls `kiln.app/api/subscribe_to_newsletter`. We used local settings instead.
- Fine-tuning is one long form: base model, prompt method, reasoning, tools, skills, dataset, settings. No price and no duration on it.
- Training goes to Fireworks, Together or Google Vertex. Export to six JSONL formats works without a key.
- **On the screens, training and test cases can overlap without a warning.** A training set made from the sample: 6 of 10 training examples were in the test set, the other 4 in the golden set that checks the judge. The assistant did notice it (below).
- Evals: a five-step path; hints at 25 test cases and 12 rated ones; judges are compared with human ratings.
- Comparison: table, radar, and a chart with two free axes. It shows "+12%" on 10 cases without any word about chance.
- No connectors to systems such as Salesforce or Zendesk, no personal data check and no reinforcement learning found in the screens or the source.

## With the login
- **Assistant** (about a minute per answer): starts with internal terms ("Project Operations mode") and raw API paths, turns to plain English when asked. For "just train it now" with 12 tickets it gave a cost range, warned that training can't be refunded, and said better instructions usually win below about 50 examples. It raised the overlap unasked and removed the 7 shared tickets on request (checked on disk: 5 left). It saved this without a separate confirmation; the request was explicit.
- **Eval builder:** one plain sentence, then two sharp clarifying questions with ready answers (within 20 s), a rewritten rule (2 s), a plan with 66 cases, half of them tricky (about 16 s). Creating the cases needs a provider key.
- **Data guide:** a detailed description of realistic inputs from 15 tickets, in one to three minutes. Without a provider key the next step shows a raw validation error.

## From the source code only
- Status page of a training: details, status word, "Reload Status", link to the provider's dashboard.
- `app/mcp/kiln_mcp_server/skill`: written know-how for agents. `references/knowledge/train_val_test.md` says "The splits must not share an item, and Kiln does not check that they do not". `fine_tuning.md` calls fine-tuning "mostly for expert users".
- `/api/statistics` computes confidence intervals; found only as an interface for agents.

## Not seen
The last step of the eval builder (provider key), a real training (paid key), the assistant running experiments, and the quality of generated data and judges.

## Licence
The Python libraries are MIT. The desktop app is free to use, all rights reserved: look at it for ideas, don't copy its code or texts.
