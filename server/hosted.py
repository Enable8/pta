"""Trains a model at Fireworks, Tinker or Together from this computer. The key comes in the environment.

  hosted.py <run folder>    reads settings.json, dataset/train.jsonl and test.jsonl; writes progress.json, tests.json and, last, model.json

Fireworks and Tinker lend the GPUs, and the training loop runs here. Together takes the whole job, so a second start only goes on watching it.
"""
import json, os, random, signal, sys, time
from pathlib import Path

folder = Path(sys.argv[1])
settings = json.loads((folder / "settings.json").read_text())
where, name, steps, batch, longest = settings["where"], settings["model"], settings["max_steps"], settings["batch_size"], settings["seq_len"]


def put(file, value):
    """Renamed into place, so the server never reads half a file."""
    (folder / f"{file}.tmp").write_text(json.dumps(value))
    os.replace(folder / f"{file}.tmp", folder / file)

def rows(file):
    path = folder / file
    return [json.loads(line)["messages"] for line in path.read_text().splitlines()] if path.exists() else []

def stopped(*_):
    raise SystemExit("You stopped it.")

signal.signal(signal.SIGTERM, stopped)


def together():
    from together import APIConnectionError, InternalServerError, Together
    client, job = Together(), folder / "job.json"
    if not job.exists():
        file = client.files.upload(file=folder / "dataset/train.jsonl", purpose="fine-tune")
        order = {"training_file": file.id, "model": name, "n_epochs": settings["epochs"]}
        for _ in range(60):
            price = client.fine_tuning.estimate_price(**order, training_method={"method": "sft", "train_on_inputs": "auto"}, training_type={"type": "Lora", "lora_r": 16, "lora_alpha": 32})
            if price.estimation_available or price.unavailable_reason != "train_file_not_validated":
                break
            time.sleep(5)
        if not price.estimation_available:
            sys.exit(f"Together AI gives no price: {price.unavailable_reason}. Nothing was started.")
        if price.allowed_to_proceed is False:
            sys.exit("Together AI does not let this account start the job. It may need credits.")
        if price.estimated_total_price is None or price.estimated_total_price > settings["most"]:
            sys.exit(f"Together AI asks ${price.estimated_total_price}, more than the ${settings['most']:.2f} you agreed to. Nothing was started.")
        # Never sent twice: a second try could be a second bill.
        # Packed rows would be so few that hardly a step is left of a small dataset.
        made = client.with_options(max_retries=0).fine_tuning.create(**order, lora=True, lora_r=16, lora_alpha=32, packing=False, max_seq_length=longest, learning_rate=settings["learning_rate"], train_on_inputs="auto", suffix=folder.name[:40])
        put("job.json", {"id": made.id})
    id = json.loads(job.read_text())["id"]
    try:
        while True:
            try:
                it = client.fine_tuning.retrieve(id=id)
            except (APIConnectionError, InternalServerError):  # The job goes on without us.
                time.sleep(30)
                continue
            if it.status == "completed":
                return it.x_model_output_name or id
            if it.status in ("error", "cancelled"):
                job.unlink()
                sys.exit(f"Together AI says {it.status}.")
            put("progress.json", {"step": 0, "phase": "training"})
            time.sleep(20)
    except SystemExit as end:
        if str(end) == "You stopped it.":
            client.fine_tuning.cancel(id=id)
            job.unlink(missing_ok=True)
        raise


def loop():
    from tinker_cookbook import model_info, renderers
    from tinker_cookbook.tokenizer_utils import get_tokenizer
    chat = settings["chat"]  # The name at Hugging Face, which decides how a chat is written down.
    names = model_info.get_recommended_renderer_names(chat)
    # The records hold answers without thoughts, so the model answers without thinking where it can.
    renderer = renderers.get_renderer(next((n for n in names if "disable" in n), next((n for n in names if "low" in n), names[0])), get_tokenizer(chat))
    data, tests = [], rows("test.jsonl")
    for n, messages in enumerate(rows("dataset/train.jsonl"), 1):
        tokens, weights = renderer.build_supervised_example(messages)
        tokens, weights = tokens.to_ints(), [float(w) for w in weights]
        if len(tokens) > longest:  # Cutting would remove the end, and that is the answer.
            sys.exit(f"Row {n} has {len(tokens)} tokens, more than the limit of {longest}. Raise seq_len or leave the row out.")
        data.append((tokens, weights))
    order, shuffle = [], random.Random(0)
    while len(order) < steps * batch:
        order += shuffle.sample(range(len(data)), len(data))
    batches = [order[n * batch:(n + 1) * batch] for n in range(steps)]
    prompts = [renderer.build_generation_prompt(m[:-1]).to_ints() for m in tests]
    price, said = settings["price"], settings["answer"]
    cost = (sum(len(data[n][0]) for b in batches for n in b) * price["train"] + 2 * sum(len(p) * price["prefill"] + said * price["sample"] for p in prompts)) / 1e6
    if cost > settings["most"]:
        sys.exit(f"It could cost ${cost:.2f}, more than the ${settings['most']:.2f} you agreed to. Nothing was started.")

    if where == "fireworks":
        from fireworks.training import sdk as kit
        service = kit.FiretitanServiceClient(api_key=os.environ["FIREWORKS_API_KEY"], base_url="https://api.fireworks.ai/training/v1/serverless")
    else:
        import tinker as kit
        service = kit.ServiceClient()

    def datum(n):
        tokens, weights = data[n]
        weights, total = weights[1:], sum(weights[1:])
        return kit.Datum(model_input=kit.ModelInput.from_ints(tokens[:-1]), loss_fn_inputs={
            "target_tokens": kit.TensorData(data=tokens[1:], dtype="int64", shape=[len(tokens) - 1]),
            "weights": kit.TensorData(data=[w / total for w in weights], dtype="float32", shape=[len(weights)])})

    def answers(label):
        """Before the first step the add-on does nothing, so this is the untrained model too."""
        path = client.save_weights_for_sampler(label).result().path
        if not prompts:
            return []
        if where == "fireworks":
            sampler = service.create_sampling_client(model_path=path, tokenizer=renderer.tokenizer)
        else:
            sampler = service.create_sampling_client(model_path=path).result()
        how = kit.SamplingParams(max_tokens=said, temperature=0.0, stop=renderer.get_stop_sequences())
        asked = [sampler.sample(prompt=kit.ModelInput.from_ints(p), num_samples=1, sampling_params=how) for p in prompts]
        return [renderers.get_text_content(renderer.parse_response(list(a.result().sequences[0].tokens))[0]).strip() for a in asked]

    try:
        if where == "fireworks":
            client = service.create_lora_training_client(base_model=name, rank=16, seed=0, training_tier="free" if settings["free"] else "paid")
        else:
            client = service.create_lora_training_client(base_model=name, rank=16, seed=0).result()
        put("progress.json", {"step": 0, "phase": "before"})
        before = answers("before")
        put("progress.json", {"step": 0, "phase": "training"})
        for step, some in enumerate(batches):
            rate = settings["learning_rate"] * (1 - step / steps)
            passed, moved = client.forward_backward([datum(n) for n in some], "cross_entropy"), client.optim_step(kit.AdamParams(learning_rate=rate, beta1=0.9, beta2=0.95, eps=1e-8))
            loss = passed.result().metrics.get("loss:sum")
            moved.result()
            put("progress.json", {"step": step + 1, "phase": "training", "loss": None if loss is None else loss / len(some)})
        put("progress.json", {"step": steps, "phase": "after"})
        after = answers("after")
        if where == "tinker":
            made = client.save_weights_for_sampler("final").result().path
        else:
            with kit.FireworksClient(api_key=os.environ["FIREWORKS_API_KEY"]) as account:
                last = max((c for c in account.list_training_session_checkpoints(service.training_session_name) if c.get("promotable")), key=lambda c: c["createTime"])
                model = account.promote_session_checkpoint(name=last["name"], output_model_id=settings["name"], base_model=name)
                made = model.get("name", settings["name"])
    finally:
        # An open session keeps a place there, and a free model allows only one.
        if where == "fireworks":
            service.delete_training_session()
            service.close()
        else:
            service.close("errored" if sys.exc_info()[0] else "success").result()
    put("tests.json", [{"prompt": m[-2]["content"], "right": m[-1]["content"], "before": b, "after": a} for m, b, a in zip(tests, before, after)])
    return made


if __name__ == "__main__":
    put("model.json", {"model": together() if where == "together" else loop()})
