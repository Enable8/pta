# Groundwork

A web chat with a team of agents that turns a company's own records into datasets, and uses them to post-train a model.

"Groundwork" is a placeholder name.

## Start

Needs Node 25.1 or newer and a login in the [Pi](https://pi.dev) coding agent. Docker and `harbor` are needed to check RL tasks, `uv` to train.

```
npm install
npm start        # http://127.0.0.1:4320
npm run check    # lint, types and tests; runs before every commit
```

## How it is put together

| Folder | What it is |
| --- | --- |
| `agents/` | One markdown file per agent: model, tools, skills, prompt. A new file is a new agent |
| `skills/` | What the agents can read up on. The Skills tab shows these files |
| `providers/` | What each training provider can do: techniques, models, data, price. The page and the agents read these files |
| `connectors/` | The list of systems, their logos, and the records |
| `server/` | The harness on Pi Durable (`chats.ts`, `tools.ts`), datasets, training, and the web server |
| `web/` | The interface |
| `docs/` | The mission and the research notes from the first version |
| `data/` | Everything it writes, as plain files. Not in git |

Each chat is one Pi Durable session. The lead hands work to the others with the tool `delegate`, and each of them works in a conversation of its own, which the panel on the right shows. Work goes on after a crash or a restart.

A dataset is a folder: `rows.jsonl` for a table, or `tasks/<name>/` in the Harbor format. Every row and task names the records it rests on. The folder is also a git repository of its own: each change is a commit, and History on its page shows them.

`score_models` measures models on a dataset, after a yes in the chat (`server/scores.ts`). A table counts when its answers are a short list of values: models answer the test rows. On Harbor tasks they work through a small agent (`server/solver.py`) that runs on this computer and sends its commands into Docker, so no login enters the container. The results are in `scores.json` and belong to one version.

## What is not real yet

- **All connectors hold sample records.** The Zendesk texts are public complaints from the US consumer bureau CFPB with invented names. The other seven systems belong to an invented company. `server/connectors.ts` is the one place where a real system goes in.
- **Training on this Mac** needs an Apple chip and `uv`. It teaches Qwen3 4B from a table dataset (`server/mac.py`), and the model stays in `data/runs`. The open model lies in `data/models` (2.1 GB) and is downloaded once if it is missing.
- **Training at Prime Intellect was never run against a real account.** It needs a key, which the page Training Providers checks and keeps in `data/provider-keys.json`, readable only by you. The other providers there can be connected, but the agents cannot train at them yet. It covers table datasets. Harbor tasks cannot be sent there from a folder.
