"""Trains a small open model on this Mac with mlx-lm, and answers with it.

  mac.py train <run folder>    reads settings.json, dataset/train.jsonl and test.jsonl; writes progress.json, metrics.jsonl, rounds.json, adapters and, last, tests.json
  mac.py ask <run folder>      reads prompts from stdin, one JSON string a line, and prints for each what the model says before and after the training
  mac.py chat <run folder>     reads conversations from stdin, one a line, and prints for each what the model says next. For work on a Harbor task
  mac.py score <run folder>    reads a list of conversations from stdin, prints what the model says next in each and how long it took
"""
import json, math, os, random, sys, time
from pathlib import Path

import mlx.core as mx, mlx.optimizers as optim, numpy as np
from huggingface_hub import snapshot_download
from mlx.utils import tree_flatten
from mlx_lm import generate, load
from mlx_lm.models import gated_delta
from mlx_lm.tuner import trainer, utils
from mlx_lm.tuner.callbacks import TrainingCallback

LORA = {"rank": 8, "dropout": 0.0, "scale": 20.0}
LAYERS = 16
folder = Path(sys.argv[2])
settings = json.loads((folder / "settings.json").read_text())
# The Ministral files split words wrongly without this correction.
model, tokenizer = load(snapshot_download(settings["model"], revision=settings["revision"]), tokenizer_config={"fix_mistral_regex": True} if "Ministral" in settings["model"] else {})


def whole(value):
    """A number that broke, such as NaN, is no JSON. It is written as null."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {k: whole(v) for k, v in value.items()}
    return [whole(v) for v in value] if isinstance(value, (list, tuple)) else value

def put(name, value):
    """Renamed into place, so the server never reads half a file."""
    (folder / f"{name}.tmp").write_text(json.dumps(whole(value)))
    os.replace(folder / f"{name}.tmp", folder / name)

def keep(step, **seen):
    """Every step stays in metrics.jsonl. progress.json tells only the last one."""
    with open(folder / "metrics.jsonl", "a") as file:
        file.write(json.dumps(whole({"step": step, "at": time.time(), **seen})) + "\n")


def rows(name):
    path = folder / name
    return [json.loads(line)["messages"] for line in path.read_text().splitlines()] if path.exists() else []

def prompt_of(messages):
    """Some models think before they answer when nobody says no. The training teaches the answer alone."""
    return tokenizer.apply_chat_template(messages, add_generation_prompt=True, enable_thinking=False)

def answer(messages, most=400):
    return generate(model, tokenizer, prompt_of(messages), max_tokens=most).strip()

def adapters():
    return utils.load_adapters(model, str(folder / "adapters"))


if sys.argv[1] == "ask":
    # Stays until stdin ends, because loading takes far longer than answering. With a scale of 0 the training adds nothing, which is the model before it.
    adapters(), model.eval()
    trained = [(layer, layer.scale) for _, layer in model.named_modules() if hasattr(layer, "lora_a")]
    for line in sys.stdin:
        messages, said = [*settings["system"], {"role": "user", "content": json.loads(line)}], {}
        for which, share in (("before", 0), ("after", 1)):
            for layer, scale in trained:
                layer.scale = scale * share
            said[which] = answer(messages)
        print("\n" + json.dumps(said), flush=True)
    sys.exit()

if sys.argv[1] in ("chat", "score"):
    if (folder / "adapters").exists():  # Without them it is the open model as it is.
        adapters()
    model.eval()

if sys.argv[1] == "chat":
    print("\n" + json.dumps({"gpu": mx.get_active_memory()}), flush=True)
    for line in sys.stdin:
        messages = [*settings["system"], *json.loads(line)]
        # A longer one would not fit in the memory. An answer without a script ends the work, and the task is judged as it stands.
        said = answer(messages, 2000) if len(prompt_of(messages)) <= 16_000 else "The conversation is too long for this Mac."
        print("\n" + json.dumps({"said": said}), flush=True)
    sys.exit()

if sys.argv[1] == "score":
    said = []
    for messages in json.loads(sys.stdin.read()):
        start = time.monotonic()
        said.append({"said": answer([*settings["system"], *messages]), "seconds": time.monotonic() - start})
    print("\n" + json.dumps(said))
    sys.exit()

steps, batch, longest = settings["max_steps"], settings["batch_size"], settings["seq_len"]
# The prompt is written as it is when the model is asked. The template of a finished chat puts an empty thinking block before the answer, which then disturbs the training.
# How the model ends an answer in a chat. For Gemma that is not the token that ends a text.
chat = tokenizer.apply_chat_template([{"role": "user", "content": "a"}, {"role": "assistant", "content": "b"}], enable_thinking=False)
end = next(token for token in reversed(chat) if token in tokenizer.eos_token_ids)
data = []
for n, messages in enumerate(rows("dataset/train.jsonl"), 1):
    start = prompt_of(messages[:-1])
    tokens = [*start, *tokenizer.encode(messages[-1]["content"], add_special_tokens=False), end]
    if len(tokens) > longest:  # Cutting would remove the end, and that is the answer.
        sys.exit(f"Row {n} has {len(tokens)} tokens, more than the limit of {longest}. Raise seq_len or leave the row out.")
    data.append((tokens, len(start)))

tests, at, rounds = rows("test.jsonl"), settings.get("test_at"), []

def test(step):
    """Answers the test rows as the model is now. Without test_at the answers are free text, which cannot be counted, so no round is kept."""
    said = []
    rounds.append({"step": step, "said": said})
    for messages in tests:
        said.append(answer(messages[:-1]))
        if at is not None:
            put("rounds.json", rounds)
    return said

def batches(dataset, batch_size, max_seq_length, loop=False, comm_group=None):
    """Rows of like length together, as mlx-lm does it. But that leaves out the longest ones when the last batch is not full. Here a few rows come twice instead."""
    luck = random.Random(0)
    while True:
        every = range(len(dataset))
        order = sorted([*every, *luck.sample(every, -len(dataset) % batch_size)], key=lambda n: (len(dataset[n][0]), luck.random()))
        some = [order[n:n + batch_size] for n in range(0, len(order), batch_size)]
        luck.shuffle(some)
        for picked in some:
            yield from trainer.iterate_batches([dataset[n] for n in picked], batch_size, max_seq_length)
        if not loop:
            break

put("progress.json", {"step": 0, "phase": "before"})
before = test(0)

class Progress(TrainingCallback):
    def on_train_loss_report(self, info):
        put("progress.json", {"step": info["iteration"], "phase": "training", "loss": info["train_loss"], "memory_gb": info["peak_memory"]})
        keep(info["iteration"], loss=info["train_loss"])
        if info["iteration"] in (at or []):
            model.eval()
            test(info["iteration"])
            model.train()
            mx.clear_cache()

def in_stretches(theirs, length=32):
    """Qwen3.5 has layers that go through a text token by token, and mlx-lm keeps their state after each one: 1,000 tokens fill 24 GB. Here a stretch is computed again when it is needed, with the same result."""
    def ops(q, k, v, g, beta, state=None, mask=None):
        if state is None:
            state = mx.zeros((q.shape[0], *v.shape[-2:], q.shape[-1]), dtype=mx.float32)
        said = []
        for n in range(0, q.shape[1], length):
            part = slice(n, n + length)
            hidden = None if mask is None else mask[:, part]
            y, state = mx.checkpoint(lambda q, k, v, g, beta, state, hidden=hidden: theirs(q, k, v, g, beta, state, hidden))(*(x[:, part] for x in (q, k, v, g, beta)), state)
            said.append(y)
        return mx.concatenate(said, axis=1), state
    return ops

gated_delta.gated_delta_ops = in_stretches(gated_delta.gated_delta_ops)
mx.random.seed(0), np.random.seed(0)
model.freeze()
utils.linear_to_lora_layers(model, LAYERS, LORA)
rate = settings["learning_rate"]
schedule = utils.build_schedule({"name": "cosine_decay", "arguments": [rate, steps, rate / 10], "warmup": min(20, steps // 10)})
(folder / "adapters").mkdir(exist_ok=True)
(folder / "adapters/adapter_config.json").write_text(json.dumps({"fine_tune_type": "lora", "num_layers": LAYERS, "lora_parameters": LORA}))
put("progress.json", {"step": 0, "phase": "training"})
trainer.train(model=model, optimizer=optim.Adam(learning_rate=schedule), train_dataset=data, iterate_batches=batches, training_callback=Progress(), args=trainer.TrainingArgs(
    # Without grad_checkpoint a Mac with 24 GB runs out of memory within seconds.
    batch_size=min(batch, len(data)), iters=steps, steps_per_report=1, steps_per_save=10**9, max_seq_length=longest + 33, grad_checkpoint=True, adapter_file=str(folder / "adapters/adapters.safetensors")))

put("progress.json", {"step": steps, "phase": "after"})
model.eval()
put("tests.json", [{"prompt": m[-2]["content"], "right": m[-1]["content"], "before": b, "after": a} for m, b, a in zip(tests, before, test(steps))])
