"""Trains a small open model on this Mac with mlx-lm, and answers with it. A decision model (decide.py) goes the same way: its settings name the open model it goes `on`, and the `answers` it chooses from.

  mac.py train <run folder>    reads settings.json, dataset/train.jsonl and test.jsonl; writes progress.json, metrics.jsonl, rounds.json, adapters and, last, tests.json
  mac.py ask <run folder>      reads prompts from stdin, one JSON string a line, and prints for each what the model says before and after the training, a decision model with how likely each answer is
  mac.py chat <run folder>     reads conversations from stdin, one a line, and prints for each what the model says next. For work on a Harbor task
  mac.py odds <run folder>     reads a text, a question and the answers from stdin, one JSON object a line, and prints how likely each answer is
  mac.py score <run folder>    reads a list of conversations from stdin, prints what the model says next in each and how long it took
"""
import json, math, os, random, sys, time
from functools import partial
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
began = folder / "start"  # The add-on of the model that this training goes on from, when there is one.
settings = json.loads((folder / "settings.json").read_text())
on = settings.get("on")
# The Ministral files split words wrongly without this correction.
home = snapshot_download(settings["model"], revision=settings["revision"])
model, tokenizer = load(snapshot_download(on["id"], revision=on["revision"]) if on else home, tokenizer_config={"fix_mistral_regex": True} if "Ministral" in settings["model"] else {})
if on:
    import decide
    model, LORA, temperature, published = decide.dressed(model.language_model, home)
    LAYERS = len(model.layers)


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

def odds(messages, answers):
    """How likely each answer is, the likeliest first."""
    row = decide.written(tokenizer, messages, answers)
    if len(row[0]) > decide.LONGEST:
        raise ValueError("The text is too long for this Mac.")
    shares = mx.softmax(model(*decide.batched([row]))[0] / temperature).tolist()
    return dict(sorted(zip(answers, shares), key=lambda it: -it[1]))

def answer(messages, most=400):
    if on:
        return next(iter(odds(messages, settings["answers"])))
    return generate(model, tokenizer, prompt_of(messages), max_tokens=most).strip()

def adapters(home=folder / "adapters"):
    """Puts on what the training left."""
    global temperature
    if not on:
        return utils.load_adapters(model, str(home))
    temperature = json.loads((home / "adapter_config.json").read_text())["temperature"]
    return model.load_weights(str(home / "adapters.safetensors"), strict=False)


if sys.argv[1] == "ask" and on:
    if began.exists():
        adapters(began)
        published = dict(tree_flatten(model.trainable_parameters()))
    sides = {"before": (published, temperature)}
    adapters(), model.eval()
    sides["after"] = (dict(tree_flatten(model.trainable_parameters())), temperature)
    for line in sys.stdin:
        messages, said = [*settings["system"], {"role": "user", "content": json.loads(line)}], {"odds": {}}
        for which, (weights, temperature) in sides.items():
            model.load_weights(list(weights.items()), strict=False)
            said["odds"][which] = odds(messages, settings["answers"])
            said[which] = next(iter(said["odds"][which]))
        print("\n" + json.dumps(said), flush=True)
    sys.exit()

if sys.argv[1] == "ask":
    # Stays until stdin ends, because loading takes far longer than answering. With a scale of 0 the training adds nothing, which is the model before it. One that went on from another has the weights of both.
    adapters(), model.eval()
    trained = [(layer, layer.scale) for _, layer in model.named_modules() if hasattr(layer, "lora_a")]
    sides = [list(mx.load(str(home / "adapters.safetensors")).items()) for home in (began, folder / "adapters")] if began.exists() else None
    for line in sys.stdin:
        messages, said = [*settings["system"], {"role": "user", "content": json.loads(line)}], {}
        for which, share in (("before", 0), ("after", 1)):
            if sides:
                model.load_weights(sides[share], strict=False)
            for layer, scale in [] if sides else trained:
                layer.scale = scale * share
            said[which] = answer(messages)
        print("\n" + json.dumps(said), flush=True)
    sys.exit()

if sys.argv[1] in ("chat", "score", "odds"):
    if (folder / "adapters").exists():  # Without them it is the open model as it is.
        adapters()
    model.eval()

if sys.argv[1] == "odds":
    mx.eval(model.parameters())
    print("\n" + json.dumps({"gpu": mx.get_active_memory()}), flush=True)
    for line in sys.stdin:
        it = json.loads(line)
        print("\n" + json.dumps({"odds": odds([{"role": "system", "content": it["question"]}, {"role": "user", "content": it["text"]}], it["answers"])}), flush=True)
    sys.exit()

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
if not on:
    chat = tokenizer.apply_chat_template([{"role": "user", "content": "a"}, {"role": "assistant", "content": "b"}], enable_thinking=False)
    end = next(token for token in reversed(chat) if token in tokenizer.eos_token_ids)
data = []
for n, messages in enumerate(rows("dataset/train.jsonl"), 1):
    if on:
        tokens, start = decide.written(tokenizer, messages[:-1], settings["answers"])
    else:
        start = prompt_of(messages[:-1])
        tokens = [*start, *tokenizer.encode(messages[-1]["content"], add_special_tokens=False), end]
    if len(tokens) > longest:  # Cutting would remove the end, and that is the answer.
        sys.exit(f"Row {n} has {len(tokens)} tokens, more than the limit of {longest}. Raise seq_len or leave the row out.")
    data.append((tokens, start, settings["answers"].index(messages[-1]["content"])) if on else (tokens, len(start)))
# What a decision model does not learn from, now or before: afterwards it shows how sure the model may be. Few rows are all needed for the training.
known = set(json.loads((folder / "earlier.json").read_text())["prompts"]) if began.exists() else set()
fresh = [n for n, messages in enumerate(rows("dataset/train.jsonl")) if messages[-2]["content"] not in known]
apart = set(fresh[::10][:100]) if on and len(fresh) >= 100 else set()
held, data = [data[n] for n in sorted(apart)], [row for n, row in enumerate(data) if n not in apart]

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

def batches(dataset, batch_size, max_seq_length, loop=False, comm_group=None, gather=trainer.iterate_batches):
    """Rows of like length together, as mlx-lm does it. But that leaves out the longest ones when the last batch is not full. Here a few rows come twice instead."""
    luck = random.Random(0)
    while True:
        every = range(len(dataset))
        order = sorted([*every, *luck.sample(every, -len(dataset) % batch_size)], key=lambda n: (len(dataset[n][0]), luck.random()))
        some = [order[n:n + batch_size] for n in range(0, len(order), batch_size)]
        luck.shuffle(some)
        for picked in some:
            yield from gather([dataset[n] for n in picked], batch_size, max_seq_length)
        if not loop:
            break

put("progress.json", {"step": 0, "phase": "before"})
if began.exists():
    # Only the weights come along, in the size they have. The optimizer starts anew, because the rows and the learning rate can be others.
    if not on:
        size = json.loads((began / "adapter_config.json").read_text())
        LORA, LAYERS = size["lora_parameters"], size["num_layers"]
        model.freeze()
    adapters(began)
    if {name for name, _ in tree_flatten(model.trainable_parameters())} != set(mx.load(str(began / "adapters.safetensors"))):
        sys.exit("The weights of the earlier training do not fit this model.")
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

# Qwen3.5 has layers that go through a text token by token. mlx-lm trains them in Python, one token after the other. MLX does it in one go, with the same result.
gated_delta.gated_delta_ops = lambda *given: tuple(mx.fast.gated_delta_update(*given))
mx.random.seed(0), np.random.seed(0)
if not on and not began.exists():
    model.freeze()
    utils.linear_to_lora_layers(model, LAYERS, LORA)
rate = settings["learning_rate"]
schedule = utils.build_schedule({"name": "cosine_decay", "arguments": [rate, steps, rate / 10], "warmup": min(20, steps // 10)})
(folder / "adapters").mkdir(exist_ok=True)
config = {"fine_tune_type": "lora", "num_layers": LAYERS, "lora_parameters": LORA}
put("adapters/adapter_config.json", config)
put("progress.json", {"step": 0, "phase": "training"})
trainer.train(model=model, optimizer=optim.Adam(learning_rate=schedule), train_dataset=data, training_callback=Progress(), **({"loss": decide.loss, "iterate_batches": partial(batches, gather=decide.gather)} if on else {"iterate_batches": batches}), args=trainer.TrainingArgs(
    # Without grad_checkpoint a Mac with 24 GB runs out of memory within seconds.
    batch_size=min(batch, len(data)), iters=steps, steps_per_report=1, steps_per_save=10**9, max_seq_length=longest + 33, grad_checkpoint=True, adapter_file=str(folder / "adapters/adapters.safetensors")))

put("progress.json", {"step": steps, "phase": "after"})
model.eval()
if on:
    if held:
        temperature = decide.fitted([model(*decide.batched([row]))[0].tolist() for row in held], [right for *_, right in held])
    put("adapters/adapter_config.json", {**config, "temperature": temperature})
put("tests.json", [{"prompt": m[-2]["content"], "right": m[-1]["content"], "before": b, "after": a} for m, b, a in zip(tests, before, test(steps))])
