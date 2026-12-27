# Where can a small model of our own run? Provider facts

**What this is.** We help a company train a small language model of its own. After training, that model has to run on some computer that answers questions. This file lists where that can happen, what it costs, and what happens to the data. Every fact comes from the provider's own public pages, read on 23 December 2026. Nothing was bought, tried or measured.

**The answer.**

- **Best fit: Modal and Runpod.** Both rent a computer by the second and let us run any model on it, including ours. Both cost nothing while switched off. Their prices are almost the same on a similar GPU. Modal says more clearly what it does with data, and its budgets are hard limits. Both need someone, or a software agent, to do the setup.
- **Strictest on data: a computer of your own** (a Mac, or a server in the company). The text never leaves the building. Among the rented ones, Modal, Baseten and Fireworks all say in writing that they do not train on your content and, for normal live requests, do not store the text. Baseten also lets you choose the EU at no stated extra cost; Modal keeps logs and stored files in the United States.
- **Cheapest for our example** (1,000 complaints a day): your own Mac has no provider fee. Then Tinker at $0.09 and Fireworks at $0.11 a day, but only with another, larger base model, so we would have to train again. **For the model we have now: Runpod at about $0.23 and Modal at $0.24 to $0.32 a day.** The difference is smaller than the error in our time guesses.
- **Watch out.** Providers are dropping our base model (Qwen3-4B) from their ready-made lists. Tinker removed it in June 2026, and Together stopped training its sister model in July 2026. Places where we bring our own software do not depend on such a list.

| Where | Runs the model we have now? | Example, per day | If left on all day | Paid while idle? | Stores the text? |
|---|---|---|---|---|---|
| **Own Mac** (MLX) | Yes | No provider fee | No provider fee | No provider fee | Stays with you |
| **Own server** (vLLM) | Yes, after conversion | No provider fee | No provider fee | No provider fee | Stays with you |
| **Runpod** | Yes, with our own setup | $0.23 | $18.00 | No, once stopped | Results 1 to 30 minutes |
| **Modal** | Yes, with our own setup | $0.24 to $0.32 | $17.80 to $23.76 | No, once stopped | No (Servers); up to 7 days (Functions) |
| **Baseten** | Yes, with our own setup | $0.68 | $28.97 | No, once stopped | No, for live requests |
| **Fireworks**, own machine | Yes, named on its list | $2.89 to $10.22 | $192.00 | No, once stopped | No, by default |
| **Fireworks**, shared | No, 7 larger models only | $0.11 | Same | No | No, by default |
| **Together** | No, nearest is Qwen3.5-4B | $4.27 | $131.76 | **Yes, unless you set a timer** | No, for new accounts |
| **Tinker** | No, 8 other models only | $0.09 to $0.11 | Same | No | No, except flagged text (30 days) |

## How to read the rest

**Words.** *Base model*: the public model we start from, here Qwen3-4B-Instruct-2507. *Adapter* (LoRA): the small file with what our training added; it only works together with its base model. *Whole* or *merged model*: base model and adapter baked into one. *PEFT format*: the usual adapter layout, two files named `adapter_config.json` and `adapter_model.safetensors`. *Token*: a piece of a word; providers count these. *GPU*: the chip that runs the model. *Cold start*: the wait while a stopped machine starts and loads the model. *DPA*: the contract on personal data. *ZDR*: zero data retention, the text is not kept. *BAA*: the extra contract for US health data. *MCP server* and *agent skill*: two ready-made ways for a software agent to use a service.

**How fast a fact goes stale.** [W] weeks: prices, model lists. [M] months: file formats, limits, tools. [Y] about a year: contracts, certificates. These labels are our judgment, not the providers'.

**Our files do not fit as they are.** Our training tool (mlx-lm) writes `adapters.safetensors` with its own settings file. That is not PEFT format. Every rented option below needs a converted adapter or a merged model. The mlx-lm pages describe merging (`mlx_lm.fuse`, with `--dequantize` to undo the 4-bit squeeze) and no PEFT export. [M] ([LORA.md](https://github.com/ml-explore/mlx-lm/blob/main/mlx_lm/LORA.md), [fuse.py](https://github.com/ml-explore/mlx-lm/blob/main/mlx_lm/fuse.py))

**The worked example, same for all.**

- 1,000 complaints a day, 300 words each. *Our assumption:* 400 tokens for the text, 300 for the instructions, 10 for the answer.
- In: 1,000 x 700 = 700,000 tokens a day. Out: 1,000 x 10 = 10,000 tokens a day.
- Billed by token: 0.7 x price in + 0.01 x price out (prices per million tokens).
- Billed by time, *our assumptions, not measured:* all complaints in one daily batch, one after another, 1 second each = 1,000 seconds. Loading the model takes 120 seconds, counted only where the provider bills it. The time a machine stays on after the last request comes from the provider's page.
- If complaints arrive all day (one every 86 seconds), the machine hardly ever stops. Then use the "left on all day" column.

---

## 1. Runpod

**Can it run ours?**
- Yes, through its ready-made vLLM setup (vLLM is free software that serves models). It takes models from Hugging Face; Qwen3 is named with the example `Qwen/Qwen3-8B`. Qwen3-4B by name: not stated. [M] ([overview](https://docs.runpod.io/serverless/vllm/overview))
- Adapters: yes, with `ENABLE_LORA` and `LORA_MODULES`, "to add from Hugging Face". Whole models too. [M] ([settings](https://docs.runpod.io/serverless/vllm/environment-variables))
- Training: you can rent a machine (a "Pod") and run your own training code. [M] ([pricing](https://www.runpod.io/pricing))

**How paid**
- Per second, from start of the machine until it stops, including loading and the idle wait. 24 GB GPU (L4, A5000 or 3090): $0.75 an hour. 16 GB: $0.58. H100: $5.89. No charge when stopped. Prepaid credit. [W] ([prices](https://www.runpod.io/pricing), [what is billed](https://docs.runpod.io/serverless/pricing))
- Two pages disagree on this price: the [settings page](https://docs.runpod.io/serverless/endpoints/endpoint-configurations) says $0.00019 a second for the same 24 GB group, which is $0.68 an hour. We used the higher one. [W]
- Idle wait: 5 seconds by default in the web console, 10 seconds through the newer API. [M] ([settings](https://docs.runpod.io/serverless/endpoints/endpoint-configurations))
- **Example:** 1,000 + 5 + 120 = 1,125 seconds. 1,125 / 3,600 x $0.75 = **$0.23 a day**, $7.03 for 30 days. All day: 24 x $0.75 = $18.00.
- Two pages disagree on disk price: the serverless pricing page says $0.07 per GB a month for a network volume, the [volume page](https://docs.runpod.io/storage/network-volumes) says $0.09. [W]

**Data**
- Results are kept 30 minutes (queued requests) or 1 minute (direct requests, up to 5). [M] ([reference](https://docs.runpod.io/serverless/endpoints/operation-reference))
- Training on your content: **not stated**. The terms say "we may, but have no obligation to, access, store, process, and use any of Your Content". [Y] ([terms](https://www.runpod.io/legal/terms-of-service))
- The DPA counts only once signed. Location is by "reasonable efforts"; data centers can be chosen. SOC 2 Type II, ISO 27001, HIPAA program. [Y] ([DPA](https://www.runpod.io/legal/data-processing-agreement), [compliance](https://www.runpod.io/legal/compliance))

**Limits that surprise**
- **It shuts itself off.** After 7 days without a request the maximum drops to 2 machines, after 14 days to 0. An e-mail comes the day before. One request a week prevents it. [M] ([settings](https://docs.runpod.io/serverless/endpoints/endpoint-configurations))
- `MAX_LORA_RANK` is 16 by default. An adapter with a higher rank (its size setting) needs this raised. [M]
- Cold start in seconds: not stated. Notice before a change: not stated.

**For an agent**
- Official MCP server `https://mcp.runpod.io/`, a docs MCP server, official skills, a REST API and an OpenAI-style address. [M] ([MCP](https://docs.runpod.io/get-started/mcp-servers), [skills](https://docs.runpod.io/get-started/agent-skills))
- API key that can be limited (All, Restricted, Read Only), or browser sign-in for the MCP server. [M]

## 2. Modal

**Can it run ours?**
- Yes, with our own code: a "Server" or "Function" that runs vLLM with our adapter or merged model. [M] ([vLLM example](https://modal.com/docs/examples/vllm_inference), [Servers](https://modal.com/docs/guide/servers))
- The ready-made "Endpoints" take a whole model from Hugging Face or a Modal Volume, only for models on a list. Qwen3-4B is not on it; Qwen3.5-4B is. Adapters: not stated. [W] ([list](https://modal.com/docs/guide/supported-models))
- Training: own code, or the open-source Spindle in beta, for adapters and full training. [M] ([Spindle](https://modal.com/docs/guide/spindle))

**How paid**
- Per second. A10 GPU $0.000275 ($0.99 an hour), L4 $0.000206, T4 $0.000150, H100 $4.29 an hour. Processor and memory are extra. The $0 plan includes $30 of credit a month. [W] ([pricing](https://modal.com/pricing))
- Loading is billed. So is a wait of 60 seconds after the last request, by default. No charge at zero machines. [M] ([scaling](https://modal.com/docs/guide/scale))
- **Example:** 1,000 + 60 + 120 = 1,180 seconds. A10: x $0.000275 = **$0.32 a day**, $9.74 for 30 days. L4, the kind of GPU in our Runpod example: x $0.000206 = **$0.24 a day**, $7.29 for 30 days. Both are within the $30 credit. Processor and memory add about $0.10 a day if we take 4 cores and 16 GiB (our assumption). All day: 86,400 seconds, $23.76 (A10) or $17.80 (L4).
- Budgets are hard limits. [M] ([budgets](https://modal.com/docs/guide/budgets))

**Data**
- Servers and Endpoints: request text "Not stored". Functions: "Up to 7 days, then deleted". Logs: 1 day on the $0 plan, 30 days on Team. [M] ([security](https://modal.com/docs/guide/security))
- Will not "train any AI model using Customer Data" without written consent. [Y] ([terms](https://modal.com/legal/terms))
- Machines can be fixed to the EU or US at 1.15 to 1.75 times the price, but logs and stored files sit in the United States. [M] ([data location](https://modal.com/docs/guide/data-residency))
- DPA is part of the terms, SOC 2 Type II, 30 days notice for new subcontractors. HIPAA only on Enterprise. [Y] ([DPA](https://modal.com/legal/dpa))

**Limits that surprise**
- **A Server at zero machines refuses the first request** (error 503) while it starts. There is no queue, so the caller must try again. [M] ([Servers](https://modal.com/docs/guide/servers))
- A GPU Function can be interrupted at any time, and the setting against that is "not supported for GPU Functions". [M] ([preemption](https://modal.com/docs/guide/preemption))
- Loading takes "typically tens of seconds to a few minutes". Web requests to Functions are cut into redirects after 150 seconds. [M]
- Notice before removing a model or feature: not stated.

**For an agent**
- Official skill: `modal skills install`. Official MCP server: none found in the docs index. [M] ([skills](https://modal.com/docs/cli/latest/skills))
- Two kinds of key: a Proxy Token to call the model, and a token ID plus secret (better: of a service user) to manage it. [M] ([service users](https://modal.com/docs/guide/service-users))

## 3. Baseten

**Can it run ours?**
- Yes, in our own container with vLLM, or through its own engine, which supports the Qwen3 family (`Qwen3ForCausalLM`). Qwen3-4B appears by name in a sample for deploying an adapter trained there. [M] ([vLLM](https://docs.baseten.co/examples/vllm), [engine](https://docs.baseten.co/engines/engine-builder-llm/overview), [sample](https://docs.baseten.co/training/deployment))
- Adapters in PEFT format from Hugging Face or cloud storage, fixed when the model is built. Whole models too. [M] ([adapters](https://docs.baseten.co/engines/engine-builder-llm/lora-support))
- Training: own jobs, or "Loops", whose list has Qwen3-8B and Qwen3.5-4B but not Qwen3-4B. [W] ([Loops](https://docs.baseten.co/loops/supported-models))

**How paid**
- Per minute. A10G GPU $0.02012 ($1.21 an hour), H100 $0.10833 ($6.50 an hour). Loading is billed, waiting for a machine is not. No charge at zero. [W] ([machines](https://docs.baseten.co/deployment/resources), [billing](https://docs.baseten.co/organization/billing))
- Two pages disagree on the small L4 GPU: the docs say $0.01414 a minute, the [pricing page](https://www.baseten.co/pricing/) says $0.02833. We used the A10G. [W]
- Stays on 900 seconds after the last request by default; can be set from 0 to 3,600. [M] ([scaling](https://docs.baseten.co/deployment/autoscaling/overview))
- **Example (A10G):** 1,000 + 900 + 120 = 2,020 seconds = 33.67 minutes x $0.02012 = **$0.68 a day**, $20.32 for 30 days. All day: 1,440 x $0.02012 = $28.97. On the L4 it would be $0.48 or $0.95 a day, depending on which page is right.

**Data**
- "Baseten doesn't use your content for model training, fine-tuning, or improvement of any algorithms." Live requests are not stored by default. Queued requests keep the input while it waits and runs, up to 72 hours in the queue. [M] ([security](https://docs.baseten.co/security), [queued requests](https://docs.baseten.co/inference/async))
- The DPA applies automatically. SOC 2 Type II. HIPAA with a signed BAA for customers who qualify. 15 days notice for new subcontractors. [Y] ([terms](https://www.baseten.co/terms-and-conditions/))
- Region: worldwide by default; `us` or `eu` can be chosen for each deployment. [M] ([regions](https://docs.baseten.co/deployment/regional-deployments))

**Limits that surprise**
- **A budget does not stop anything here:** "A budget never stops dedicated deployments or training jobs". [M] ([billing](https://docs.baseten.co/organization/billing))
- From zero, a request waits up to 1,200 seconds and then fails. How long a start takes: not stated. [M] ([requests](https://docs.baseten.co/deployment/autoscaling/request-lifecycle))
- 30 days notice before a ready-made model goes. For your own deployment: not stated. [M] ([policy](https://docs.baseten.co/inference/model-apis/deprecation))

**For an agent**
- Official MCP server `https://api.baseten.co/mcp` (browser sign-in, no key), a docs MCP server, an official skill, a command line tool. [M] ([setup](https://docs.baseten.co/agent-setup))
- Service account key or team key with limited rights. [M] ([keys](https://docs.baseten.co/organization/api-keys))

## 4. Fireworks

**Can it run ours?**
- **On your own rented GPU: yes.** Our exact base model is on its lists for training and for own-GPU serving; its model page says shared serving is "Not Supported". [W] ([training list](https://docs.fireworks.ai/fine-tuning/models), [model page](https://fireworks.ai/models/fireworks/qwen3-4b-instruct-2507))
- **On shared machines: no.** Only seven base models: DeepSeek V4.1 Flash 1017 and 1214, GLM 5.3 Flash, Inkling 2 Small, Kimi K3, Muse Glimmer 30B, Qwen 3.8 27B. [W] ([shared adapters](https://docs.fireworks.ai/serverless/specialized-model-inference/overview))
- Adapters made elsewhere may be uploaded: PEFT format, rank 4 to 64. Whole models: Hugging Face files, but not 4-bit ones ("does not support the `quantization_config` option"). [M] ([upload](https://docs.fireworks.ai/models/uploading-custom-models))

**How paid**
- Own GPU: H100 $8.00 an hour, billed per second, starting up is free. Region limits cost 1.5 times. [W] ([pricing](https://fireworks.ai/pricing))
- Stops after 1 hour idle by default, 5 minutes at the lowest. [M] ([scaling](https://docs.fireworks.ai/deployments/autoscaling))
- **Example, own GPU:** (1,000 + 3,600) / 3,600 x $8 = **$10.22 a day**; with the 5 minute setting 1,300 / 3,600 x $8 = **$2.89**. All day: $192.00.
- Shared: per token, no charge for keeping an adapter loaded. GLM 5.3 Flash costs $0.15 in, $0.50 out. [W]
- **Example, shared (other model):** 0.7 x 0.15 + 0.01 x 0.50 = **$0.11 a day**, $3.30 for 30 days. This model "thinks" first unless told not to, and those hidden tokens cost extra.

**Data**
- "We will not use your Content to train our own models or to improve the Service". [Y] ([terms](https://fireworks.ai/terms-of-service))
- ZDR by default for running models; not for training, nor for its Responses API (up to 30 days). Two pages differ on the prompt cache: "deleted within 24 hours" ([retention](https://docs.fireworks.ai/accounts/data-retention)) and memory "for several minutes" ([handling](https://docs.fireworks.ai/guides/security_compliance/data_handling)). [M]
- Region can be set, but "Storage location is not covered." [M] ([location](https://docs.fireworks.ai/accounts/inference-and-dedicated-training-location))
- DPA is part of the business agreement. SOC 2 Type II, ISO 27001, HIPAA with a BAA. [Y] ([DPA](https://fireworks.ai/dpa), [pricing](https://fireworks.ai/pricing))

**Limits that surprise**
- From zero, requests get error 503 and are "not queued". Unused deployments are deleted after 7 days. [M] ([scaling](https://docs.fireworks.ai/deployments/autoscaling))
- "Minimum 2 weeks' notice" before a shared model goes. [M] ([notice](https://docs.fireworks.ai/faq-new/deployment-infrastructure/do-you-provide-notice-before-removing-model-availability))
- Its pages contradict each other. The [FAQ](https://docs.fireworks.ai/faq-new/billing-pricing/are-there-extra-fees-for-serving-fine-tuned-models) says "Trained (LoRA) models require a dedicated deployment to serve"; the shared adapters page says the opposite for its seven models.

**For an agent**
- OpenAI-style and Anthropic-style APIs, the `firectl` command line tool, official training skills. The MCP server searches the docs only. [M] ([agents](https://docs.fireworks.ai/fine-tuning/agent/use-with-coding-agents), [MCP](https://docs.fireworks.ai/ecosystem/integrations/development-setup))
- API key; a service account key is advised for software. [M] ([service accounts](https://docs.fireworks.ai/accounts/service-accounts))

## 5. Together

**Can it run ours?**
- Not our base model. Uploads work only for base models on its list; that has Qwen3.5-4B, not Qwen3-4B. [W] ([list](https://docs.together.ai/docs/dedicated-endpoints/models), [upload](https://docs.together.ai/docs/dedicated-endpoints/custom-models))
- Adapters in PEFT format, and whole models as safetensors. [M]
- Training: Qwen3.5-4B yes. `Qwen/Qwen3-4B` was removed on 29 July 2026. Our Instruct-2507 version is not on the training list. [W] ([removals](https://docs.together.ai/docs/deprecations))
- Own vLLM container: possible, but access goes through sales. [M] ([containers](https://docs.together.ai/docs/dedicated-containers/overview))

**How paid**
- Per minute for a whole GPU: H100 $5.49 an hour. Starting is not billed. Zero machines cost nothing. Training has a minimum of $4.00 per job for small models. [W] ([serving](https://docs.together.ai/docs/dedicated-endpoints/pricing), [training](https://www.together.ai/pricing))
- **Example (Qwen3.5-4B, not ours):** with the shortest idle timer, 30 minutes: (1,000 + 1,800) / 3,600 x $5.49 = **$4.27 a day**. All day: $131.76.

**Data**
- New accounts start with ZDR on. If an administrator turns storage on, text may be used for product improvement. Training on it is a separate choice, off by default. Uploaded training files stay until deleted. [M] ([privacy](https://docs.together.ai/docs/administration/privacy), [ZDR](https://docs.together.ai/docs/administration/zero-data-retention))
- SOC 2 Type 2, ISO 27001, DPA through its Trust Center, HIPAA with a BAA through sales. Region can be chosen for own GPUs. [Y] ([security](https://docs.together.ai/docs/administration/security))

**Limits that surprise**
- **The idle timer is off by default.** Forget it, and one GPU costs about $132 a day. After the timer stops it, the model "doesn't restart on its own". [M] ([scaling](https://docs.together.ai/docs/dedicated-endpoints/scaling))
- Notice before a model goes: "2 or 3 weeks", for preview models under 24 hours. [M] ([policy](https://docs.together.ai/docs/deprecations))

**For an agent**
- OpenAI-style API, `tg` command line tool, official skills, a docs MCP server. Project API key, with an optional end date. [M] ([skills](https://docs.together.ai/docs/agent-skills), [keys](https://docs.together.ai/docs/administration/api-keys))

## 6. Tinker (Thinking Machines)

**Can it run ours?**
- No. It trains models and serves only what was trained there, on eight base models (beta). Our base model was retired on 12 June 2026; Qwen3.5-4B replaces it for training, but is not among the eight. [W] ([serving](https://tinker-docs.thinkingmachines.ai/tinker/howto/serve_checkpoints/), [retired](https://tinker-docs.thinkingmachines.ai/tinker/model-deprecations/))
- You can take the result away as a merged model or a PEFT adapter, and run it elsewhere. [M] ([checkpoints](https://tinker-docs.thinkingmachines.ai/tinker/howto/checkpoints/))

**How paid**
- Per token, nothing while idle. Qwen4-35B-A3B $0.12 in, $0.96 out. Inkling 2 Mini $0.15 in, $0.50 out. Training Qwen3.5-4B: $0.737 per million tokens. [W] ([pricing](https://tinker-docs.thinkingmachines.ai/tinker/models/models_and_pricing/))
- **Example (other models):** Qwen4-35B-A3B 0.7 x 0.12 + 0.01 x 0.96 = **$0.09 a day**, $2.81 for 30 days. Inkling 2 Mini: **$0.11 a day**.

**Data**
- No training on your content. Text is not kept after the request, except flagged samples, 30 days. Region: US. The DPA is part of the terms. SOC 2 and HIPAA: not stated. [Y] ([terms](https://thinkingmachines.ai/legal/terms/), [addendum](https://thinkingmachines.ai/legal/tinker-serving-addendum/))

**Limits that surprise**
- **Some uses are forbidden:** health-specific products, and decisions "without meaningful human review" in insurance, credit, employment and more. This can touch complaints handling. [Y] (addendum)
- "We make no service level commitment". For retiring a model: "We'll aim to give advance notice", with no number. Six models went on 14 December 2026. [M]

**For an agent**
- One API key (`TINKER_API_KEY`), OpenAI-style and Anthropic-style APIs, four official Claude Code skills. MCP server: none found. [M] ([cookbook](https://github.com/thinking-machines-lab/tinker-cookbook))

## 7. Own server with vLLM

**Can it run ours?**
- Yes. The Qwen3 family is supported, with adapters. Hugging Face files, adapters in PEFT format, or whole models. [M] ([models](https://docs.vllm.ai/en/latest/models/supported_models/), [adapters](https://docs.vllm.ai/en/latest/features/lora/))

**How paid**
- Free software (Apache 2.0). **Example: no provider fee.** The machine, power and upkeep are yours; we did not price them.

**Data**
- The text stays on your machine. vLLM does send anonymous usage statistics by default; set `VLLM_NO_USAGE_STATS=1` to stop that. Contracts: none needed with a provider. [M] ([statistics](https://docs.vllm.ai/en/latest/usage/usage_stats/))

**Limits that surprise**
- **Its key does not protect everything:** "Do not rely exclusively on `--api-key`". Put it behind a firewall. [M] ([security](https://docs.vllm.ai/en/latest/usage/security/))
- Highest adapter rank is 16 unless raised. Version 0.35.0 came out on 8 December 2026. [W] ([settings](https://docs.vllm.ai/en/latest/configuration/engine_args/), [releases](https://pypi.org/project/vllm/))

**For an agent**
- OpenAI-style API. You choose the key. Official MCP server or skill: not looked for.

## 8. Own Mac with MLX

**Can it run ours?**
- Yes, as it is: 4-bit base model plus our adapter, no conversion (`--adapter-path`). [M] ([server](https://github.com/ml-explore/mlx-lm/blob/main/mlx_lm/SERVER.md))

**How paid**
- Free software (MIT). **Example: no provider fee.** The Mac and power are not counted.

**Data**
- The server listens only on the Mac itself by default. The first start downloads the base model from Hugging Face if it is not there yet. [M]

**Limits that surprise**
- **Its makers call it "not recommended for production as it only implements basic security checks".** Good for trying and for one team, not as a company service. [M] (server page)
- Export to GGUF (the format many desktop apps use) covers Mistral, Mixtral and Llama only, so not ours. [M] (LORA.md)
- A second route now exists: [vLLM Metal](https://github.com/vllm-project/vllm-metal) runs vLLM on Macs. Whether it takes our adapter: not checked.

**For an agent**
- OpenAI-style API on `localhost:8080`, no key needed by default. Current version 0.32.2 (16 October 2026). [W] ([releases](https://pypi.org/project/mlx-lm/))

---

## Out, and why

- **OpenAI**: its self-serve training shut down on 15 December 2026. ([deprecations](https://developers.openai.com/api/docs/deprecations))
- **Prime Intellect**: adapters "can no longer be served" there, and "Scaling to zero is not supported". Still an option for training. ([notice](https://docs.primeintellect.ai/hosted-training/shared-lora-retired), [deployments](https://docs.primeintellect.ai/inference/dedicated-deployments))
- **Applied Compute**: trains Qwen3-4B, but its serving list starts at 27B, and prices come from a contact person. ([serving](https://docs.appliedcompute.com/platform/serving/models), [FAQ](https://docs.appliedcompute.com/platform/faq))
- **Amazon Bedrock model import**: takes Qwen3 as a whole model, but the longest text a model accepts must be under 128K tokens, and ours is set to 262,144. Worth a second look: it has a Frankfurt region and stops after 5 idle minutes. ([import](https://docs.aws.amazon.com/bedrock/latest/userguide/model-customization-import-model.html), [our model's settings](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507/blob/main/config.json))
- **Cloudflare Workers AI**: adapters only for the types `mistral`, `gemma` and `llama`, so not Qwen. ([adapters](https://developers.cloudflare.com/workers-ai/features/fine-tunes/loras/))
- **Replicate**: most private models are billed for all the time they are online, idle time included. ([pricing](https://replicate.com/pricing))
- **Hugging Face Inference Endpoints**: a real candidate, but it adds little next to Modal and Runpod. Waits 1 hour before stopping by default and gives error 503 while starting. Its price per GPU was not checked. ([scaling](https://huggingface.co/docs/inference-endpoints/guides/autoscaling))
- **Google Cloud**: not researched.

## What is wrong or missing in our older file

File: `training-providers-and-formats.md`. We did not change it.

**Wrong or out of date**
- Line 436: shared adapters at Fireworks "only" for GLM 5.3 Flash, Kimi K3 and Muse Glimmer 30B. The page now lists seven base models.
- Line 430: the list of small models for Fireworks training leaves out `qwen3-4b-instruct-2507`, our own. Line 677 does have it.

**Missing**
- Together, Baseten, Modal, Runpod and vLLM.
- For all providers: how long data is kept, region, contracts, notice periods, and a cost example.
- Tinker retired our base model on 12 June 2026, and Together removed `Qwen/Qwen3-4B` from training on 29 July 2026.
- An mlx-lm adapter is not in the format that providers ask for.
- Prime Intellect deployments cannot scale to zero.
- OpenAI closed self-serve training on 15 December 2026.

**Checked and still right:** Fireworks GPU prices ($8.00 and $13.00) and the end of its managed training; Tinker's 36 listed models, its Qwen3.5-4B prices and its storage price; Prime Intellect's end of shared adapter training; mlx-lm 0.32.2 and its GGUF limit. **Not checked again:** the parts on Harbor and dataset formats, and most of Applied Compute (its model list does still have `Qwen/Qwen3-4B`).

## What I could not find out

- **Real speed.** One second per complaint and 120 seconds to load are our guesses. Only a test can replace them, and the costs billed by time move with them.
- **Whether quality holds.** Our adapter was trained on a 4-bit model. No page says how it behaves on the full model that most providers run.
- **A tested way** to turn an mlx-lm adapter into PEFT format. The mlx-lm pages give none.
- Cold start in seconds: no number from Runpod, Baseten or Fireworks.
- Whether Runpod uses customer content for training: not stated in the pages read.
- Notice periods at Modal and Runpod; SOC 2 and HIPAA at Tinker.
- We did not read any audit report (SOC 2 and the like), nor the DPA texts of Together and Baseten. We only read what the public pages say about them.

**How this was checked.** Prices, storage times, regions and notice periods were read in the raw text of each page, not in a summary. No fact here was seen only in a summary.
