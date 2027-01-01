"""A decision model in the form of Kev (github.com/jaredpalmer/kev, Apache 2.0), for mac.py. It reads a text, a question and the possible answers in one go, and gives each answer a probability. It writes nothing.

An open language model carries two small add-ons: a LoRA, and a head that compares the place where the model decides with the end of each answer. A training goes on from both.
"""
import collections, json, math, pickle, re, zipfile
from pathlib import Path

import mlx.core as mx, mlx.nn as nn, numpy as np
from mlx.utils import tree_flatten
from mlx_lm.tuner.utils import linear_to_lora_layers

# Words of the tokenizer that are hardly used. Kev learned to read them as: the text, the question, an answer, its end, decide.
TEXT, QUESTION, OPEN, CLOSE, DECIDE = "<|fim_prefix|>", "<|fim_middle|>", "<|box_start|>", "<|box_end|>", "<|fim_suffix|>"
WIDTH, LONGEST = 256, 16_000
ASKS = "Which of these answers fits the text?"


class Decider(nn.Module):
    def __init__(self, text):
        super().__init__()
        size = text.norm.weight.shape[0]
        self.text, self.q, self.k = text, nn.Linear(size, WIDTH), nn.Linear(size, WIDTH)

    @property
    def layers(self):
        return self.text.layers

    def __call__(self, tokens, at, ends):
        """How well each answer fits, before it is a probability. `at`: where each row decides, `ends`: where its answers end."""
        seen, row = self.text(tokens).astype(mx.float32), mx.arange(tokens.shape[0])
        return (self.k(seen[row[:, None], ends]) @ self.q(seen[row, at])[..., None])[..., 0] / math.sqrt(WIDTH)


class Plain(pickle.Unpickler):
    """Reads the numbers of a PyTorch file without PyTorch, and can start nothing else."""
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path)
        name = next(n for n in self.zip.namelist() if n.endswith("data.pkl"))
        self.home = name.removesuffix("data.pkl")
        super().__init__(self.zip.open(name))

    def find_class(self, module, name):
        known = {("collections", "OrderedDict"): collections.OrderedDict, ("torch", "FloatStorage"): "<f4", ("torch._utils", "_rebuild_tensor_v2"): lambda all, start, shape, *_: all[start:start + math.prod(shape)].reshape(shape)}
        if (module, name) not in known:
            raise pickle.UnpicklingError(f"{module}.{name} does not belong in the head of a decision model.")
        return known[module, name]

    def persistent_load(self, it):
        return np.frombuffer(self.zip.read(f"{self.home}data/{it[2]}"), it[1])


def dressed(language_model, add_on):
    """The decision model as it was published, and its temperature: what its numbers are divided by, so that 80% is right 8 times out of 10."""
    add_on = Path(add_on)
    config, head = json.loads((add_on / "adapter_config.json").read_text()), Plain(add_on / "head.pt").load()
    model = Decider(language_model.model)
    model.freeze()
    lora = {"rank": config["r"], "scale": config["lora_alpha"] / config["r"], "dropout": 0.0}
    kinds = {name for name, _ in model.layers[0].named_modules()} | {name for name, _ in model.layers[3].named_modules()}
    linear_to_lora_layers(model, len(model.layers), {**lora, "keys": {k for k in kinds if k.split(".")[-1] in config["target_modules"]}})
    weights = {name: mx.array(value) for name, value in head["head"].items()}
    for name, value in mx.load(str(add_on / "adapter_model.safetensors")).items():
        weights[name.replace("base_model.model.", "text.").replace(".lora_A.weight", ".lora_a").replace(".lora_B.weight", ".lora_b")] = value.T
    model.unfreeze(recurse=False, keys=["q", "k"]), model.q.unfreeze(), model.k.unfreeze()
    wanted = {name for name, _ in tree_flatten(model.trainable_parameters())}
    if wanted != set(weights):
        raise ValueError(f"The add-on does not fit the model: {sorted(wanted ^ set(weights))[:3]}")
    model.load_weights(list(weights.items()), strict=False)
    return model, lora, head.get("temperature", 1.0), weights


def written(tokenizer, messages, answers):
    """The tokens of one row, where it decides, and where each answer ends. What a person wrote can never pass for one of the signs."""
    plain = lambda text: tokenizer.encode(re.sub(r"<\|(\w+)\|>", r"<¦\1¦>", text), add_special_tokens=False)
    sign = tokenizer.convert_tokens_to_ids
    asks = next((m["content"] for m in messages if m["role"] == "system"), "") or ASKS
    tokens, ends = [sign(TEXT), *plain(messages[-1]["content"]), sign(QUESTION), *plain(asks)], []
    for answer in answers:
        tokens += [sign(OPEN), *plain(answer), sign(CLOSE)]
        ends.append(len(tokens) - 1)
    return [*tokens, sign(DECIDE)], ends


def batched(rows, to=1):
    """`to`: lengths are rounded up to this, because each new length costs a training time."""
    longest = -(-max(len(tokens) for tokens, *_ in rows) // to) * to
    return mx.array([tokens + [0] * (longest - len(tokens)) for tokens, *_ in rows]), mx.array([len(tokens) - 1 for tokens, *_ in rows]), mx.array([ends for _, ends, *_ in rows])


def gather(rows, *_):
    yield *batched(rows, 32), mx.array([right for *_, right in rows])


def loss(model, tokens, at, ends, right):
    return nn.losses.cross_entropy(model(tokens, at, ends), right, reduction="mean"), mx.array(len(right))


def fitted(numbers, right):
    """The temperature that makes the right answers of rows it did not learn from most likely."""
    numbers, right = np.array(numbers), np.array(right)
    def wrong(t):
        z = numbers / t
        z = z - z.max(1, keepdims=True)
        return (np.log(np.exp(z).sum(1)) - z[np.arange(len(right)), right]).mean()
    return float(min(np.geomspace(0.2, 10, 200), key=wrong))
