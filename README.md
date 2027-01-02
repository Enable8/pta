<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.svg">
  <img src="docs/images/logo.svg" width="110" alt="PTA logo">
</picture>

# PTA: Post-Train Anything

**Say what your model should do. Get a model of your own that does it.**

You know the job. PTA brings a team of AI agents that knows how to train.<br />
Together you turn your own work into a small model, and see how it does next to the big ones.

<a href="#get-started"><img alt="Get started" src="https://img.shields.io/badge/Get%20started-f2600c?style=for-the-badge" height="40"></a> <a href="#what-will-you-train"><img alt="See examples" src="https://img.shields.io/badge/See%20examples-191919?style=for-the-badge" height="40"></a> <a href="docs/guide.md"><img alt="Read the guide" src="https://img.shields.io/badge/Read%20the%20guide-2f5577?style=for-the-badge" height="40"></a>

<br />

<img src="docs/images/lift-off.webp" alt="The PTA front page. Under the line A model that writes like you is a box that asks: What should yours do? Below it a robot flies a rocket, misses the ring twice, trains again, and gets through on run 17." width="928" />

<sub>Collect examples. Train. Test. Train again, until it gets through the ring.</sub>

</div>

## What PTA does

Big AI models are built to do everything. Most jobs need one thing, done well, thousands of times.

PTA helps you train a small model for that one thing. You describe the job in a chat, in your own words. The agents find the examples, build the test, train the model and show you the results.

You don't need to know machine learning. You need to know what a good answer looks like.

**What we aim for:** faster than a big model, cheaper to run, and just as good or better at your job.

### What is post-training?

A model first learns language from a huge amount of text. Post-training comes after that: it teaches the model one job, with examples of that job done right. Think of a smart new colleague in the first weeks at your company.

## What will you train?

Every project starts with one sentence.

### A model that writes like you

<img src="docs/images/writes-like-you.png" alt="A small rocket flies out of a coffee mug and around a desk lamp at night." width="800" />

> Write emails the way I write them

It learns from emails you already sent: your tone, your length, the way you say no.

### A model that checks invoices

<img src="docs/images/checks-invoices.png" alt="A small orange train passes the stations Examples, Tests and Your model. A long grey train marked Big model moves on the line below." width="800" />

> Check every invoice against its order

It learns from invoices and orders your team already checked, and which ones were sent back.

### A model that answers customers

<img src="docs/images/answers-customers.png" alt="The robot in orange crosses the finish line ahead of the other runners." width="800" />

> Answer customers the way our team does

It learns from tickets your best people solved, in the words they used.

### A model that spots bad code

<img src="docs/images/spots-bad-code.png" alt="The robot's rocket leaves Earth for the moon." width="800" />

> Tell whether a code change is malicious

It learns from code changes with a known answer, the harmless ones and the harmful ones.

Something else in mind? If you can show what a good answer looks like, you can try to train it.

## How PTA works

You talk with one agent, the lead. It takes you through five steps.

| Step | What happens | What you do |
| --- | --- | --- |
| **1. Goal** | The lead turns your sentence into a clear job, and picks the kind of model it needs | Say what a good answer looks like |
| **2. Benchmark** | The agents build a test from real cases and run today's models on it | See quality, price and speed side by side |
| **3. Dataset** | They collect the examples your model learns from, and check them | Go through them and mark what is not right |
| **4. Training** | Your model trains, on your Mac or at a training provider | Approve the plan and the price |
| **5. Try it** | You see answers from before and after training | Ask it anything, then keep it or train again |

The test and the examples stay apart, so a good score means the model learned the job and did not just remember the answers.

## Meet the team

<img src="docs/images/agents.png" alt="The Agents page with six agents: lead, dataset builder, environment builder, researcher, reviewer and trainer." width="928" />

- **Lead** talks with you, plans the work and hands it out.
- **Scout** finds out how others trained a model for a job like yours, before anything is built.
- **Planner** checks the data, decides what goes into a dataset, and sends out builders, each with a mission of its own.
- **Researcher** looks through your systems and finds the records that fit.
- **Dataset builder** turns those records into examples.
- **Environment builder** makes practice tasks, for jobs a model learns by doing.
- **Reviewer** looks for wrong answers, copies and personal data.
- **Trainer** picks the base model and the settings.

They work at the same time, and you can open each one and watch. Every agent is a plain text file, so you can change how it works or add your own.

## Your data does the teaching

<img src="docs/images/connectors.png" alt="The Connectors page: Gmail, Outlook, Slack, Salesforce, Zendesk, SAP, Workday, GitHub, Confluence, Notion, Linear and ServiceNow." width="928" />

The best examples are in the tools you already use. Connect them, and the agents look for what your model needs. They only read. For anything missing, they can search the web and public datasets.

- **Every example names its source**, so you can see where it came from.
- **Every change is saved as a version**, so you can go back.
- **You decide what costs money.** Nothing paid starts without your yes.

## Train where you want

| Where | Models to start from |
| --- | --- |
| **Your Mac** | 6 small models of Qwen, Gemma, Ministral and Granite, free, on a Mac with an Apple chip |
| **[Prime Intellect](https://www.primeintellect.ai)** | Any supported Hugging Face model |
| **[Together AI](https://www.together.ai)** | 40 models |
| **[Fireworks](https://fireworks.ai)** | 36 models |
| **[Tinker](https://thinkingmachines.ai/tinker)** | 21 models |

Connect a provider with its key on the Training Providers page. The agents know what each one can train and what it charges.

## Get started

You need [Node.js](https://nodejs.org) 25.1 or newer, and a login in the [Pi](https://pi.dev) coding agent, which runs the agents.

```bash
npm install
npm start
```

Open [http://127.0.0.1:4320](http://127.0.0.1:4320), write one sentence about the job, and press Start.

Prefer a window of its own? Run `npm run app` for the desktop app.

**To train:** install [uv](https://docs.astral.sh/uv). **For practice tasks:** install [Docker](https://www.docker.com) and [Harbor](https://www.harborframework.com).

## Where we are going

Today, training a model is a job for a few experts. We think it should belong to the people who know the work: the support lead, the accountant, the nurse, the teacher.

We dream of a world where every team has models of its own, trained on what it knows best, and where making one starts with a sentence.

**Dream it. Train it. Post-train anything.**

## Documentation

- [The guide](docs/guide.md): the desktop app, signing in, connectors, agents, tools, and how the code is put together.
- [Agents](agents) and [skills](skills): what the team knows, in plain text. A good place to start reading.

## Contributing

Ideas, bugs and pull requests are welcome. Run `npm run check` before you send a change: it checks the style, the types and the tests.

Trained something you like? Open an issue and tell us what it does.
