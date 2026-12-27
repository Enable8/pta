# Training providers and dataset formats: technical reference

Last updated: 2026-12-23. Provider APIs change often. Check versions and model lists again before building on them.

How to read the status marks:

- **run**: executed on this machine, output seen.
- **source**: read in the installed package or in the project's repository.
- **documented, not run**: taken from the vendor's docs. No provider keys exist here, so every provider call has this status.

## 1. Harbor RL environments (`harbor` 0.27.0)

`$H` below means `~/.local/share/uv/tools/harbor/lib/python3.12/site-packages/harbor`.

### 1.1 What our validator needs to know

**The exit code of `harbor run` does not tell you whether a task is good.** It was 0 in every one of these cases (run):

| Case | `harbor run` exit | Where the truth is |
| --- | --- | --- |
| Oracle, full reward | 0 | `verifier_result.rewards.reward` is `1.0` |
| Do-nothing agent, no reward | 0 | `verifier_result.rewards.reward` is `0.0` |
| Broken verifier that writes no reward | 0 | `verifier_result` is `null`, `exception_info.exception_type` is `RewardFileNotFoundError`, `reward_valid` is `false` |
| Reference solution that exits 3 | 0 | `exception_info.exception_type` is `NonZeroAgentExitCodeError`, reward is `0.0`, and `reward_valid` is still `true` |

`exception_info` has the keys `exception_type`, `exception_message`, `exception_traceback`, `occurred_at` and `policy`. Because `reward_valid` stayed true when the solution crashed, always check `exception_info` as well.

`harbor lint` also passed the broken verifier with exit 0, so lint alone cannot accept a task.

Accept a task only when all of these hold:

1. `harbor lint <task>` exits 0. Findings give exit 1. An operational error gives exit 2 (source: `$H/cli/lint.py`).
2. In the oracle trial's `result.json`: `exception_info` is null, `reward_valid` is true, `verifier_result.rewards.reward` is `1.0`.
3. In the no-op trial's `result.json`: `exception_info` is null, `reward_valid` is true, `verifier_result.rewards.reward` is below full reward. Check `exception_info` here too. A crashed no-op run also earns nothing, and it proves nothing.

Run the two agents as two commands. `-a oracle -a nop` in one command ran only `nop`, the last one given (run).

Files to read, relative to `<jobs-dir>/<job-name>/`:

| File | Fields |
| --- | --- |
| `result.json` | `stats.n_completed_trials`, `stats.n_errored_trials`, `stats.evals["<agent>__<source>"].{n_trials,n_errors,metrics,reward_stats,exception_stats}` |
| `<task>__<id>/result.json` | `task_name`, `task_checksum`, `verifier_result.rewards`, `exception_info`, `reward_valid`, `verifier_environment_mode`, phase timings |
| `<task>__<id>/verifier/test-stdout.txt` | What the test script printed |
| `<task>__<id>/verifier/reward.json` or `reward.txt` | The raw reward |
| `<task>__<id>/artifacts/manifest.json` | What was copied out of the agent container |
| `<task>__<id>/agent/oracle.txt` | Output of the reference solution |

`n_completed_trials` includes errored trials: the broken run reported 1 completed and 1 errored. In the same run the eval entry had `n_trials: 0`, `n_errors: 1` and `metrics: []`.

### 1.2 Task layout

Source: `$H/models/task/paths.py`, and the scaffold from `harbor init <org>/<name> --task` (run).

```
<task>/
  task.toml              configuration
  instruction.md         what the agent is asked to do; must not be empty
  trajectory.json        optional prior context in ATIF format
  README.md, .gitignore  optional
  environment/           Dockerfile (or docker-compose.yaml) plus files the agent may see
  solution/solve.sh      reference solution; only the oracle agent gets it, at /solution
  tests/test.sh          grader; lands at /tests
  tests/Dockerfile       image for a separate verifier; must COPY the tests to /tests/ itself
  steps/<name>/...       multi-step tasks: each step has its own instruction.md, tests/, solution/, workdir/
```

Windows tasks use `solve.bat` and `test.bat`. Setting `environment.docker_image` makes `environment/` optional.

### 1.3 `task.toml` (schema version 1.4)

Source: `$H/models/task/config.py`. `harbor task schema` prints the full JSON Schema.

| Section | Fields | Notes |
| --- | --- | --- |
| root | `schema_version`, `artifacts`, `source`, `steps`, `multi_step_reward_strategy` | `artifacts` lists container paths to copy to the verifier. Strategy is `mean` (default) or `final` |
| `[task]` | `name`, `version`, `description`, `authors`, `keywords` | `name` must be `org/name` |
| `[metadata]` | free-form | A place for our own ids and provenance links. Lint settings go under `[metadata.harbor.lint]` |
| `[agent]` | `timeout_sec`, `user`, `network_mode`, `allowed_hosts` | No `user` means the image default, usually root |
| `[verifier]` | `timeout_sec` (600), `environment_mode`, `env`, `user`, `environment`, `collect`, `network_mode`, `allowed_hosts` | See 1.4 |
| `[environment]` | `network_mode`, `allowed_hosts`, `docker_image`, `build_timeout_sec` (600), `os`, `cpus`, `memory_mb`, `storage_mb`, `gpus`, `gpu_types`, `tpu`, `workdir`, `env`, `mcp_servers`, `skills_dir`, `healthcheck` | `memory`, `storage` and `allow_internet` are deprecated |
| `[solution]` | `env` | |
| `[[steps]]` | `name`, `agent`, `verifier`, `min_reward`, `healthcheck`, `artifacts` | |

`network_mode` is `public` (default), `no-network` or `allowlist`. `allowed_hosts` is valid only with `allowlist`.

### 1.4 Verifier and rewards

Source: `$H/verifier/verifier.py`, `$H/models/task/verifier_mode.py`.

- `environment_mode = "separate"` grades in a second container that receives only the declared `artifacts` and `/logs/artifacts`. `harbor init` writes this value. If the field is left out and there is no `[verifier.environment]`, the mode is `shared`, and default lint rejects it. Always write it.
- The test script writes `/logs/verifier/reward.json` (an object of numbers) or `/logs/verifier/reward.txt` (one number). If both exist, the JSON file is used.
- Values must be finite numbers. Text, NaN and Infinity raise `VerifierOutputParseError`. An empty file raises `RewardFileEmptyError`. No file raises `RewardFileNotFoundError`.
- The exit code of `test.sh` is ignored. Only the reward file counts.
- Harbor deletes old reward files before grading, so the agent cannot plant one.
- With several keys, metrics are computed per key and the summary table shows one row per key. Always include a key named `reward`: `min_reward` on steps uses that name.

### 1.5 Dataset manifest

Source: `$H/models/dataset/manifest.py`. Created with `harbor init <org>/<name> --dataset`, which found the task folder and added it (run). `harbor sync .` refreshes the digests and exited 0 with nothing to change (run).

```toml
[dataset]
name = "example/claims-demo"
version = "1.0.0"
description = "One-task dataset used to prove the Harbor format."
authors = []
keywords = []

[[tasks]]
name = "example/claims-approved-total"
digest = "sha256:865246478557b98cbe3ed2781cdf9676843cff3a5c41f2e482b38a74ac290fa4"
```

- Optional `[[files]]` entries (`path`, `digest`) pin dataset-level files such as `metric.py`. `--with-metric` creates one. The template accepts only single-key rewards.
- The digest covers `task.toml`, `instruction.md`, `README.md`, `trajectory.json`, `environment/`, `tests/`, `solution/` and `steps/`, minus ignored files (source: `$H/publisher/packager.py`).
- For a local folder, `harbor run -p <dataset-dir>` runs every valid task subfolder. The loader does not read `dataset.toml` (source: `$H/models/job/config.py`, `_get_local_task_configs`). A copy with an edited task and an out-of-date digest ran normally with exit 0 (run). Our own code must check digests before a local run. `harbor sync` detects the change, but it fixes it by rewriting `dataset.toml`, so do not use it as a check.
- To tie a run to a dataset version, compare `task.digest` in the trial's `lock.json` with the manifest digest. They were equal in the oracle run (run). Do not use `task_checksum` from the trial's `result.json`: it is a different hash, and the source marks it for deprecation (`$H/models/task/task.py`).

### 1.6 Lint, check and built-in agents

`harbor lint` is static and needs no model. Useful flags: `--json`, `--ignore`, `--select ALL`. It has 18 rules. Two are off by default: `root-agent` and `unpinned-image`.

`harbor check` is a different tool. It runs a model over the task with an 11-item rubric. Defaults: agent `claude-code`, model `claude-sonnet-4-6`, Docker. **Not run**, because it needs model access. Its `test_deps_in_image` guidance says to install test dependencies in `test.sh`, while the lint rule `verifier-runtime-install` says to bake them into the verifier image. Follow lint.

- `oracle` uploads `solution/` to `/solution` and runs `solve.sh`. A non-zero exit raises `NonZeroAgentExitCodeError`.
- `nop` does nothing.

### 1.7 Telemetry

Harbor sends usage events to PostHog unless `HARBOR_TELEMETRY` is `0`, `false`, `no`, `off` or `disabled` (source: `$H/telemetry.py`). Events carry command and flag names, not flag values (source: `$H/cli/main.py`). Our product should set `HARBOR_TELEMETRY=0` on every Harbor call.

### 1.8 Proof

The example is in `docs/research/harbor-example/`: `dataset.toml` and one task, `claims-approved-total`. The claims are made-up sample data. The agent must list the payable claims and total them. It runs with no network, as a non-root user, on `python:3.12-slim` pinned by digest, with a separate verifier.

Commands were run from `docs/research/harbor-example/` with `HARBOR_TELEMETRY=0`. `$S` is a scratch folder.

```
$ harbor lint claims-approved-total
exit=0
```

Lint prints nothing on success. `harbor lint --select ALL .`, run inside the task folder, also exited 0. As a check that lint can fail, an unfinished scaffold gave exit 1 with `invalid-task-files` and `shared-verifier`.

```
$ harbor run -p claims-approved-total -a oracle --job-name oracle -o $S/jobs
  1/1 Ids_Correct: 1.000 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 0:00:26 0:00:00
adhoc • oracle
┏━━━━━━━━┳━━━━━━━━━━━━┳━━━━━━━━━━━━━┳━━━━━━━━┳━━━━━━━━━━━━━━━┓
┃ Trials ┃ Exceptions ┃ Ids_Correct ┃ Reward ┃ Total_Correct ┃
┡━━━━━━━━╇━━━━━━━━━━━━╇━━━━━━━━━━━━━╇━━━━━━━━╇━━━━━━━━━━━━━━━┩
│      1 │          0 │       1.000 │  1.000 │         1.000 │
└────────┴────────────┴─────────────┴────────┴───────────────┘
verifier/reward.json: {"reward": 1.0, "ids_correct": 1.0, "total_correct": 1.0}

$ harbor run -p claims-approved-total -a nop --job-name nop -o $S/jobs
  1/1 Ids_Correct: 0.000 ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ 0:00:18 0:00:00
adhoc • nop
┏━━━━━━━━┳━━━━━━━━━━━━┳━━━━━━━━━━━━━┳━━━━━━━━┳━━━━━━━━━━━━━━━┓
┃ Trials ┃ Exceptions ┃ Ids_Correct ┃ Reward ┃ Total_Correct ┃
┡━━━━━━━━╇━━━━━━━━━━━━╇━━━━━━━━━━━━━╇━━━━━━━━╇━━━━━━━━━━━━━━━┩
│      1 │          0 │       0.000 │  0.000 │         0.000 │
└────────┴────────────┴─────────────┴────────┴───────────────┘
verifier/reward.json: {"reward": 0.0, "ids_correct": 0.0, "total_correct": 0.0}
verifier/test-stdout.txt: no usable answer: FileNotFoundError
exit=0
```

Broken verifier: a scratch copy whose `test.sh` only prints a line.

```
$ harbor lint $S/broken
lint broken exit=0
$ harbor run -p $S/broken -a oracle --job-name broken -o $S/jobs
┏━━━━━━━━┳━━━━━━━━━━━━┓
┃ Trials ┃ Exceptions ┃
┡━━━━━━━━╇━━━━━━━━━━━━┩
│      0 │          1 │
└────────┴────────────┘
┃ Exception               ┃ Count ┃
│ RewardFileNotFoundError │     1 │
exit=0
```

Dataset-level run: `harbor run -p . -a oracle -a nop --job-name dataset -o $S/jobs` exited 0 and produced results for `nop` only, reward 0.0. Run again with `-a oracle` alone, as `--job-name dataset-oracle`, it exited 0 with reward 1.0.

Cleanup: Harbor removed its own containers, networks and task images. With `no-network` it also left two helper images behind, `alpine:3.23.4` (by digest) and `harbor-prebuilt:harbor-docker-egress-control-sidecar--...` (75 MB). Both were removed, and the image list then matched the one taken before the proof. Small build cache layers from these builds remain, because pruning the cache would also touch other projects.

## 2. Training providers

No provider was called. There are no keys here.

| | Tinker | Prime Intellect | Fireworks | Applied Compute |
| --- | --- | --- | --- | --- |
| Public API | Yes | Yes, training is in beta | Yes, but only the Training API | Yes, access by contact |
| Env var | `TINKER_API_KEY` | `PRIME_API_KEY` | `FIREWORKS_API_KEY` | `AC2_API_KEY` |
| Who runs the loop | **Our process** | Provider | **Our process** | Provider |
| Dataset upload | None | Volume or Hugging Face Hub | None. Dataset creation is retired | `datasets.add_tasks` |
| Job object to poll | None | Run ID | None. Local log files | Train ID |
| Training type | LoRA | Full-parameter | LoRA, or full on dedicated GPUs | Full by default, [LoRA optional](https://docs.appliedcompute.com/platform/training/configuration.md) |
| SFT key | `messages` | `messages` | `messages` | `input` |
| Preference pairs | Yes | Not found | Yes | Not found |
| RL input | Dataset and environment classes | Taskset package | Rollout function | Tasks plus harness |
| Local Harbor folder | Yes | No. Needs a Harbor registry and prebuilt images | Yes, example code pinned to Harbor 0.21.0 | No |
| Weights out | Yes, LoRA adapter | Yes, raw shards that need conversion | Yes, `firectl model download` | Yes, Hugging Face folder |
| Price | Per token | Per GPU-hour, rate only in the CLI | Per token, or from $8.00 per GPU-hour | Not public |

**Design consequence.** A single "upload, create job, poll" interface fits only Prime and Applied Compute. For Tinker and Fireworks, our server must start and supervise a long-lived Python worker, save checkpoints, and report status itself.

### 2.1 Thinking Machines Tinker

Tinker is a training API, not a file-based job service. **There is no dataset upload and no job object.** Our process reads the file, turns rows into tokens, and calls `forward_backward` and `optim_step` in a loop. Our process must stay alive for the whole run. All calls are **documented, not run**.

| Topic | Facts | Source |
| --- | --- | --- |
| Auth | `TINKER_API_KEY`, or `tinker auth login` | [quickstart](https://tinker-docs.thinkingmachines.ai/tinker/quickstart/index.md) |
| Base URL | The SDK picks it. Override with `TINKER_BASE_URL`. Serving: `https://serving.thinkingmachines.dev/prod/oai/api/v1` (OpenAI style) and `https://serving.thinkingmachines.dev/prod/anthropic/api` | [ServiceClient](https://tinker-docs.thinkingmachines.ai/tinker/api-reference/serviceclient/index.md), [serving](https://tinker-docs.thinkingmachines.ai/tinker/serving/quickstart/index.md) |
| Packages | `tinker` 0.43.0 (2026-12-09), `tinker-cookbook` 0.8.5 (2026-12-22), Python | PyPI |
| Models | 36 listed. Small ones: `Qwen/Qwen3.5-4B`, `Qwen/Qwen3.5-9B`, `thinkingmachines/Inkling-2-Mini`. LoRA training | [models.json](https://tinker-docs.thinkingmachines.ai/tinker/models.json) |
| Price per million tokens | Read `models.json`, which the vendor calls the stable interface. `Qwen/Qwen3.5-4B`: train $0.737, prefill $0.10, sample $0.50. `Inkling-2-Mini:peft:65536:free`: $0, rate limited, 64K context | [pricing](https://tinker-docs.thinkingmachines.ai/tinker/models/models_and_pricing/index.md) |
| Storage price | Free to 100 GB or 100 checkpoints, whichever comes first. The paid plan is $0.10 per GB per month for everything stored | [storage](https://tinker-docs.thinkingmachines.ai/administration/checkpoint-storage-pricing/index.md) |
| Status and metrics | Each call returns a future with its loss outputs. The cookbook writes `metrics.jsonl` in `log_path`. Session throughput is in the console | cookbook source, [session metrics](https://tinker-docs.thinkingmachines.ai/tinker/session-metrics/index.md) |
| Weights | `save_weights_external`, then `tinker checkpoint download <path>`. The cookbook can merge into a Hugging Face model or build a PEFT adapter | [checkpoints](https://tinker-docs.thinkingmachines.ai/tinker/howto/checkpoints/index.md) |
| Endpoint | Tinker Serving (beta), 8 models. `Qwen3.5-4B` and `Qwen3.5-9B` are not among them. The session must be finished first, and an addendum must be accepted in the console | [eligibility](https://tinker-docs.thinkingmachines.ai/tinker/serving/core-concepts/checkpoint-eligibility/index.md) |
| Harbor tasks | **Yes, through the cookbook recipe `harbor_rl`.** See below | [Harbor RL](https://tinker-docs.thinkingmachines.ai/cookbook/recipes/harbor-rl/index.md) |

Models retire often: six were removed on 2026-12-14. Read the model list at run time and never hard-code it.

**SFT rows.** `FromConversationFileBuilder` reads JSONL with a `messages` key and trains on all assistant messages by default.

```json
{"messages": [{"role": "user", "content": "Is claim C-101 payable?"}, {"role": "assistant", "content": "Yes. It is approved and within its limit."}]}
```

The loader passes on only `messages`, so a top-level `tools` key is silently ignored (source: `tinker_cookbook/supervised/data.py`, commit `24711a0`). Tool-call data needs our own dataset builder.

**Preference rows** are read by `ComparisonBuilderFromJsonl`. The label is `A`, `B` or `Tie` (source: `tinker_cookbook/preference/preference_datasets.py`, `types.py`).

```json
{"comparison": {"prompt_conversation": [{"role": "user", "content": "Is C-101 payable?"}], "completion_A": [{"role": "assistant", "content": "Yes, it is approved."}], "completion_B": [{"role": "assistant", "content": "Probably."}]}, "label": "A"}
```

**From file to training** (documented, not run):

```python
import asyncio
from tinker_cookbook.supervised import train
from tinker_cookbook.supervised.data import FromConversationFileBuilder
from tinker_cookbook.supervised.types import ChatDatasetBuilderCommonConfig

config = train.Config(
    log_path="./runs/claims-sft",
    model_name="Qwen/Qwen3.5-4B",
    dataset_builder=FromConversationFileBuilder(
        file_path="train.jsonl",
        test_size=50,
        common_config=ChatDatasetBuilderCommonConfig(
            model_name_for_tokenizer="Qwen/Qwen3.5-4B",
            renderer_name="qwen3_5",
            max_length=4096,
            batch_size=8,
        ),
    ),
    learning_rate=1e-4,
    lora_rank=32,
    num_epochs=1,
)
asyncio.run(train.main(config))
```

**Harbor RL.** `dataset` can be a local folder with one subfolder per task. Three ways to run it:

| Mode | Where sandboxes run | Fit for us |
| --- | --- | --- |
| `harbor_hub=true` | Harbor Hub | Tasks must be published there. Not suitable for private customer data without a decision by the customer |
| `harbor_server_url=...` | Our own `harbor serve`, Modal by default | Keeps Harbor's own grading. Needs a public relay URL such as ngrok |
| Neither | Modal, created by the training loop | Local folder works, but grading is simplified |

In the third mode the recipe does not use Harbor's verifier (source: `tinker_cookbook/recipes/harbor_rl/harbor_tools.py`):

- It runs `test.sh` inside the agent's sandbox. `tests/Dockerfile` is not built, so test dependencies must also be in the agent image.
- It reads `reward.txt` first, then `reward.json`. Harbor does the opposite. Write only one of them.
- It reads only the `reward` key, and any grading failure counts as reward 0.
- It reads test files as text, so binary test files fail.

```bash
python -m tinker_cookbook.recipes.harbor_rl.train dataset=./our-dataset \
  model_name=Qwen/Qwen3.5-4B groups_per_batch=8 group_size=4 num_eval_tasks=10
```

### 2.2 Prime Intellect

Four parts that fit together: **Hosted Training** (runs jobs on GPUs), **prime-rl** (the open trainer whose config file you submit), **verifiers** (the library that defines environments) and the **Environments Hub** (where environments are published). All calls are **documented, not run**.

| Topic | Facts | Source |
| --- | --- | --- |
| Auth | `PRIME_API_KEY`, or `prime login`. Scope for training is `rft`. One key reaches every team the user belongs to, so pass the team explicitly | [API keys](https://docs.primeintellect.ai/api-reference/api-keys.md), [prime CLI source](https://github.com/PrimeIntellect-ai/prime) |
| Base URL | `https://api.primeintellect.ai/api/v1`, header `Authorization: Bearer`. Inference: `https://api.pinference.ai/api/v1` | [OpenAPI](https://api.primeintellect.ai/openapi.json) |
| Packages | `prime` 0.36.1 (2026-12-18), `verifiers` 0.5.2 (2026-12-21). `prime-rl` is not on PyPI | PyPI |
| Models | Any Hugging Face model that prime-rl supports, or weights we put on a volume. There is no fixed list | [models](https://docs.primeintellect.ai/hosted-training/models.md) |
| Training type | Full-parameter on whole GPUs. The shared LoRA service that charged per token is **retired** | [notice](https://docs.primeintellect.ai/hosted-training/shared-lora-retired.md) |
| Access | Hosted RL and SFT are both beta. SFT needs enablement by Prime. On-demand needs a funded wallet | [Hosted SFT](https://docs.primeintellect.ai/hosted-training/hosted-sft.md), [billing](https://docs.primeintellect.ai/hosted-training/billing.md) |
| Price | Per GPU-hour, billed per second once pods are ready, rate fixed at dispatch. The docs give no rate: read it with `prime train gpus --output json`. Volumes cost $0.09 per GiB per month | [billing](https://docs.primeintellect.ai/hosted-training/billing.md), [volumes](https://docs.primeintellect.ai/hosted-training/volumes.md) |
| Limits | 64 GPUs per run, 10 queued runs per user | [billing](https://docs.primeintellect.ai/hosted-training/billing.md) |
| Status | `prime train get <id>`. `QUEUED`, `PENDING`, `CREATING`, `PULLING_IMAGE`, `RUNNING`, then `COMPLETED`, `FAILED` or `STOPPED` | [end-to-end run](https://docs.primeintellect.ai/hosted-training/end-to-end-run.md) |
| Metrics and logs | `prime train metrics <id>`, `prime train logs <id>`. Pod logs disappear when the run ends, metrics stay | same |
| Weights | `prime train checkpoints download <id> --step N`. Files are raw PyTorch DCP shards, **not Hugging Face safetensors**. Conversion needs a GPU and a resolved config that hosted runs do not save, so it must be requested from support | [export](https://docs.primeintellect.ai/hosted-training/end-to-end-run.md#export-to-hf-format) |
| Endpoint | `prime train deploy <id> --step N --wait` (team accounts). Use `servedModelAlias` as the model and `endpointUrl` as an OpenAI-style base URL | [checkpoint deployments](https://docs.primeintellect.ai/inference/checkpoint-deployments.md) |
| Harbor tasks | **Yes, single-step tasks with prebuilt images.** See below | [verifiers Harbor](https://docs.primeintellect.ai/verifiers/harbor.md) |

**SFT rows.** The trainer reads a Hugging Face dataset, from the Hub or from a folder on a volume ([Dataset Format](https://docs.primeintellect.ai/prime-rl/training.md)).

```json
{"messages": [{"role": "user", "content": "Is claim C-101 payable?"}, {"role": "assistant", "content": "Yes."}], "tools": [], "message_loss_mask": [0, 1]}
```

- Use `messages`, or `prompt` plus `completion`. If both exist, `messages` wins.
- With `messages`, loss covers every assistant turn. `message_loss_mask` is optional: one 0 or 1 per message.
- `tools` is optional, in OpenAI function format, as a list or as a JSON string.
- `reasoning_effort` is optional per row. Other column names can be mapped under `[data.columns]`.

**From file to running SFT job** (documented, not run). `my-data` is a dataset folder.

```bash
uv tool install -U prime
export PRIME_API_KEY=...
prime volumes create research --size 100Gi
prime volumes put research ./my-data datasets/
prime train validate sft.toml
prime train sft.toml --volume research      # prints the run ID
prime train get <runId>
```

```toml
mode = "sft"
max_steps = 10
[ckpt]                 # off unless this table is present
interval = 10
keep_last = 1
[model]
name = "<hugging face id or /volume/... path>"
[data]
seq_len = 2048
batch_size = 8
[[data.source]]
name = "claims"
dataset = "datasets/my-data"
[optim]
lr = 2e-5
[deployment]
type = "single_node"
num_train_gpus = 1
gpus_per_node = 1
[renderer]
name = "<renderer for the model family>"
```

Without `--volume`, `dataset` must be a Hugging Face Hub ID.

**Same thing over REST** ([create run](https://docs.primeintellect.ai/api-reference/training/create-dedicated-run.md)). The body carries the TOML as a JSON object:

```text
POST /api/v1/training/runs/validate   {"mode": "sft", "config": {...}, "volume": "research"}
POST /api/v1/training/runs            same body, returns runId and jobId
```

Optional fields: `name`, `teamId`, `gpuType`, `placement`, `hfToken`, `wandbApiKey`, `secrets`, `initFrom`, `resumeFrom`. The published OpenAPI has no endpoint to **read** a run. The CLI reads `/api/v1/rft/runs/{id}`, plus `/metrics`, `/logs` and `/checkpoints` (source: `prime_cli/api/rl.py`). Those paths are not in the public reference, so prefer calling the CLI for status.

**RL data is code, not a file.** Hosted RL takes a *taskset*: a Python package with a `Taskset.load()` method and `@vf.reward` functions ([tasksets](https://docs.primeintellect.ai/verifiers/tasksets.md)). Publish it with `prime env push` ([create](https://docs.primeintellect.ai/tutorials-environments/create.md)). Pass `--visibility=PRIVATE` for customer data. The config then names it:

```toml
mode = "rl"
max_steps = 100
seq_len = 2048
[model]
name = "<hugging face id>"
[deployment]
num_train_gpus = 1
num_infer_gpus = 1
[trainer.optim]
lr = 3e-6
[orchestrator]
batch_size = 64
[orchestrator.train]
group_size = 8
[[orchestrator.train.source]]
name = "claims"
[orchestrator.train.source.env.taskset]
id = "owner/claims-env@0.1.0"
[orchestrator.train.source.env.agent.harness]
id = "null"
[orchestrator.train.source.env.agent.runtime]
type = "subprocess"
[inference]
```

The reward used for training is the **sum** of each reward times its weight.

**Harbor through verifiers** (source: [`verifiers/v1/tasksets/harbor/taskset.py`](https://github.com/PrimeIntellect-ai/verifiers/tree/main/verifiers/v1/tasksets/harbor), commit `1a23ea7`):

- The docs say it supports single-step Harbor 0.24.0 tasks. We have 0.27.0, so test before relying on it. Multi-step tasks are not supported.
- A Dockerfile-only task is rejected. Build and push the images, then set `docker_image` in `task.toml`. A separate verifier needs its own image with `/tests` inside.
- `prime images push-bulk --harbor ./tasks --tag v1` builds every task's `environment/Dockerfile` and pushes it (source: `prime_cli/commands/images_bulk.py`). Add `--dry-run` to see the plan.
- The dataset is a Harbor Hub ID or a registry selected by `repo`, `registry_path` or `registry_url`. There is **no option for a plain task folder**: `load()` always runs `harbor download` first.
- `reward.json` is read first, then `reward.txt`. One key is the training reward: `task.reward_key`, default `reward`. All other keys become metrics. A missing key or file raises `TaskError`, not a reward of 0.
- Agent timeouts are ignored by default. Verifier timeouts are kept.

The Hub also has a REST store for Harbor tasks: `POST /api/v1/hub/tasksets` with `task_type: "harbor"`, and `POST /api/v1/hub/tasks/{owner}` for up to 16 task archives per request ([taskset](https://docs.primeintellect.ai/api-reference/hub/create-a-stored-taskset.md)). We found no page that says how a training run reads a stored taskset.

### 2.3 Fireworks

**The upload-a-file-and-start-a-job API is closed.** New datasets, managed SFT, managed DPO and managed reinforcement fine-tuning (RFT) are all switched off. The REST pages for them still exist, so old examples look valid but will not work.

| Retired | Evidence |
| --- | --- |
| Dataset creation, upload and download | [BYOB page](https://docs.fireworks.ai/guides/security_compliance/secure_training/byob.md): "Dataset creation and Managed Training are retired" |
| Managed SFT and DPO, including `POST /v1/accounts/{account_id}/supervisedFineTuningJobs` | [API page](https://docs.fireworks.ai/api-reference/create-supervised-fine-tuning-job.md): "no longer accept new jobs". Jobs created before 2026-11-09 can still be read ([migration](https://docs.fireworks.ai/fine-tuning/migrate-from-managed-training.md)) |
| Managed RFT and its evaluators | [RFT page](https://docs.fireworks.ai/fine-tuning/reinforcement-fine-tuning-models.md): "removed". The old evaluators URL lands on the same page |
| `eval-protocol` (evaluator SDK) | 0.3.33 is still on PyPI, but its GitHub repository returned 404 on 2026-12-23. Do not build on it |

The replacement is the **Training API**, which works like Tinker: our Python process reads the file, builds token batches and drives the loop on remote GPUs. Our process must stay alive. All calls are **documented, not run**.

| Topic | Facts | Source |
| --- | --- | --- |
| Auth | `FIREWORKS_API_KEY`. The key must reach only one account | [migration](https://docs.fireworks.ai/fine-tuning/migrate-from-managed-training.md) |
| Base URL | REST `https://api.fireworks.ai/v1`. Serverless training `https://api.fireworks.ai/training/v1/serverless`. Inference `https://api.fireworks.ai/inference/v1` | [serverless](https://docs.fireworks.ai/fine-tuning/training-api/serverless.md), [OpenAI compatibility](https://docs.fireworks.ai/tools-sdks/openai-compatibility.md) |
| Packages | `fireworks-ai[training]` 1.2.49 (2026-12-22), `fireworks-training-cookbook` 2026.12.18.1 (Python 3.11+), `firectl` for models and deployments | PyPI, [cookbook](https://docs.fireworks.ai/fine-tuning/training-api/cookbook/overview.md) |
| Serverless training | LoRA only, 12 models, billed per token. Includes `qwen3p8-27b`, `qwen4-35b-a3b`, `glm-5p3-flash`, `inkling-2-small` | [serverless](https://docs.fireworks.ai/fine-tuning/training-api/serverless.md) |
| Dedicated training | LoRA or full-parameter on reserved GPUs, wider list. Small ones: `qwen3-0p6b`, `qwen3-4b`, `qwen3-8b`, `qwen3p5-9b` | [models](https://docs.fireworks.ai/fine-tuning/models.md) |
| Serverless price per million tokens | `qwen4-35b-a3b`: prefill $0.12, sample $0.96, train $0.65. `inkling-2-small`: $0.30, $1.00, $1.50. `qwen3p8-27b`: $1.86, $5.595, $4.103 | same |
| Free tier | `inkling-2-small` and `glm-5p3-flash`: training and in-run sampling cost $0, one active run per model, low priority. Needs SDK 1.2.43+ | [free training](https://docs.fireworks.ai/fine-tuning/training-api/free-training.md) |
| Dedicated price | From $8.00 per GPU-hour (H100, H200). B200 is $13.00. An idle trainer stops after 60 minutes and bills until then | [pricing](https://fireworks.ai/pricing), [migration](https://docs.fireworks.ai/fine-tuning/migrate-from-managed-training.md) |
| Status and metrics | The recipe writes `progress.jsonl` and `train.log` in `log_path`. Set `COOKBOOK_METRICS_FILE` to get a JSONL metrics file. Optional Weights & Biases. Runs also show in the web app | cookbook source, commit `31ac78c`: `utils/progress.py`, `utils/logging.py` |
| Weights | The final checkpoint is promoted to `accounts/<ACCOUNT_ID>/models/<output_model_id>`. Then `firectl model download <model> <folder>` | [command](https://docs.fireworks.ai/tools-sdks/firectl/commands/model-download.md) |
| Endpoint, per token | `firectl model load-lora <model> --serverless --wait`. Only for adapters on GLM 5.3 Flash, Kimi K3 and Muse Glimmer 30B | [SMI](https://docs.fireworks.ai/serverless/specialized-model-inference/overview.md) |
| Endpoint, per GPU | `firectl deployment create accounts/<ACCOUNT_ID>/models/<model> --deployment-shape default` | [deploying](https://docs.fireworks.ai/fine-tuning/deploying-loras.md) |
| Harbor tasks | **Yes, through the cookbook example `harbor_rl`.** See below | [agentic RL](https://docs.fireworks.ai/fine-tuning/training-api/cookbook/agentic-rl.md) |

**SFT rows** are OpenAI chat JSONL ([format](https://docs.fireworks.ai/fine-tuning/training-api/cookbook/sft.md)):

```json
{"tools": [{"type": "function", "function": {"name": "get_claim", "parameters": {"type": "object", "properties": {"id": {"type": "string"}}}}}], "messages": [{"role": "user", "content": "Is C-101 payable?"}, {"role": "assistant", "tool_calls": [{"id": "call_1", "type": "function", "function": {"name": "get_claim", "arguments": "{\"id\": \"C-101\"}"}}]}, {"role": "tool", "tool_call_id": "call_1", "content": "{\"status\": \"approved\"}"}, {"role": "assistant", "content": "Yes.", "weight": 1}]}
```

- Loss covers every assistant message. `"weight": 0` or `"trainable": false` turns one off. `trainable` wins if both are set.
- `arguments` can be a JSON string or an object.
- Reasoning goes in `reasoning_content`, `reasoning` or `thinking`.
- Rows longer than `max_seq_len` are **skipped, not truncated**. Set `render_samples_file` to see what was trained.

**Preference rows** take either form ([format](https://docs.fireworks.ai/fine-tuning/training-api/cookbook/dpo.md)). Tool definitions in `input.tools` are dropped.

```json
{"input": {"messages": [{"role": "user", "content": "Is C-101 payable?"}]}, "preferred_output": [{"role": "assistant", "content": "Yes, it is approved."}], "non_preferred_output": [{"role": "assistant", "content": "Probably."}]}
{"chosen": {"messages": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "good"}]}, "rejected": {"messages": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "bad"}]}}
```

**From file to training** (documented, not run). There is no upload step.

```bash
pip install "fireworks-ai[training]" fireworks-training-cookbook
export FIREWORKS_API_KEY=...
```

```python
import training.recipes.sft_loop as sft_loop

sft_loop.main(sft_loop.Config(
    serverless=True,
    log_path="./runs/claims-sft",
    base_model="accounts/fireworks/models/glm-5p3-flash",
    tokenizer_model="zai-org/GLM-5.3-Flash",
    renderer_name="glm53_flash",
    dataset="./train.jsonl",
    evaluation_dataset="./eval.jsonl",
    output_model_id="claims-sft",
    lora_rank=16,          # the default 0 means full-parameter and needs a dedicated trainer
    epochs=1,
    max_seq_len=4096,
))
```

`tokenizer_model` must match `base_model`. The docs warn that a mismatch corrupts training without an error.

**RL.** There is no RL file format. `async_rl_loop.main(cfg, rollout_fn_factory=..., rows=rows)` passes each row to our own async function, which returns tokens, logprobs, a loss mask and one reward ([RL recipe](https://docs.fireworks.ai/fine-tuning/training-api/cookbook/rl.md)). The vendor marks this recipe experimental and says to pin the cookbook commit.

**Harbor** (source: cookbook `training/examples/harbor_rl`, commit `31ac78c`):

```bash
python -m training.examples.harbor_rl.train_opencode \
  --base-model accounts/<account>/models/<model> \
  --tokenizer-model <tokenizer> --renderer-name <renderer> \
  --harbor-dataset ./our-dataset --prepare-harbor-tasks --run-dir ./runs/<run-id>
```

- `--harbor-dataset` accepts a local task folder, a local dataset folder or a registry name. Sandboxes run in local Docker or E2B.
- It asks for `harbor==0.21.0` and Python 3.12. We have 0.27.0, so test it in its own virtual environment.
- Preparation installs the coding agent into the task image and needs `apt-get` or `dnf`. Alpine images fail. Our example uses `python:3.12-slim`, which has `apt-get`.
- It uses Harbor's own verifier. The training reward is one key, `reward` by default. A missing reward discards the rollout. It is not counted as 0.

### 2.4 Applied Compute (AC2)

**A public, documented API exists.** It is called AC2 (Applied Compute Agent Cloud). Two limits: access to a cluster goes through a contact at the company, and the Python SDK is on a private package index. All of this is **documented, not run**.

| Topic | Facts | Source |
| --- | --- | --- |
| Access | "You need access to an AC2 cluster. Ask your Applied Compute contact for access." | [quickstart](https://docs.appliedcompute.com/quickstart.md) |
| Install | `curl -fsSL https://api.appliedcompute.com/install.sh \| sh`, then a browser login. This also sets up `uv` and SDK access. We did not run it. | quickstart |
| SDK | Python package `ac2` (`from ac2.sdk import Client`) and the `ac2` CLI. PyPI has no `applied-compute` or `appliedcompute` package. The current version is not published in the docs. The newest version they mention is 0.5.25 | [FAQ](https://docs.appliedcompute.com/platform/faq.md), [harnesses](https://docs.appliedcompute.com/platform/harnesses.md) |
| Auth | `AC2_API_KEY`, plus `AC2_ORG_ID` when a key covers several organizations. CLI login does not set `AC2_API_KEY`. Private index: `UV_INDEX_AC2_USERNAME=__token__`, `UV_INDEX_AC2_PASSWORD=<api key>` | [serving](https://docs.appliedcompute.com/platform/serving.md), FAQ |
| Base URLs | Control `https://api.appliedcompute.com/v1`, inference `https://inference.appliedcompute.com/v1`, routers `https://router.appliedcompute.com/v1` | serving, routers |
| Training over plain HTTP | Not documented. The docs cover the SDK and CLI only, so an adapter needs Python | [train](https://docs.appliedcompute.com/reference/train.md) |
| Methods | `grpo` (default), `sft`, `opsd` (on-policy self-distillation); also decision models and probes | train |
| Models | 26 slugs, from `Qwen/Qwen3-4B` and `Qwen/Qwen3.5-9B` to `moonshotai/Kimi-K3.1-Pro` | [models](https://docs.appliedcompute.com/platform/training/models.md) |
| Upload | `client.datasets.create(name)`, then `client.datasets.add_tasks(name, tasks=[...])` | [datasets](https://docs.appliedcompute.com/platform/data/datasets.md) |
| Versions | `create_version(dataset=...)` freezes a numbered snapshot, and a run can pin it | datasets |
| Status | `client.train.get(id).status`. `running` and `succeeded` appear in the docs; no full list was found | train, probes |
| Metrics | `ac2 train logs <id>`; launch with `--tensorboard`, then `client.train.fetch_tensorboard(id, dir)` | train |
| Weights | `client.checkpoints.download(checkpoint_id, dir)` gives a Hugging Face folder. Promote the checkpoint first | [checkpoints](https://docs.appliedcompute.com/reference/checkpoints.md) |
| Endpoint | `promote`, wait for `available`, then `client.inference.deploy(...)` and wait for `ready`. OpenAI-compatible, model name `<project>/<name>` | [inference](https://docs.appliedcompute.com/reference/inference.md) |
| Price | Not public. "Ask your Applied Compute contact about pricing" | FAQ |
| Harbor tasks | No. "Harbor" does not appear in the full docs text. We would write a harness that runs the Harbor task and returns its reward | `llms-full.txt`, searched |

**Row format.** One `Task` per line. This is not chat-messages JSONL: the key is `input`, and it holds typed items in the OpenAI Responses style. The same shape serves SFT and RL.

```json
{"input": [{"type": "message", "role": "user", "content": "Is claim C-101 payable?"}, {"type": "function_call", "call_id": "c1", "name": "lookup_claim", "arguments": "{\"id\": \"C-101\"}"}, {"type": "function_call_output", "call_id": "c1", "output": "{\"status\": \"approved\"}"}, {"type": "message", "role": "assistant", "content": "Yes."}], "env_params": {"tools": [{"type": "function", "name": "lookup_claim", "description": "Get a claim.", "parameters": {"type": "object", "properties": {"id": {"type": "string"}}}}]}, "tags": {"record_id": "r-1"}}
```

- SFT: `input` is the whole conversation, including the target answer. Every assistant message and function call is trained on. Tool schemas go in `env_params.tools` in the flat form, not nested under `function`. `samples_per_problem` must be 1, with exactly one training dataset. ([SFT](https://docs.appliedcompute.com/platform/training/sft.md))
- RL: `input` is the prompt only. The answer key goes in `grader_params`, for example `{"expected_answer": "506.00"}`. The harness returns a `score`. ([GRPO](https://docs.appliedcompute.com/platform/training/grpo.md))
- `tags` survive the upload, so record ids for the evidence trail can travel with each row.

**From file to running job** (documented, not run):

```python
import json
from ac2.sdk import Client, ExperimentConfig, RunConfig, Task
from ac2.sdk.run_config import SFTConfig, StepConfig, TasksConfig, TrainDatasetConfig

client = Client(project="<project>")
client.datasets.create("claims-sft", exist_ok=True)
with open("tasks.jsonl") as f:
    client.datasets.add_tasks("claims-sft", tasks=[Task.model_validate(json.loads(line)) for line in f])
version = client.datasets.create_version(dataset="claims-sft").version

run = client.train.run(RunConfig(
    model="Qwen/Qwen3-4B",
    experiment_cfg=ExperimentConfig(
        method=SFTConfig(),
        step=StepConfig(problem_batch_size=8, samples_per_problem=1),
        tasks=TasksConfig(datasets=(TrainDatasetConfig(ac2_dataset_name="claims-sft", ac2_dataset_version=version),)),
    ),
))
print(client.train.get(run.train_id).status)
```

For RL, use `RLConfig()`, set `samples_per_problem` to 2 or more, and add `harness=MyHarness()` to `TasksConfig`. A self-hosted harness is an HTTP server with six POST endpoints: `/submit`, `/get_status`, `/collect_outputs`, `/submit_grading`, `/get_grading_status`, `/collect_score`. `/stop` is optional. ([BYOH](https://docs.appliedcompute.com/platform/custom-harnesses.md))

## 3. Dataset file formats

**The main point: there is no single file that every provider accepts.** Chat-messages JSONL comes closest. Keep one internal record and write one exporter per target.

### 3.1 Chat messages (SFT)

One JSON object per line, UTF-8, no wrapping array.

```json
{"messages": [{"role": "system", "content": "You check claims."}, {"role": "user", "content": "Is claim C-101 payable?"}, {"role": "assistant", "content": "Yes. It is approved and within its limit."}]}
```

| Reader | Key | What is trained on by default | Extra keys |
| --- | --- | --- | --- |
| Fireworks cookbook | `messages` | Every assistant message | `tools`; per message `weight`, `trainable`, `reasoning_content` |
| Tinker cookbook file loader | `messages` | Every assistant message | None. `tools` is silently ignored |
| Prime (prime-rl) | `messages`, or `prompt` and `completion` | Every assistant message, or the completion | `tools`, `message_loss_mask`, `reasoning_effort` |
| Applied Compute AC2 | `input` (typed items) | Every assistant message and function call | `env_params.tools`, `tags` |
| Hugging Face TRL | `messages`, `prompt` and `completion`, or `text` | `messages`: the whole sequence unless masking is set. `prompt` and `completion`: the completion | `tools` |
| mlx-lm | `messages`, `prompt` and `completion`, or `text` | **Every token**, unless `--mask-prompt`; then only the last message | `tools` |

Sources: the provider sections above, [TRL dataset formats](https://huggingface.co/docs/trl/main/en/dataset_formats.md), [TRL SFT](https://huggingface.co/docs/trl/main/en/sft_trainer.md), [mlx-lm LORA.md](https://github.com/ml-explore/mlx-lm/blob/v0.32.2/mlx_lm/LORA.md).

The same multi-turn row therefore trains different tokens on each target. If only the final answer should be learned, say so per target: `weight: 0` on earlier assistant messages (Fireworks), `message_loss_mask` (Prime), or `--mask-prompt` (mlx-lm).

### 3.2 Tool-call traces

```json
{"messages": [{"role": "user", "content": "Is C-101 payable?"}, {"role": "assistant", "content": "", "tool_calls": [{"id": "call_1", "type": "function", "function": {"name": "get_claim", "arguments": {"id": "C-101"}}}]}, {"role": "tool", "tool_call_id": "call_1", "name": "get_claim", "content": "{\"status\": \"approved\"}"}, {"role": "assistant", "content": "Yes."}], "tools": [{"type": "function", "function": {"name": "get_claim", "description": "Get a claim.", "parameters": {"type": "object", "properties": {"id": {"type": "string"}}, "required": ["id"]}}}]}
```

**`arguments` is the field that breaks.** OpenAI-style files hold a JSON string. Hugging Face chat templates expect an object. We rendered the row above with the real templates (**run**, Jinja 3.1.6, template files only, no model downloaded):

| Chat template | `arguments` as string | `arguments` as object |
| --- | --- | --- |
| `Qwen/Qwen3-4B` | works | works |
| `Qwen3-4B-Instruct-2507` | works | works |
| `Qwen/Qwen3.5-4B` | **fails**: `TypeError: Can only get item pairs from a mapping.` | works |

| Reader | `arguments` | Tool definitions |
| --- | --- | --- |
| Fireworks | String or object | Top-level `tools`, nested under `function` |
| Prime | Not stated. The renderer decides, so use an object and check one row | `tools` column, nested form, list or JSON string |
| Applied Compute | String, inside a `function_call` item with `call_id` | `env_params.tools`, **flat**: `name` beside `type` |
| TRL | Object in the documented example | `tools` column. Store it as a JSON string with `datasets` older than 4.7.0 |
| mlx-lm | Whatever the model's template accepts. Its docs show a string, which fails on Qwen3.5 | Top-level `tools` |

Store arguments as an object internally. Turn them into a string only for targets that need it. Check that every `tool` message points at a real earlier call id.

### 3.3 Preference pairs

| Reader | Fields |
| --- | --- |
| TRL `DPOTrainer` | `prompt`, `chosen`, `rejected`. Each is a string or a message list. An explicit `prompt` is recommended |
| Fireworks | `input.messages`, `preferred_output`, `non_preferred_output`; or `chosen.messages` and `rejected.messages` holding full conversations |
| Tinker cookbook | `comparison.prompt_conversation`, `comparison.completion_A`, `comparison.completion_B`, and `label` of `A`, `B` or `Tie` |
| Prime, Applied Compute | No preference format found in their docs |
| mlx-lm 0.32.2 | Not supported by `mlx_lm.lora` |

```json
{"prompt": [{"role": "user", "content": "Is C-101 payable?"}], "chosen": [{"role": "assistant", "content": "Yes, it is approved."}], "rejected": [{"role": "assistant", "content": "Probably."}]}
```

TRL also has an unpaired form for `KTOTrainer`: `prompt`, `completion`, and a boolean `label`.

### 3.4 Prompt plus grader (RL)

The row carries the prompt and the facts the grader needs. **The grader itself is always code or a container, never a field in the file.**

```json
{"prompt": [{"role": "user", "content": "Total the approved claims."}], "ground_truth": "506.00"}
```

| Target | Row | Grader |
| --- | --- | --- |
| TRL `GRPOTrainer` | `prompt`, plus any other columns | Python function. Every extra column arrives as a keyword argument, so accept `**kwargs` ([docs](https://huggingface.co/docs/trl/main/en/grpo_trainer.md)) |
| Fireworks | Any dict. Its math example uses `messages` and `ground_truth` | Our async rollout function returns the reward |
| Tinker | Built by our own dataset class | Our environment class returns the reward |
| Prime | `TaskData` in a Python taskset | `@vf.reward` methods, or a Harbor verifier |
| Applied Compute | `input`, `grader_params`, `env_params` | A harness that returns `score` |
| Harbor | A folder, not a row | `tests/test.sh` writes `reward.json` |

Keep answers out of the prompt and out of the agent's files. In Harbor, they belong in `tests/` with a separate verifier.

### 3.5 Hugging Face datasets

- `load_dataset("json", data_files="train.jsonl")` reads JSONL, one object per line ([loading](https://huggingface.co/docs/datasets/main/en/loading.md)).
- Splits come from file names: `train.jsonl`, `validation.jsonl`, `test.jsonl`. `valid`, `val` and `dev` also mean validation, `eval` means test. The word must be set off by a non-word character ([names](https://huggingface.co/docs/hub/datasets-file-names-and-splits.md)).
- To name files freely, add a `configs` block to the YAML header of `README.md`, with `config_name` and `data_files` holding `split` and `path` ([manual configuration](https://huggingface.co/docs/hub/datasets-manual-configuration.md)). A sidecar file such as `provenance.jsonl` should be left out of `configs`, or it may be read as data.
- Mixed tool arguments do not fit fixed columns. Use the `Json()` type, or `Dataset.from_list(rows, on_mixed_types="use_json")` ([TRL](https://huggingface.co/docs/trl/main/en/dataset_formats.md)).
- **`datasets` reads a folder of Harbor tasks directly.** A folder counts as a task when `task.toml` and `instruction.md` sit side by side. It gives one row per task and never runs anything ([Harbor loader](https://huggingface.co/docs/datasets/main/en/harbor_load.md)).
- For an RL environment repository, add the tags `rl-environment` and `harbor` to the card ([cards](https://huggingface.co/docs/hub/datasets-cards.md)).

### 3.6 What this means for the exporter

1. Hold one neutral record: messages, tools, arguments as objects, a per-message "learn this" flag, a grader reference, the split, and source record ids.
2. Write one exporter per target. Renaming keys is not enough: tool shape, loss selection and argument type all differ.
3. **Fail when a target would drop something.** Known silent losses: Tinker's file loader drops `tools`, Fireworks preference recipes drop `input.tools`, Fireworks skips over-long rows, mlx-lm truncates them.
4. Only Applied Compute has a documented per-row place for source ids (`tags`). For the rest, write a sidecar file keyed by row number and row hash.
5. Name splits `train` and `validation` for Hugging Face. mlx-lm needs the exact names `train.jsonl`, `valid.jsonl` and `test.jsonl`.
6. For RL, make the Harbor folder the main artifact. Tinker, Prime and Fireworks can each read it with the limits listed above.
7. Before an upload or a run, render a few rows with the target model's own chat template and show the result.

## 4. Local training on this Mac

Nothing in this section was run. No model was downloaded. mlx-lm is not installed on this Mac. Facts come from the docs and source of `mlx-lm` 0.32.2 (tag `v0.32.2`), plus measurements published by other people, each marked with its hardware.

### 4.1 This machine

Read from the system (**run**): Apple M4 Pro, 24 GB. Metal recommends a working set of at most 19.07 GB. mlx-lm sets its memory limit from that same recommendation, so treat about 19 GB as the ceiling, minus what other apps use.

### 4.2 Which model

**Use `mlx-community/Qwen3-4B-Instruct-2507-4bit`.** Size 2.28 GB, Apache-2.0, 36 layers, no thinking mode.

| Model | Download | Why or why not |
| --- | --- | --- |
| **`Qwen3-4B-Instruct-2507-4bit`** | 2.28 GB | Standard attention, so training uses fast code. Its template accepts tool arguments as a string or an object. Fireworks also lists this model for dedicated training |
| `Qwen3.5-4B-MLX-4bit` | 3.03 GB | **Avoid for training for now.** Its linear-attention layers have no fast training path in 0.32.2. See the measurements below |
| `Qwen3-1.7B-4bit` | 0.97 GB | Fallback for a quick demonstration |
| `Qwen3-8B-4bit` | 4.61 GB | Possible, but slower, and we found no published figure for 24 GB |

Sizes and licence come from Hugging Face repository metadata. The mlx-lm guide's list of LoRA model families is old and names neither Qwen3 nor Qwen3.5. The source has both, and the tool's default model is `Qwen/Qwen3-0.6b`.

### 4.3 Expected memory and time

| Setup | Hardware | Result | Source |
| --- | --- | --- | --- |
| `Qwen3-4B-4bit`, 4096 tokens, batch 1, checkpointing on, rank 8, 16 layers | Apple silicon, chip not stated | **6.5 GB peak** | [PR 1983](https://github.com/ml-explore/mlx-lm/pull/1983) |
| `Qwen3.5-4B-Base` 4-bit, about 600 tokens, batch 1, 16 layers | **M4 Pro, 24 GB** | 0.073 steps per second, 14.8 GB peak | [issue 1956](https://github.com/ml-explore/mlx-lm/issues/1956) |
| Same, 5 layers | **M4 Pro, 24 GB** | 0.195 steps per second, 12.6 GB peak | same |
| `Qwen3-0.6B` bf16, 1024 tokens, batch 1 | M4 Pro, 48 GB, using `mlx-tune` | about 2.2 steps per second, 2.6 GB peak | [mlx-tune](https://arahim3.github.io/mlx-tune/performance.html) |
| `Qwen3.5-0.8B` 4-bit, batch 4, 200 steps | M4, 24 GB, shared host | 9 min 55 s | [ComputingForGeeks](https://computingforgeeks.com/mlx-lm-apple-silicon/) |

- **Memory:** the recommended model should fit easily in 24 GB at batch 1.
- **Time: no published figure exists for the recommended model on this chip.** Do not show an estimate in the product. Run 20 steps, read the measured speed, then compute the remaining time.
- At 0.073 steps per second, 100 steps of Qwen3.5-4B take about 23 minutes. That is why we do not recommend it.
- [Issue 1185](https://github.com/ml-explore/mlx-lm/issues/1185) is also open: long Qwen3.5 training runs can crash with `Resource limit (499000) exceeded`. It was reported on 0.31.2.

### 4.4 Data

`--data` takes a folder. The names are fixed: `train.jsonl` (required), `valid.jsonl` (optional), `test.jsonl` (needed for `--test`). All rows must use one format, because the format is chosen from the **first row** (source: `mlx_lm/tuner/datasets.py`).

```json
{"messages": [{"role": "user", "content": "Is claim C-101 payable?"}, {"role": "assistant", "content": "Yes. It is approved."}]}
{"prompt": "Is claim C-101 payable?", "completion": "Yes. It is approved."}
{"text": "Free text, already formatted."}
```

- Checked in this order: `prompt` and `completion`, then `messages`, then `text`. `tools` is read for the first two.
- Other keys are ignored. Our ids may stay in the row, but nothing reads them.
- No blank lines. Each line goes straight to `json.loads`, so an empty line fails.
- Every split needs at least `--batch-size` rows, or the run stops with an error.
- Rows longer than `--max-seq-length` (default 2048) are cut at the end, with a warning. This can remove the answer itself.
- Loss covers all tokens by default. `--mask-prompt` limits it to the **last message**, so earlier assistant turns are not learned.

### 4.5 Commands (documented, not run)

```bash
python3.12 -m venv .venv && . .venv/bin/activate     # Python 3.11 or newer
pip install "mlx-lm[train]==0.32.2"

mlx_lm.lora --model mlx-community/Qwen3-4B-Instruct-2507-4bit \
  --train --data ./data --mask-prompt \
  --batch-size 1 --grad-accumulation-steps 4 --num-layers 16 \
  --max-seq-length 2048 --grad-checkpoint \
  --iters 200 --steps-per-report 10 --steps-per-eval 50 --save-every 50 \
  --adapter-path ./adapters

mlx_lm.lora --model mlx-community/Qwen3-4B-Instruct-2507-4bit \
  --adapter-path ./adapters --data ./data --test

mlx_lm.generate --model mlx-community/Qwen3-4B-Instruct-2507-4bit \
  --adapter-path ./adapters --prompt "Is claim C-101 payable?" --max-tokens 200

mlx_lm.fuse --model mlx-community/Qwen3-4B-Instruct-2507-4bit \
  --adapter-path ./adapters --save-path ./fused_model

mlx_lm.generate --model ./fused_model --prompt "Is claim C-101 payable?"
```

- The first command downloads the model (2.28 GB). Ask the user before running it.
- A 4-bit base means QLoRA. Defaults: rank 8, scale 20, learning rate 1e-5, Adam, 16 layers.
- Rank and scale can only be set in a YAML file passed with `-c`. mlx-lm uses `scale`, not `alpha`, and fails if `scale` is missing.
- `--iters` counts batches, not epochs. With batch size 1, one epoch is one step per row.
- GGUF export works only for Llama, Mistral and Mixtral types, so not for Qwen (source: `mlx_lm/fuse.py`).
- mlx-lm has no RL or preference training command.

### 4.6 Reading progress from our program

| What | Where |
| --- | --- |
| Trained adapter | `adapters/adapters.safetensors`, `adapters/adapter_config.json`, and `adapters/0000050_adapters.safetensors` for each save |
| Terminal output | Styled text with arrows and colours. Do not parse it |
| Clean metrics | A Python callback. See below |

The trainer reports a dictionary: `iteration`, `train_loss`, `learning_rate`, `iterations_per_second`, `tokens_per_second`, `trained_tokens`, `peak_memory` (in GB), and for validation `iteration`, `val_loss`, `val_time` (source: `mlx_lm/tuner/trainer.py`). In 0.32.2, `run()` replaces its `training_callback` argument with the one built from `--report-to`. To get the dictionaries, our Python worker must call `mlx_lm.lora.train_model(args, model, train_set, valid_set, training_callback)` itself.

## 5. Not verified

- **Every provider call.** No keys exist here. Commands and code in section 2 come from docs and source and have not been run.
- **Our Harbor example on any provider.** It passed on this Mac with Harbor 0.27.0. Prime documents Harbor 0.24.0 and the Fireworks example asks for 0.21.0.
- **`harbor check`** (the LLM review). It needs a model key. Not run.
- **Prime GPU rates.** Not in the docs. The CLI shows them after login.
- **Prime hosted SFT access.** The docs say Prime must enable it.
- **How a Prime training run reads a taskset stored in its Hub.** No page found.
- **Applied Compute:** price, SDK version, full list of run statuses, and HTTP training endpoints.
- **Training speed and memory on this Mac.** Nothing was trained. The figures in 4.3 are other people's, and there is no figure for the recommended model on this chip.
- **Tool-call rows through each provider's own tokenizer.** We rendered three public Qwen templates only.
