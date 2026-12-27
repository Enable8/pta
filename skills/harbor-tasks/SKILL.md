---
name: Harbor tasks
description: How to write an RL task in the Harbor format that is solvable, not free, and graded by a hidden test
---
One task is one folder. An agent reads `instruction.md` and works in a container. Then a test it never sees gives a reward between 0 and 1.

## Files

| File | For | Holds |
| --- | --- | --- |
| `README.md` | people | A title as `# ...`, then what the task is, which records it rests on, what ability it trains, how it is graded |
| `instruction.md` | the agent | The task: the files it gets, the exact form of the answer. No hint about the test |
| `task.toml` | Harbor | Settings, below |
| `environment/Dockerfile` | Harbor | The container, with the data copied in |
| `environment/data/...` | the agent | Facts copied from the records |
| `solution/solve.sh` | the check | A reference solution that earns reward 1 |
| `tests/Dockerfile`, `tests/test.sh`, `tests/grade.py` | the check | The grader and the expected answer |

## task.toml

```toml
schema_version = "1.4"
artifacts = ["/app/answer.json"]

[task]
name = "groundwork/<task-name>"
version = "1.0.0"
description = "One sentence."
authors = []
keywords = []

[metadata]
category = "<field>"
difficulty = "easy"

[verifier]
timeout_sec = 60.0
environment_mode = "separate"

[agent]
timeout_sec = 300.0
user = "agent"

[environment]
network_mode = "no-network"
build_timeout_sec = 300.0
os = "linux"
cpus = 1
memory_mb = 512
workdir = "/app"
```

`artifacts` lists what the agent leaves behind for the test. With `separate`, the test runs in its own container and sees only those files.

## environment/Dockerfile

```dockerfile
FROM python:3.12-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14
RUN useradd --create-home --uid 1000 agent
WORKDIR /app
COPY data/ /app/data/
RUN chown -R agent:agent /app
```

## tests/Dockerfile

```dockerfile
FROM python:3.12-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14
WORKDIR /app
COPY . /tests/
```

## tests/test.sh

```bash
#!/bin/bash
python3 /tests/grade.py
```

`grade.py` reads `/app/answer.json`, compares it with `/tests/expected.json` and writes `/logs/verifier/reward.json`, for example `{"reward": 1.0}`. A missing or broken answer has to give 0, not a crash. Create the folder first.

## solution/solve.sh

Starts with `#!/bin/bash` and `set -euo pipefail`. It works the answer out from the data. It must not just print the expected answer, or the check proves nothing.

## What makes a good task

- One clear question with an answer that code can check. If only a person could judge it, choose another question.
- It needs several steps: find, compare, combine. A task one search answers teaches little.
- Every fact comes from records. Put in some records that do not matter, so that finding the right ones is part of the work.
- Say in the instruction how to round, sort and write dates. An unclear rule punishes good answers.
- Give part of the reward only for parts that are useful on their own.
- Do not name the test, the expected answer or their folder in the instruction, the data or the container.
- For creative work, check what can be checked: allergens, stock, cost, the number of steps.
