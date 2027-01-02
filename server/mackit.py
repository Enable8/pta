"""This Mac in place of a host. hosted.py makes the calls it makes at Tinker, and mlx-lm does the work here, on the graphics chip.

Only what rl and agent_rl need. The model answers, and says which tokens it chose and how likely each was. It learns from answers that are marked (importance_sampling).
It leaves its add-on as mac.py does, so mac.py can ask the trained model.
"""
import json
from collections import deque
from concurrent.futures import Future, ThreadPoolExecutor
from functools import cache
from types import SimpleNamespace

import mlx.core as mx, mlx.nn as nn, mlx.optimizers as optim
from huggingface_hub import snapshot_download
from mlx.utils import tree_flatten, tree_map
from mlx_lm import load
from mlx_lm.generate import BatchGenerator, StopSequences
from mlx_lm.models import gated_delta
from mlx_lm.sample_utils import make_sampler
from mlx_lm.tuner import trainer, utils

LAYERS = 16  # As in mac.py: the add-on sits on the last ones.
TOGETHER = 8  # Answers written at once. That is faster than one by one, and still fits in the memory.
ALPHA = 32  # What SkyRL takes to be the strength of an add-on at Tinker, so a learning rate means about the same here.
# MLX keeps its work with the thread that began it, and the tries ask from several. So one thread does all of it, one call after the other.
gpu = ThreadPoolExecutor(1)
# What Tinker's package calls these. Here they only carry what they are given.
TensorData = Datum = SamplingParams = AdamParams = SimpleNamespace

draws = cache(make_sampler)  # Answers that share one are drawn in one go.

class ModelInput:
    from_ints = staticmethod(list)


@cache
def opened(name, revision):
    """The open model and its tokenizer. The Ministral files split words wrongly without this correction."""
    return gpu.submit(lambda: load(snapshot_download(name, revision=revision), tokenizer_config={"fix_mistral_regex": True} if "Ministral" in name else {})).result()


class Writer:
    """How a chat becomes tokens and tokens become text, as in mac.py."""
    def __init__(self, name, revision):
        self.tokenizer = opened(name, revision)[1]
        self.ends = sorted(self.tokenizer.eos_token_ids)

    def ask(self, messages):
        return gpu.submit(self.tokenizer.apply_chat_template, messages, add_generation_prompt=True, enable_thinking=False).result()

    def read(self, tokens):
        return gpu.submit(self.tokenizer.decode, [t for t in tokens if t not in self.ends]).result().strip()

    def get_stop_sequences(self):
        return self.ends


class ServiceClient:
    def __init__(self, folder, revision):
        self.folder, self.revision = folder, revision

    def create_lora_training_client(self, base_model, rank, seed):
        model = opened(base_model, self.revision)[0]
        return gpu.submit(Training, model, self.folder / "adapters", rank, seed)

    def close(self, _):  # Nothing is held here, and after a stop hosted.py does not wait for answers that are still being written.
        return SimpleNamespace(result=lambda: None)


class Training:
    """The model with its add-on. Every call gives a future, as at Tinker."""
    def __init__(self, model, folder, rank, seed):
        mx.random.seed(seed)
        self.model, self.folder, self.grads, self.adam, self.waiting = model, folder, None, None, deque()
        began = folder.parent / "start"  # As in mac.py: the add-on of the model that this training goes on from. It keeps the size it has.
        self.config = json.loads((began / "adapter_config.json").read_text()) if began.exists() else {"fine_tune_type": "lora", "num_layers": min(LAYERS, len(model.layers)), "lora_parameters": {"rank": rank, "dropout": 0.0, "scale": ALPHA / rank}}
        model.freeze()
        utils.linear_to_lora_layers(model, self.config["num_layers"], self.config["lora_parameters"])
        if began.exists():
            model.load_weights(str(began / "adapters.safetensors"), strict=False)
        # Without this a Mac with 24 GB runs out of memory. It is on only while the model learns, because it slows answering.
        self.layer = type(model.layers[0])
        self.plain = self.layer.__call__
        trainer.grad_checkpoint(model.layers[0])
        self.saving, self.layer.__call__ = self.layer.__call__, self.plain
        # See mac.py: Qwen3.5 has layers that mlx-lm trains token by token.
        gated_delta.gated_delta_ops = lambda *given: tuple(mx.fast.gated_delta_update(*given))

    def save_weights_and_get_sampling_client(self):
        """Nothing is trained while the tries run, so the model as it is now is the model itself."""
        return gpu.submit(lambda: self)

    def sample(self, prompt, num_samples, sampling_params):
        asked = Future()
        self.waiting.append((prompt, num_samples, sampling_params, asked))
        gpu.submit(self.answer)
        return asked

    def answer(self):
        """Answers all that were asked since the last time, several at once. Whoever asked later finds nothing left to do."""
        asked = []
        while self.waiting:
            asked.append(self.waiting.popleft())
        if not asked:
            return
        try:
            writes, said = BatchGenerator(self.model, completion_batch_size=TOGETHER, prefill_batch_size=TOGETHER), {}
            groups = []
            for prompt, many, how, _ in asked:
                ids = writes.insert([list(prompt) for _ in range(many)], [how.max_tokens] * many, samplers=[draws(how.temperature)] * many, stop_sequences=[StopSequences([[t] for t in how.stop])] * many)
                groups.append([SimpleNamespace(tokens=[], logprobs=[]) for _ in ids])
                said.update((id, (it, how.temperature or 1)) for id, it in zip(ids, groups[-1]))
            try:
                while some := writes.next_generated():
                    for it in some:
                        answer, heat = said[it.uid]
                        # How likely the token was in the draw that chose it.
                        drawn = it.logprobs.astype(mx.float32) / heat
                        answer.tokens.append(it.token)
                        answer.logprobs.append((drawn[it.token] - mx.logsumexp(drawn)).item())
            finally:
                writes.close()
            mx.clear_cache()
            for (*_, future), group in zip(asked, groups):
                future.set_result(SimpleNamespace(sequences=group))
        except BaseException as error:  # Otherwise whoever asked would wait for ever.
            for *_, future in asked:
                if not future.done():
                    future.set_exception(error)

    def forward_backward(self, data, loss_fn):
        return gpu.submit(self.learn, data, loss_fn)

    def learn(self, data, loss_fn):
        """A marked token becomes likelier by its mark, weighed by how much likelier it is now than when it was drawn. The changes add up until optim_step."""
        if loss_fn != "importance_sampling":
            raise ValueError(f"This Mac does not learn by {loss_fn}.")

        def loss(tokens, targets, before, marks):
            # The prompt has no marks, so only the end is turned into odds. The model still works out the table for every token.
            logits = self.model(tokens[None])[0, -len(marks):].astype(mx.float32)
            now = mx.take_along_axis(logits - mx.logsumexp(logits, axis=-1, keepdims=True), targets[:, None], axis=-1)[:, 0]
            return -(mx.exp(now - before) * marks).sum()

        step, total = nn.value_and_grad(self.model, loss), 0.0
        self.layer.__call__ = self.saving
        self.model.train()  # Qwen3.5 computes in a way that can be learned from only when it is told that it trains.
        try:
            for datum in data:
                given = {name: it.data for name, it in datum.loss_fn_inputs.items()}
                start = next((n for n, mark in enumerate(given["advantages"]) if mark), None)
                if start is None:  # A try that did as well as the mean of its group teaches nothing.
                    continue
                value, grads = step(mx.array(datum.model_input), mx.array(given["target_tokens"][start:]), mx.array(given["logprobs"][start:]), mx.array(given["advantages"][start:]))
                self.grads = grads if self.grads is None else tree_map(mx.add, self.grads, grads)
                mx.eval(value, self.grads)
                total += value.item()
                mx.clear_cache()
        finally:
            self.model.eval()
            self.layer.__call__ = self.plain
        return SimpleNamespace(metrics={"loss:sum": total})

    def optim_step(self, how):
        return gpu.submit(self.move, how)

    def move(self, how):
        if self.grads is None:
            return
        self.adam = self.adam or optim.Adam(learning_rate=how.learning_rate, betas=[how.beta1, how.beta2], eps=how.eps, bias_correction=True)
        self.adam.learning_rate = how.learning_rate
        self.adam.update(self.model, self.grads)
        mx.eval(self.model.parameters(), self.adam.state)
        self.grads = None

    def save_weights_for_sampler(self, _):
        return gpu.submit(self.keep)

    def keep(self):
        """As mlx-lm leaves an add-on."""
        self.folder.mkdir(exist_ok=True)
        (self.folder / "adapter_config.json").write_text(json.dumps(self.config))
        mx.save_safetensors(str(self.folder / "adapters.safetensors"), dict(tree_flatten(self.model.trainable_parameters())))
        return SimpleNamespace(path=str(self.folder))
