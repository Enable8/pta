<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
    <img src="docs/images/logo.svg" width="72" alt="">
  </picture>
</p>
<h1 align="center">PTA</h1>
<p align="center">Say what your model should do. A team of agents helps you train it.</p>

<p align="center"><img src="docs/images/lift-off.webp" alt="The new front page: the line A model that writes like you, a box to describe the job, and a robot whose rocket misses a ring twice and clears it on run 17."></p>
<p align="center"><sub>The new front page. A design for now, not in the app yet.</sub></p>

## How it works

1. **Goal.** Say what the model does, in a chat.
2. **Benchmark.** Cases with a right answer. See what today's models reach on them, and what they cost.
3. **Dataset.** Examples from your own systems and the web. None of them is also in the benchmark.
4. **Training.** Here on a Mac, or at a training provider.
5. **Try it.**

The aim is a small model that does one job faster and cheaper than a big one, and as well or better. The benchmark shows whether yours does.

Nothing that costs money starts without your yes.

## The team

You talk to the lead. The lead hands the work to the others, and you can watch each of them.

<img src="docs/images/agents.png" alt="The Agents page: lead, dataset builder, environment builder, researcher, reviewer and trainer.">

Every agent is a markdown file. Change one, or add your own.

## Your data

Connect the systems where the work already happens. Agents only read from them.

<img src="docs/images/connectors.png" alt="The Connectors page: Gmail, Outlook, Slack, Salesforce, Zendesk, SAP, Workday, GitHub, Confluence, Notion, Linear and ServiceNow.">

## Start

You need Node 25.1 or newer and a login in the [Pi](https://pi.dev) coding agent.

```
npm install
npm start        # http://127.0.0.1:4320
```

| Command | What it does |
| --- | --- |
| `npm run app` | Opens it as a desktop app |
| `npm run check` | Lint, types and tests. Runs before every commit |

Training needs `uv`. Tasks for reinforcement learning need Docker and `harbor`.

Signing in, connectors, agents and how it is all put together: [the guide](docs/guide.md).

## What is not real yet

- **The new front page is a design.** The app still opens on the old one, and still says Groundwork.
- **Of the connectors, only Gmail and Zendesk were read with a real account since they moved to MCP**, with logins that were at Nango already. The others, and signing in, were tested against stand-in servers.
- **It is not ready for the internet.** The server answers only on this computer, and the agents of everybody use the Pi login of the owner and run Docker and training on that computer.
- **Training on a Mac** needs an Apple chip and `uv`. It teaches Qwen3 4B from a table dataset (`server/mac.py`), and the model stays in `data/runs` until it is deleted on the page Models. The open model lies in `data/models` (2.1 GB) and is downloaded once if it is missing.
- **Training at Fireworks, Tinker and Together was never run against a real account either.** `server/hosted.py` does it, for table datasets. The question before the start names the most it can cost.
- **The search providers were never asked with a real key.** Only their answer to a wrong key was seen.
- **Training at Prime Intellect was never run against a real account.** It needs a key, which the page Training Providers checks and keeps in `data/provider-keys.json`, readable only by you. It covers table datasets. Harbor tasks cannot be sent there from a folder.
