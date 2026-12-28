# Groundwork

A web chat with a team of agents that turns a company's own records into datasets, and uses them to post-train a model.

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

Without the keys below there is no login, and everything belongs to whoever sits at this computer. With them, people sign in with Google or GitHub ([Better Auth](https://better-auth.com), `server/login.ts`), and each has a folder of their own in `data/users/` (`server/who.ts`). What was made before stays in `data/` and shows again without the keys.

1. Copy `.env.example` to `.env` and fill in `BETTER_AUTH_SECRET`.
2. Register an app at Google (OAuth client, type web) or GitHub (OAuth app), or both. The callback is `http://127.0.0.1:4320/api/auth/callback/google`, or `/github` at the end.

### Connectors

All of them read real accounts through [Nango](https://nango.dev), which keeps the logins. Put its API key into `.env` as `NANGO_API_KEY`, and create these integrations there, with exactly these ids: `google-mail`, `outlook`, `slack`, `salesforce`, `zendesk`, `sap-odata-basic`, `workday-refresh-token`, `github-app`, `confluence`, `notion`, `linear` and `servicenow-oauth2-cc`. `server/nango.ts` holds what is asked of each system.

- The server only reads. Notion and Linear take their questions as POST, so `server/nango.ts` allows it at those two addresses alone. It asks only for rights to read. Nango's own defaults go further, so the rights are named in the code. Salesforce has no right that only reads, and SAP, Workday and ServiceNow set the rights on their side: connect those with a user who can only read. Notion is asked only for reading too, but its docs do not say that this narrows the shared app of Nango, which may write. An app of our own would settle it.
- People never see a page of Nango: `web/src/connectors.tsx` opens the login window of the system itself. What they type for Zendesk, SAP, Workday and ServiceNow goes from the browser to Nango, not through our server. The login window names Nango until we register apps of our own.
- One search looks at the newest 300 records, in Gmail 100. Slack shows only public channels the app was added to.
- A record is kept in `records/` once a row or task rests on it, also after the system is removed.

### Agents, Skills, Tools and MCP

What a person changes on these pages lies in `data/team/` as markdown files over those in `agents/` and `skills/`. The folder is a git repository, so every change has a version to go back to. Open chats use a change from the next request on.

- **Tools** a person makes are a shell command, a Python script or an HTTP request (`server/custom.ts`). Commands and scripts run in the agent's sandbox at Daytona, never on this computer.
- **MCP** servers are remote only (`server/mcp.ts`), with a key if they need one. Logins with OAuth are not supported.
- A new tool or server is on for no agent, and asks before each call until that is switched off. Keys stay in `tools.json` and `mcp.json`, outside of git, and never go to the page. With signing in, private addresses are refused.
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
| `docs/` | The mission and the research notes from the first version |
| `data/` | Everything it writes, as plain files. Not in git |

Each chat is one Pi Durable session. The lead hands work to the others with the tool `delegate`, and each of them works in a conversation of its own, which the panel on the right shows. Work goes on after a crash or a restart.

A dataset is a folder: `rows.jsonl` for a table, or `tasks/<name>/` in the Harbor format. Every row and task names the records it rests on. The folder is also a git repository of its own: each change is a commit, and History on its page shows them.

Import on the page Datasets, or a request in the chat, adds a public dataset from Hugging Face (as a table, about 10,000 rows or 50 MB at most) or Harbor Hub (as tasks, 1,000 at most). Nothing is copied: `dataset.json` names the hub, the dataset and its exact version, and `server/hubs.ts` reads from there when it is needed, rows into memory and tasks into a temporary folder that goes when the server ends. So it cannot be changed here, but split, checked, scored and trained on. Training writes the rows it uses into `data/runs`. Neither hub needs a login. Tasks with a Docker Compose file or links are left out, because they could reach files of this computer.

`score_models` measures models on a dataset, after a yes in the chat (`server/scores.ts`). A table counts when its answers are a short list of values: models answer the test rows. On Harbor tasks they work through a small agent (`server/solver.py`) that runs on this computer and sends its commands into Docker, so no login enters the container. The results are in `scores.json` and belong to one version.

With a key from the page Search Providers (Exa, Firecrawl, Tavily, Brave Search or Parallel), the lead can search the web, after a yes in the chat that names the queries and the price. `server/search.ts` has one entry per provider.

With a key from the page Sandboxes, every agent has a shell at [Daytona](https://daytona.com) (`server/sandbox.ts`), each in a sandbox of its own. The person says yes once for each, when it is opened. It has internet and none of the files, keys or records of this computer, and Daytona deletes it after an hour. What an agent types there leaves this computer; only its instructions keep records out of it. `import_file` turns a file the dataset builder made there into rows, without a model retyping it. The source of such a row is a public link; only its form is checked, not whether the page exists.

## What is not real yet

- **Of the connectors only Zendesk and Gmail were tested with a real account.** The others were tested against a stand-in that answers in the shape the vendors document. GitHub cannot be connected yet: the shared GitHub App of Nango has a broken key, so it needs an app of our own.
- **It is not ready for the internet.** The server answers only on this computer, and the agents of everybody use the Pi login of the owner and run Docker and training on this Mac.
- **Training on this Mac** needs an Apple chip and `uv`. It teaches Qwen3 4B from a table dataset (`server/mac.py`), and the model stays in `data/runs`. The open model lies in `data/models` (2.1 GB) and is downloaded once if it is missing.
- **Training at Fireworks, Tinker and Together was never run against a real account either.** `server/hosted.py` does it, for table datasets. The question before the start names the most it can cost.
- **The search providers were never asked with a real key.** Only their answer to a wrong key was seen.
- **Training at Prime Intellect was never run against a real account.** It needs a key, which the page Training Providers checks and keeps in `data/provider-keys.json`, readable only by you. It covers table datasets. Harbor tasks cannot be sent there from a folder.
