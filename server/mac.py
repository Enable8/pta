"""Trains a small open model on this Mac with mlx-lm, and answers with it.

  mac.py train <run folder>    reads settings.json, dataset/train.jsonl and test.jsonl; writes progress.json, adapters and, last, tests.json
  mac.py ask <run folder>      reads a prompt from stdin, prints what the model says before and after the training
  mac.py score <run folder>    reads a list of prompts from stdin, prints what the trained model says to each and how long it took
"""
import json, os, sys, time
from pathlib import Path

import mlx.core as mx, mlx.optimizers as optim, numpy as np
from huggingface_hub import snapshot_download
from mlx.utils import tree_flatten
from mlx_lm import generate, load
from mlx_lm.tuner import trainer, utils
from mlx_lm.tuner.callbacks import TrainingCallback

LORA = {"rank": 8, "dropout": 0.0, "scale": 20.0}
LAYERS = 16
folder = Path(sys.argv[2])
settings = json.loads((folder / "settings.json").read_text())
model, tokenizer = load(snapshot_download(settings["model"], revision=settings["revision"]))


def put(name, value):
    """Renamed into place, so the server never reads half a file."""
    (folder / f"{name}.tmp").write_text(json.dumps(value))
    os.replace(folder / f"{name}.tmp", folder / name)

def rows(name):
    path = folder / name
    return [json.loads(line)["messages"] for line in path.read_text().splitlines()] if path.exists() else []

def prompt_of(messages):
    return tokenizer.apply_chat_template(messages, add_generation_prompt=True)

def answer(messages):
    return generate(model, tokenizer, prompt_of(messages), max_tokens=400).strip()

def adapters():
    return utils.load_adapters(model, str(folder / "adapters"))


if sys.argv[1] == "ask":
    messages = [*settings["system"], {"role": "user", "content": sys.stdin.read()}]
    before = answer(messages)
    adapters(), model.eval()
    print("\n" + json.dumps({"before": before, "after": answer(messages)}))
    sys.exit()

if sys.argv[1] == "score":
    adapters(), model.eval()
    said = []
    for prompt in json.loads(sys.stdin.read()):
        start = time.monotonic()
        said.append({"said": answer([*settings["system"], {"role": "user", "content": prompt}]), "seconds": time.monotonic() - start})
    print("\n" + json.dumps(said))
    sys.exit()

steps, batch, longest = settings["max_steps"], settings["batch_size"], settings["seq_len"]
# The prompt is written as it is when the model is asked. The template of a finished chat puts an empty thinking block before the answer, which then disturbs the training.
data = []
for n, messages in enumerate(rows("dataset/train.jsonl"), 1):
    start = prompt_of(messages[:-1])
    tokens = [*start, *tokenizer.encode(messages[-1]["content"], add_special_tokens=False), tokenizer.eos_token_id]
    if len(tokens) > longest:  # Cutting would remove the end, and that is the answer.
        sys.exit(f"Row {n} has {len(tokens)} tokens, more than the limit of {longest}. Raise seq_len or leave the row out.")
    data.append((tokens, len(start)))

tests = rows("test.jsonl")
put("progress.json", {"step": 0, "phase": "before"})
before = [answer(m[:-1]) for m in tests]

class Progress(TrainingCallback):
    def on_train_loss_report(self, info):
        put("progress.json", {"step": info["iteration"], "phase": "training", "loss": info["train_loss"], "memory_gb": info["peak_memory"]})

mx.random.seed(0), np.random.seed(0)
model.freeze()
utils.linear_to_lora_layers(model, LAYERS, LORA)
rate = settings["learning_rate"]
schedule = utils.build_schedule({"name": "cosine_decay", "arguments": [rate, steps, rate / 10], "warmup": min(20, steps // 10)})
(folder / "adapters").mkdir(exist_ok=True)
(folder / "adapters/adapter_config.json").write_text(json.dumps({"fine_tune_type": "lora", "num_layers": LAYERS, "lora_parameters": LORA}))
put("progress.json", {"step": 0, "phase": "training"})
trainer.train(model=model, optimizer=optim.Adam(learning_rate=schedule), train_dataset=data, training_callback=Progress(), args=trainer.TrainingArgs(
    # Without grad_checkpoint a Mac with 24 GB runs out of memory within seconds.
    batch_size=min(batch, len(data)), iters=steps, steps_per_report=1, steps_per_save=10**9, max_seq_length=longest + 33, grad_checkpoint=True, adapter_file=str(folder / "adapters/adapters.safetensors")))

put("progress.json", {"step": steps, "phase": "after"})
model.eval()
put("tests.json", [{"prompt": m[-2]["content"], "right": m[-1]["content"], "before": b, "after": answer(m[:-1])} for m, b in zip(tests, before)])
