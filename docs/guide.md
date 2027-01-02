# Guide

The details behind the [README](../README.md).

## The desktop app

```
npm run app
```

`desktop/main.ts` shows `web/` in a window with [Electron](https://electronjs.org). It starts the server itself, on the Node inside Electron, and stops it when it closes. To sign in, the app opens the browser and the server keeps the login for it (`server/app.ts`). That works only on port 4320, which is registered at Google. With login off the app takes another port when 4320 is taken. Only one server at a time works on the same `data/` (`holdData` in `server/files.ts`).

## Signing in

Login is off (`LOGIN=false` in `.env`), and everything belongs to whoever sits at this computer. With `LOGIN=true` and the keys below, people sign in with Google or GitHub ([Better Auth](https://better-auth.com), `server/login.ts`), and each has a folder of their own in `data/users/` (`server/who.ts`). What was made before stays in `data/` and shows again when login is off.

1. Copy `.env.example` to `.env`, set `LOGIN=true` and fill in `BETTER_AUTH_SECRET`.
2. Register an app at Google (OAuth client, type web) or GitHub (OAuth app), or both. The callback is `http://127.0.0.1:4320/api/auth/callback/google`, or `/github` at the end.

## Connectors

Every connector is an MCP server: that of the vendor or one from [Nango](https://nango.dev) (`connectors/connectors.json`), or any other on the web with "Add your own". `server/mcp.ts` keeps them in `mcp.json`, outside of git, and their keys and logins never go to the page.

- **Linear, Notion and Confluence** need only their login, which opens in the browser (`server/mcp-login.ts`).
- **Gmail, Outlook, Slack, Salesforce, Zendesk and GitHub** go through Nango, which has apps of its own there (`server/nango.ts`). Put its API key into `.env` as `NANGO_API_KEY`. The person only signs in. Nango keeps the login and sees the records that pass.
- **ServiceNow** goes through Nango too, with an app that an admin registers in ServiceNow (System OAuth > Application Registry, callback `https://api.nango.dev/oauth/callback`). The person types its client ID and secret and the address.
- **Workday** goes through Nango with an API client for integrations: token domain, tenant, client ID, client secret and refresh token. An admin makes it and chooses what it may read.
- **SAP** needs the address of the MCP server of your company (MCP Gateway in SAP Integration Suite), and an app registered there with the callback `http://127.0.0.1:4320/signed-in/mcp`.
- Press a connector, a search provider or the sandbox to see its log: which agent did what there, and when. It comes from `calls.jsonl` (`server/calls.ts`) and stays when a project is deleted.
- Agents only read. A login is asked for reading alone where the server names its rights, and agents get only the tools that the server marks as read-only. Nango marks none, so those are named one by one in `connectors.json`.
- Every tool of a system takes `keep`: then the server writes the items of the answer as records to a volume beside the sandboxes (`server/records.ts`), one for each project, which is deleted with the project. The records that rows and tasks rest on are also saved with the dataset.
- The lead, the planner, the researcher and the two builders can use every connector (`mcp: *` in `agents/`). Other agents get one when it is turned on for them.
- With `codemode` an agent writes a script that calls its tools, for example to keep all pages of a list. It runs on this computer in a closed QuickJS sandbox. Tools that ask the person something cannot be called from a script.
- A server of your own asks before each call, until that is switched off. With signing in, private addresses are refused.

## Agents, Skills and Tools

What a person changes on these pages lies in `data/team/` as markdown files over those in `agents/` and `skills/`. The folder is a git repository, so every change has a version to go back to. Open chats use a change from the next request on.

- **Tools** a person makes are a shell command, a Python script or an HTTP request (`server/custom.ts`). Commands and scripts run in the agent's sandbox, closed off from this computer.
- A new tool is on for no agent, and asks before each call until that is switched off. Keys stay in `tools.json`, outside of git, and never go to the page.
- **Triggers** start an agent on a schedule, or when a project starts, a dataset or training ends, or a tool is called (`server/triggers.ts`). The chats they start use the model without a question, but everything else that costs money still asks there. They set off no other triggers.
- `calls.jsonl` has one line per call of a tool: when, which agent, and whether it worked.

## Your models in other apps

A trained model answers any program that can talk to OpenAI, while PTA is open (`server/endpoint.ts`). Under Try it, "Use it in other apps" has the address, the name of the model and the key.

```python
from openai import OpenAI
client = OpenAI(base_url="http://127.0.0.1:4320/v1", api_key="gw-...")
client.chat.completions.create(model="mac/my-model", messages=[{"role": "user", "content": "Hello"}])
```

- It knows `/v1/chat/completions`, with and without `stream`, and `/v1/models`.
- **Instructions:** the ones a model was trained with are said first, as in the app. A request with a system message of its own replaces them.
- **Settings:** `temperature` is 0 when the request names none, as in the app. `top_p` and `max_tokens` work, up to 4,000 tokens. Tools, `stop`, pictures, `n`, penalties, `logprobs` and JSON formats are refused with an error, and other settings are ignored.
- **On this Mac** one answer is made at a time, and a conversation has at most 16,000 tokens. While a model trains here, the others do not answer. A decision model reads the last message and answers with the likeliest of its answers.
- **At Tinker and Fireworks** a model is off until you turn it on, after a question with the price. Each answer starts a program first, which takes 10 to 20 seconds, and a stream brings it in one piece.
- **The key** is in `endpoint.json` in the data folder, one for each person, and opens only the models of that person. Delete the file to get a new one. Web pages cannot use the address, and other computers cannot reach it.
- The app answers a question about a row the model was trained on. A score still refuses it.

## Wallpaper

Settings, in the menu and at the top right of the first page, has the wallpapers of the first page: Lift-off, the same at night, The Local Line, or none. The browser keeps the choice. The pictures are drawn in code (`web/src/scenery/`), and stand still for a person who asks the system for less motion.

## How it is put together

| Folder | What it is |
| --- | --- |
| `agents/` | The agents that come with PTA, one markdown file each: model, tools, skills, prompt |
| `skills/` | What the agents can read up on, as it comes with PTA |
| `providers/` | What each training provider can do: techniques, models, data, price. The page and the agents read these files |
| `connectors/` | The list of systems and their logos |
| `server/` | The harness on Pi Durable (`chats.ts`, `tools.ts`), datasets, training, and the web server |
| `web/` | The interface |
| `docs/` | The mission and the research notes from the first version, and how the public datasets are indexed |
| `data/` | Everything it writes, as plain files. Not in git |

Each chat is one Pi Durable session. The lead hands work to the others with the tool `delegate`, and each of them works in a conversation of its own, which the panel on the right shows. They work beside the lead, who stays free to talk, and their reports come into the chat by themselves. The planner hands work on in the same way, to a swarm of builders at once, each with a mission of its own, and waits for them. Tasks that they save in one dataset are put together, and `check_task` runs four at a time. Whoever got work from a teammate cannot hand it on. Work goes on after a crash or a restart. While an agent or a training is at work, the Mac does not go to sleep by itself (`server/awake.ts`). Waiting for an answer of the person does not count, and a closed lid still puts it to sleep.

A dataset is a folder: `rows.jsonl` for a table, or `tasks/<name>/` in the Harbor format. Every row and task names the records it rests on. The folder is also a git repository of its own: each change is a commit, and History on its page shows them.

The search on the page Datasets finds your own datasets and, under Suggested, public ones. The + there, or a request in the chat, adds a public dataset from Hugging Face (as a table, about 10,000 rows or 50 MB at most) or Harbor Hub (as tasks, 1,000 at most). Nothing is copied: `dataset.json` names the hub, the dataset and its exact version, and `server/hubs.ts` reads from there when it is needed, rows into memory and tasks into a temporary folder that goes when the server ends. So it cannot be changed here, but split, checked, scored and trained on. Training writes the rows it uses into `data/runs`. Neither hub needs a login. Tasks with a Docker Compose file or links are left out, because they could reach files of this computer.

The page Local Models lists the open models that this Mac can train (`server/local-models.ts`), LLMs and decision models: which are downloaded, and whether the GPU has room to let each one answer and be trained. macOS says how much memory the GPU may use, and what each model needs was measured. A model can be downloaded, deleted, and loaded onto the GPU or taken off it. One that is loaded there stays until something else needs the room. The files are in `data/models`.

The decision models are [Kev](https://github.com/jaredpalmer/kev): an open Qwen3.5 with an add-on and a small head, which gives each of the given answers a probability (`server/decide.py`). Try it asks one as it is. A training (`sft`, where "mac") goes on from the add-on and the head, so what comes out is a decision model again. `server/mac.py` runs both kinds.

Each technique is a tool of the training server (`server/training-mcp.ts`). With `rejection_sampling` the model as it is answers every training prompt several times, once and before the first step, the good answers are kept (`server/kept.py`), and the training goes on with them as `sft` does, on this Mac, at Tinker or at Fireworks. Good is what equals the answer column, or what graders give at least the threshold. An answer that was cut off is never kept, an exact copy only once. When none is good, the run fails before anything is trained. The training has no logins, so it writes the answers to `answers.json` in its folder and waits, and the server adds the grades (`server/grading.ts`). `rl` uses them in the same way in every step: the reward of an answer is the points of the graders, or without them 1 when it is the answer of the row, counted as in a test. A run keeps its graders as they were when the person said yes.

A training can go on from a finished model (`continue_from` of the training tools). It becomes a model of its own, and the earlier one stays as it is. It has to be at the same place and from the same base model.

- Only the weights come along. The optimizer starts anew everywhere, because the rows, the technique and the learning rate can be others.
- This Mac copies the earlier add-on into the folder of the new training (`start/`). Tinker loads the saved weights of the earlier model, so nothing more is stored there. Fireworks needs a training state of its own, which is saved since 1 January 2027 and kept there for about 30 days. Together gets the name of the earlier model. Prime Intellect cannot do it from here. Fireworks and Together were never tried.
- `learned.json` in the folder of a training has the prompts and sources it learned from, and `earlier.json` those of all trainings before it. Test rows that are in either are refused, also when an earlier model or its dataset is deleted. A training from before this was kept has its prompts in its folder, and its sources are looked up in its dataset if that is still there.

`score_models` measures models on a dataset, after a yes in the chat (`server/scores.ts`). A table counts when its answers are a short list of values: models answer the test rows, or all rows when none is marked. Besides LLMs, it measures the decision models that OpenRouter offers, which pick one of the given answers. Free text needs graders (`server/graders.ts`, page Graders), each of which gives a text points from 0 to 1. One asks a decision model, also one on this Mac, or an LLM: it has a prompt with `{generated}` for the text and `{prompt}` for its task, and up to 10 questions, each a noul (yes or no), a score or a choice, as in the API of Jev. The other is a JavaScript function, which runs on this computer in an engine of its own (QuickJS in WebAssembly, as codemode does), without internet, files or packages, and with limits on memory and time. A check that needs a package or the internet belongs in a Harbor task. The builder writes them, and the reviewer tries them on texts whose quality is known (`try_graders`). Success is the mean of all answers, by the weight of each question or script. A new weight changes the Scoreboard without a new measurement. The Scoreboard also shows the prompt that each model got. A Harbor task brings its own test, so it takes no grader. It also measures the open models that this Mac can train, as they are before a training, and the page marks one of them as recommended. On Harbor tasks all of them work through a small agent (`server/solver.py`) that runs on this computer and sends its commands into Docker, so no login enters the container. The results are in `scores.json` and belong to one version.

`packages/dataset-search` searches the public datasets of Hugging Face, Harbor Hub and Kaggle on this computer, and asks no language model. It is a package of its own that other projects can use, and `server/find.ts` gives it its folder. An index in `data/search` ([LanceDB](https://lancedb.com)) finds a dataset by its words and by its meaning, and what is typed wrong is corrected first. Nothing is imported from Kaggle. `packages/dataset-search/docs/how-it-works.md` says how each hub is read into the index.

With a key on the page Connectors (Exa, Firecrawl, Tavily, Brave Search or Parallel), the lead, the scout, the planner and the researcher can search the web, after a yes in the chat that names the queries and the price. `server/search.ts` has one entry per provider.

With Docker or [Daytona](https://daytona.com) added on the page Connectors, every agent has a shell, each in a sandbox of its own. `server/sandbox.ts` says what a provider has to do: open, run, read, write, delete, and a volume for the records. `server/docker.ts` and `server/daytona.ts` do it, and another one is a file like these. When several are added, the person picks there which one new projects use. A project stays where its records are. It opens by itself when an agent needs it, without a question. It has internet and the records of the project, but no files or keys of this computer, and it is deleted after an hour. A container in Docker cannot reach private networks, so neither the servers of this computer nor those of the office or home. Only the instructions of an agent keep it from sending records elsewhere. `mount_dataset` copies a dataset into the sandbox as a folder, and `commit_dataset` saves what the agent changed there as one version, after checking ids, sources and paths (`server/mount.ts`). What was not committed goes with the sandbox. `import_file` turns a file the dataset builder made there into rows, without a model retyping it. The source of such a row is a public link; only its form is checked, not whether the page exists.
