# Groundwork

A web chat with a team of agents that helps a person train a model of their own, fitted to a goal.

1. **Goal**: what the model does, and whether that needs a decision model or an LLM.
2. **Benchmark**: cases with a right answer, and what existing models reach on them at what cost.
3. **Dataset**: tagged rows or Harbor tasks, from connected systems and the web. Nothing in it is also in the benchmark.
4. **Training**, and 5. **Try it**.

"Groundwork" is a placeholder name.

## Start

Needs Node 25.1 or newer and a login in the [Pi](https://pi.dev) coding agent. Docker and `harbor` are needed to check RL tasks, `harbor` also to import them, `uv` to train.

```
npm install
npm start        # http://127.0.0.1:4320
npm run check    # lint, types and tests; runs before every commit
```

### The desktop app

```
npm run app
```

`desktop/main.ts` shows `web/` in a window with [Electron](https://electronjs.org). It starts the server itself, on the Node inside Electron, and stops it when it closes. To sign in, the app opens the browser and the server keeps the login for it (`server/app.ts`). Google accepts that only on port 4320, so the app does not open while `npm start` runs.

### Signing in

Login is off (`LOGIN=false` in `.env`), and everything belongs to whoever sits at this computer. With `LOGIN=true` and the keys below, people sign in with Google or GitHub ([Better Auth](https://better-auth.com), `server/login.ts`), and each has a folder of their own in `data/users/` (`server/who.ts`). What was made before stays in `data/` and shows again when login is off.

1. Copy `.env.example` to `.env`, set `LOGIN=true` and fill in `BETTER_AUTH_SECRET`.
2. Register an app at Google (OAuth client, type web) or GitHub (OAuth app), or both. The callback is `http://127.0.0.1:4320/api/auth/callback/google`, or `/github` at the end.

### Connectors

Every connector is an MCP server: that of the vendor or one from [Nango](https://nango.dev) (`connectors/connectors.json`), or any other on the web with "Add your own". `server/mcp.ts` keeps them in `mcp.json`, outside of git, and their keys and logins never go to the page.

- **Linear, Notion and Confluence** need only their login, which opens in the browser (`server/mcp-login.ts`).
- **Gmail, Outlook, Slack, Salesforce, Zendesk and GitHub** go through Nango, which has apps of its own there (`server/nango.ts`). Put its API key into `.env` as `NANGO_API_KEY`. The person only signs in. Nango keeps the login and sees the records that pass.
- **ServiceNow** goes through Nango too, with an app that an admin registers in ServiceNow (System OAuth > Application Registry, callback `https://api.nango.dev/oauth/callback`). The person types its client ID and secret and the address.
- **Workday** goes through Nango with an API client for integrations: token domain, tenant, client ID, client secret and refresh token. An admin makes it and chooses what it may read.
- **SAP** needs the address of the MCP server of your company (MCP Gateway in SAP Integration Suite), and an app registered there with the callback `http://127.0.0.1:4320/signed-in/mcp`.
- Agents only read. A login is asked for reading alone where the server names its rights, and agents get only the tools that the server marks as read-only. Nango marks none, so those are named one by one in `connectors.json`.
- Every tool of a system takes `keep`: then the server writes the items of the answer as records to a volume at Daytona (`server/records.ts`), one for each project, which is deleted with the project. The records that rows and tasks rest on are also saved with the dataset.
- The lead, the researcher and the two builders can use every connector (`mcp: *` in `agents/`). Other agents get one when it is turned on for them.
- With `codemode` an agent writes a script that calls its tools, for example to keep all pages of a list. It runs on this computer in a closed QuickJS sandbox. Tools that ask the person something cannot be called from a script.
- A server of your own asks before each call, until that is switched off. With signing in, private addresses are refused.

### Agents, Skills and Tools

What a person changes on these pages lies in `data/team/` as markdown files over those in `agents/` and `skills/`. The folder is a git repository, so every change has a version to go back to. Open chats use a change from the next request on.

- **Tools** a person makes are a shell command, a Python script or an HTTP request (`server/custom.ts`). Commands and scripts run in the agent's sandbox at Daytona, never on this computer.
- A new tool is on for no agent, and asks before each call until that is switched off. Keys stay in `tools.json`, outside of git, and never go to the page.
- **Triggers** start an agent on a schedule, or when a project starts, a dataset or training ends, or a tool is called (`server/triggers.ts`). The chats they start use the model without a question, but everything else that costs money still asks there. They set off no other triggers.
- `calls.jsonl` has one line per call of a tool: when, which agent, and whether it worked.

## How it is put together

| Folder | What it is |
| --- | --- |
| `agents/` | The agents that come with Groundwork, one markdown file each: model, tools, skills, prompt |
| `skills/` | What the agents can read up on, as it comes with Groundwork |
| `providers/` | What each training provider can do: techniques, models, data, price. The page and the agents read these files |
| `connectors/` | The list of systems and their logos |
| `server/` | The harness on Pi Durable (`chats.ts`, `tools.ts`), datasets, training, and the web server |
| `web/` | The interface |
| `docs/` | The mission and the research notes from the first version, and how the public datasets are indexed |
| `data/` | Everything it writes, as plain files. Not in git |

Each chat is one Pi Durable session. The lead hands work to the others with the tool `delegate`, and each of them works in a conversation of its own, which the panel on the right shows. They work beside the lead, who stays free to talk, and their reports come into the chat by themselves. Work goes on after a crash or a restart.

A dataset is a folder: `rows.jsonl` for a table, or `tasks/<name>/` in the Harbor format. Every row and task names the records it rests on. The folder is also a git repository of its own: each change is a commit, and History on its page shows them.

The search on the page Datasets finds your own datasets and, under Suggested, public ones. The + there, or a request in the chat, adds a public dataset from Hugging Face (as a table, about 10,000 rows or 50 MB at most) or Harbor Hub (as tasks, 1,000 at most). Nothing is copied: `dataset.json` names the hub, the dataset and its exact version, and `server/hubs.ts` reads from there when it is needed, rows into memory and tasks into a temporary folder that goes when the server ends. So it cannot be changed here, but split, checked, scored and trained on. Training writes the rows it uses into `data/runs`. Neither hub needs a login. Tasks with a Docker Compose file or links are left out, because they could reach files of this computer.

`score_models` measures models on a dataset, after a yes in the chat (`server/scores.ts`). A table counts when its answers are a short list of values: models answer the test rows, or all rows when none is marked. Besides LLMs, it measures the decision models that OpenRouter offers, which pick one of the given answers. Free text needs graders (`server/graders.ts`, page Graders), each of which gives a text points from 0 to 1. One asks a decision model or an LLM: it has a prompt with `{generated}` for the text and `{prompt}` for its task, and up to 10 questions, each a noul (yes or no), a score or a choice, as in the API of Jev. The other is a Python script, which runs in the sandbox of the agent. The builder writes them, and the reviewer tries them on texts whose quality is known (`try_graders`). Success is the mean of all answers, by the weight of each question or script. A new weight changes the Scoreboard without a new measurement. A Harbor task brings its own test, so it takes no grader. On Harbor tasks they work through a small agent (`server/solver.py`) that runs on this computer and sends its commands into Docker, so no login enters the container. The results are in `scores.json` and belong to one version.

`server/find.ts` searches the public datasets of Hugging Face, Harbor Hub and Kaggle on this computer, and asks no language model. An index in `data/search` ([LanceDB](https://lancedb.com)) finds a dataset by its words and by its meaning, and what is typed wrong is corrected first. Nothing is imported from Kaggle. `docs/dataset-search.md` says how each hub is read into the index.

With a key from the page Search Providers (Exa, Firecrawl, Tavily, Brave Search or Parallel), the lead can search the web, after a yes in the chat that names the queries and the price. `server/search.ts` has one entry per provider.

With a key from the page Sandboxes, every agent has a shell at [Daytona](https://daytona.com) (`server/sandbox.ts`), each in a sandbox of its own. It opens by itself when an agent needs it, without a question. It has internet and the records of the project, but no files or keys of this computer, and Daytona deletes it after an hour. Only the instructions of an agent keep it from sending records elsewhere. `mount_dataset` copies a dataset into the sandbox as a folder, and `commit_dataset` saves what the agent changed there as one version, after checking ids, sources and paths (`server/mount.ts`). What was not committed goes with the sandbox. `import_file` turns a file the dataset builder made there into rows, without a model retyping it. The source of such a row is a public link; only its form is checked, not whether the page exists.

## What is not real yet

- **Of the connectors, only Gmail and Zendesk were read with a real account since they moved to MCP**, with logins that were at Nango already. The others, and signing in, were tested against stand-in servers.
- **It is not ready for the internet.** The server answers only on this computer, and the agents of everybody use the Pi login of the owner and run Docker and training on this Mac.
- **Training on this Mac** needs an Apple chip and `uv`. It teaches Qwen3 4B from a table dataset (`server/mac.py`), and the model stays in `data/runs` until it is deleted on the page Models. The open model lies in `data/models` (2.1 GB) and is downloaded once if it is missing.
- **Training at Fireworks, Tinker and Together was never run against a real account either.** `server/hosted.py` does it, for table datasets. The question before the start names the most it can cost.
- **The search providers were never asked with a real key.** Only their answer to a wrong key was seen.
- **Training at Prime Intellect was never run against a real account.** It needs a key, which the page Training Providers checks and keeps in `data/provider-keys.json`, readable only by you. It covers table datasets. Harbor tasks cannot be sent there from a folder.
