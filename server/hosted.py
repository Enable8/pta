"""Trains a model at Fireworks, Tinker or Together from this computer, and answers with one at Fireworks or Tinker. The key comes in the environment.

  hosted.py train <run folder>    reads settings.json, dataset/train.jsonl and test.jsonl; writes progress.json, metrics.jsonl, rounds.json, tests.json and, last, model.json
  hosted.py ask <run folder>      reads a prompt from stdin, prints what the model says before and after the training
  hosted.py reply <run folder>    reads what another app asks from stdin (endpoint.ts), prints what the trained model says next
  hosted.py score <run folder>    reads a list of conversations from stdin, prints what the trained model says next in each, how long it took and how many tokens it read and wrote

Fireworks and Tinker lend the GPUs, and the training loop runs here: sft on the rows' answers, or rl and opd on answers the model writes itself.
rejection_sampling lets the untrained model answer every prompt several times, keeps the good answers (kept.py), and goes on with them as sft does.
agent_rl has tasks.json in place of the rows: the model works on Harbor tasks in Docker on this computer, and learns from the tries that went better.
rl and agent_rl also train a model of this Mac (`where` is mac). Then mackit.py stands in for the host, and nothing leaves this computer.
Together takes the whole job, so a second start only goes on watching it.
"""
import json, math, os, random, signal, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from kept import Rewards, chosen

mode, folder = sys.argv[1], Path(sys.argv[2])
settings = json.loads((folder / "settings.json").read_text())
begun = settings.get("start") or {}  # The model that this training goes on from. Only its weights come along: the optimizer starts anew, because the rows, the technique and the learning rate can be others.
RANK = begun.get("rank") or 16  # The size of the add-on. It stays the same when a training goes on.
where, name, steps, batch, longest = settings["where"], settings["model"], settings["max_steps"], settings["batch_size"], settings["seq_len"]


def whole(value):
    """A number that broke, such as NaN, is no JSON. It is written as null."""
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, dict):
        return {k: whole(v) for k, v in value.items()}
    return [whole(v) for v in value] if isinstance(value, (list, tuple)) else value

def put(file, value):
    """Renamed into place, so the server never reads half a file."""
    (folder / f"{file}.tmp").write_text(json.dumps(whole(value)))
    os.replace(folder / f"{file}.tmp", folder / file)

def keep(step, **seen):
    """Every step stays in metrics.jsonl. progress.json tells only the last one."""
    with open(folder / "metrics.jsonl", "a") as file:
        file.write(json.dumps(whole({"step": step, "at": time.time(), **seen})) + "\n")


def rows(file):
    path = folder / file
    return [json.loads(line)["messages"] for line in path.read_text().splitlines()] if path.exists() else []

def stopped(*_):
    # uv passes the signal on, so it comes twice, and the second would break off the closing of the session at the host.
    signal.signal(signal.SIGTERM, lambda *_: None)
    raise SystemExit("You stopped it.")


def together():
    from together import APIConnectionError, InternalServerError, Together
    client, job = Together(), folder / "job.json"
    if not job.exists():
        file = client.files.upload(file=folder / "dataset/train.jsonl", purpose="fine-tune")
        # Without a size of its own, the job goes on with the add-on of the earlier one. With another size it would merge that one into the base model.
        order = {"training_file": file.id, "n_epochs": settings["epochs"], **({"from_checkpoint": begun["path"]} if begun else {"model": name})}
        for _ in range(60):
            price = client.fine_tuning.estimate_price(**order, training_method={"method": "sft", "train_on_inputs": "auto"}, **({} if begun else {"training_type": {"type": "Lora", "lora_r": RANK, "lora_alpha": 32}}))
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
        made = client.with_options(max_retries=0).fine_tuning.create(**order, **({} if begun else {"lora": True, "lora_r": RANK, "lora_alpha": 32}), packing=False, max_seq_length=longest, learning_rate=settings["learning_rate"], train_on_inputs="auto", suffix=folder.name[:40])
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
                return {"model": it.x_model_output_name or id, "job": id, "rank": RANK}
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


def format_of(chat):
    """The records hold answers without thoughts, so the model answers without thinking where it can."""
    from tinker_cookbook import model_info
    names = model_info.get_recommended_renderer_names(chat)
    return next((n for n in names if "disable" in n), next((n for n in names if "low" in n), names[0]))

def writer(chat, format=None):
    if where == "mac":
        import mackit
        return mackit.Writer(name, settings["revision"])
    from tinker_cookbook import renderers
    from tinker_cookbook.tokenizer_utils import get_tokenizer
    return renderers.get_renderer(format or format_of(chat), get_tokenizer(chat))

def words(renderer):
    """How a chat becomes tokens for the model, and its tokens become text again."""
    if where == "mac":
        return renderer.ask, renderer.read
    from tinker_cookbook.renderers import get_text_content
    return (lambda messages: renderer.build_generation_prompt(messages).to_ints()), (lambda tokens: get_text_content(renderer.parse_response(list(tokens))[0]).strip())

def lender():
    """The library of the host, and what opens a session there."""
    if where == "mac":
        import mackit as kit
        return kit, lambda: kit.ServiceClient(folder, settings["revision"])
    if where == "fireworks":
        from fireworks.training import sdk as kit
        return kit, lambda: kit.FiretitanServiceClient(api_key=os.environ["FIREWORKS_API_KEY"], base_url="https://api.fireworks.ai/training/v1/serverless")
    import tinker as kit
    return kit, kit.ServiceClient

def leave(service):
    """An open session keeps a place at Fireworks, and a free model allows only one."""
    if where == "fireworks":
        service.delete_training_session()
        service.close()
    else:
        service.close("errored" if sys.exc_info()[0] else "success").result()


def talk():
    """Asks the saved model. The chat is written down as in the training, so it answers as it did to the test rows."""
    from concurrent.futures import ThreadPoolExecutor
    made, given = json.loads((folder / "run.json").read_text())["made"], sys.stdin.read()
    renderer = writer(settings["chat"], made.get("format"))
    (ask, read), (kit, connect) = words(renderer), lender()
    asked = json.loads(given) if mode == "reply" else {}  # Here the instructions are in the messages already.
    system = [{"role": "system", "content": made["system"]}] if made.get("system") and not asked else []
    how = kit.SamplingParams(max_tokens=asked.get("max_tokens", settings["answer"]), temperature=asked.get("temperature", 0.0), top_p=asked.get("top_p", 1.0), stop=renderer.get_stop_sequences())

    def say(model, messages):
        start, prompt = time.monotonic(), ask([*system, *messages])
        tokens = model.sample(prompt=kit.ModelInput.from_ints(prompt), num_samples=1, sampling_params=how).result().sequences[0].tokens
        return {"said": read(tokens), "seconds": time.monotonic() - start, "read": len(prompt), "wrote": len(tokens)}

    def opened(**which):
        return service.create_sampling_client(**which, tokenizer=renderer.tokenizer) if where == "fireworks" else service.create_sampling_client(**which).result()

    service = connect()
    try:
        trained = opened(model_path=made["sampler"] if where == "fireworks" else made["name"])
        if asked:
            it = say(trained, asked["messages"])
            return {**it, "end": "length" if it["wrote"] >= asked["max_tokens"] else "stop"}
        with ThreadPoolExecutor(6) as pool:
            if mode == "score":
                return list(pool.map(lambda messages: say(trained, messages), json.loads(given)))
            untrained = opened(model_path=made["start"]) if made.get("start") else opened(base_model=name)
            before, after = pool.map(lambda model: say(model, [{"role": "user", "content": given}])["said"], [untrained, trained])
            return {"before": before, "after": after}
    except kit.TinkerError if where == "tinker" else Exception as error:  # Fireworks has no one kind for its errors.
        said = getattr(getattr(error, "response", None), "text", "") or str(error)
        if isinstance(error, kit.NotFoundError) if where == "tinker" else "not found" in said:
            sys.exit(f"{where.capitalize()} no longer has this model. Its weights were deleted there or have expired.")
        sys.exit(f"{where.capitalize()} did not answer: {' '.join(said.split())[:300]}")
    finally:
        leave(service)


def loop():
    chat = settings["chat"]  # The name at Hugging Face, which decides how a chat is written down.
    format = None if where == "mac" else begun.get("format") or format_of(chat)  # mackit.py writes a chat down as the model's own files say.
    renderer = writer(chat, format)
    technique, many, room, other = settings.get("technique") or "sft", settings.get("samples", 1), settings.get("max_tokens", 0), settings.get("teacher")
    tasks = json.loads((folder / "tasks.json").read_text()) if technique == "agent_rl" else None
    ask, read = words(renderer)

    def taught(messages):
        """What the teacher reads: its own instructions in place of the model's."""
        own = settings.get("teacher_prompt")
        return [{"role": "system", "content": own}] + [m for m in messages if m["role"] != "system"] if own else messages

    data, tests = (tasks["train"], tasks["test"]) if tasks else ([], rows("test.jsonl"))
    for n, messages in enumerate(rows("dataset/train.jsonl"), 1):
        if technique == "sft":
            tokens, weights = renderer.build_supervised_example(messages)
            row = tokens.to_ints(), [float(w) for w in weights]
            size = len(row[0])
        else:  # The model writes the answer itself. rl and rejection_sampling compare it with the one in the row, and opd asks the teacher.
            row = ask(messages[:-1]), messages[-1]["content"].strip(), ask(taught(messages[:-1]))
            size = max(len(row[0]), len(row[2])) + room
        if size > longest:  # Cutting would remove the end, and that is the answer.
            sys.exit(f"Row {n} has {size} tokens{' with the longest answer' if room else ''}, more than the limit of {longest}. Raise seq_len or leave the row out.")
        data.append(row)
    if other and writer(other["chat"]).build_generation_prompt(rows("dataset/train.jsonl")[0][:-1]).to_ints() != data[0][0]:
        sys.exit(f"{other['chat']} writes a chat down in other tokens than {chat}, so it cannot grade this model's answers token by token. Choose a teacher of the same family.")
    if not data:
        sys.exit("There is nothing to learn from.")

    def drawn():
        """The rows of each step. All have their turn before one comes again."""
        order, shuffle = [], random.Random(0)
        while len(order) < steps * batch:
            order += shuffle.sample(range(len(data)), len(data))
        return [order[n * batch:(n + 1) * batch] for n in range(steps)]

    batches, picks = drawn(), technique == "rejection_sampling"
    prompts = [] if tasks else [ask(m[:-1]) for m in tests]
    price, said, at, rounds = settings["price"], settings["answer"], settings.get("test_at"), []
    cost = (2 + len(at or [])) * sum(len(p) * price["prefill"] + said * price["sample"] for p in prompts)
    if picks:  # Nobody knows yet which answers are kept, so each is counted as the longest allowed.
        cost += sum(many * (len(row[0]) * price["prefill"] + room * price["sample"]) for row in data) + steps * batch * longest * price["train"]
    for n in [] if tasks or picks else [n for b in batches for n in b]:
        if technique == "sft":
            cost += len(data[n][0]) * price["train"]
        else:  # Every answer is asked for, trained on and, for opd, read by the teacher.
            cost += many * (len(data[n][0]) * price["prefill"] + room * price["sample"] + (len(data[n][0]) + room) * price["train"])
            cost += many * (len(data[n][2]) + room) * (other or settings)["price"]["prefill"] * (technique == "opd")
    if tasks:  # Nobody knows how long a try gets, so it is counted as the longest that the door below lets through.
        most, tried = settings["max_turns"] * (longest * price["prefill"] + room * price["sample"]), steps * batch * many
        cost = (tried + 2 * len(tests) * many) * most + tried * settings["max_turns"] * longest * price["train"]
    if cost / 1e6 > settings["most"]:
        sys.exit(f"It could cost ${cost / 1e6:.2f}, more than the ${settings['most']:.2f} you agreed to. Nothing was started.")

    kit, connect = lender()
    service, aside, sampler = connect(), None, None
    tensor = lambda values, kind: kit.TensorData(data=values, dtype=kind, shape=[len(values)])

    def datum(n):
        tokens, weights = data[n]
        weights, total = weights[1:], sum(weights[1:])
        return kit.Datum(model_input=kit.ModelInput.from_ints(tokens[:-1]), loss_fn_inputs={"target_tokens": tensor(tokens[1:], "int64"), "weights": tensor([w / total for w in weights], "float32")})

    def now(label):
        """The model as it is at this moment, to be asked. Before the first step that is the untrained model, or the one it goes on from."""
        nonlocal sampler
        if where != "fireworks":  # Nothing is kept under a name at Tinker or on this Mac.
            return client.save_weights_and_get_sampling_client().result()
        sampler = client.save_weights_for_sampler(label).result().path
        return service.create_sampling_client(model_path=sampler, tokenizer=renderer.tokenizer)

    def scored(prompt, tokens, logprobs, marks):
        """What the model wrote after a prompt, and for each of its tokens how much likelier it should become."""
        pad, whole = [0.0] * (len(prompt) - 1), prompt + tokens
        return kit.Datum(model_input=kit.ModelInput.from_ints(whole[:-1]), loss_fn_inputs={"target_tokens": tensor(whole[1:], "int64"), "logprobs": tensor(pad + logprobs, "float32"), "advantages": tensor(pad + marks, "float32")})

    rewarded = Rewards(folder, put, settings)
    desk, key = {"turns": {}}, os.urandom(16).hex()

    class Door(BaseHTTPRequestHandler):
        """Where solver.py asks the model while it works on a task. Every answer is kept by its tokens, under the try it belongs to."""
        def log_message(self, *_):
            pass

        def do_POST(self):
            body = self.rfile.read(int(self.headers.get("content-length", 0)))
            try:
                status, text = (200, self.turn(json.loads(body))) if self.headers.get("authorization") == f"Bearer {key}" else (401, "Not allowed.")
            except Exception as error:
                status, text = 500, str(error)
            text = json.dumps(text).encode()
            self.send_response(status)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(text)))
            self.end_headers()
            self.wfile.write(text)

        def turn(self, messages):
            prompt, turns = ask(messages), desk["turns"].setdefault(self.headers.get("x-trial"), [])
            if len(turns) >= settings["max_turns"] or len(prompt) + room > longest:
                return "There is no room left."  # An answer without a script ends the try, and the task is judged as it stands.
            how = kit.SamplingParams(max_tokens=room, temperature=desk["heat"], stop=renderer.get_stop_sequences())
            it = desk["model"].sample(prompt=kit.ModelInput.from_ints(prompt), num_samples=1, sampling_params=how).result().sequences[0]
            turns.append((prompt, list(it.tokens), list(it.logprobs or [])))
            return read(it.tokens)

    if tasks:
        door = ThreadingHTTPServer(("127.0.0.1", 0), Door)
        threading.Thread(target=door.serve_forever, daemon=True).start()

    def tries(some, model, times, heat, label):
        """Harbor lets solver.py work on each task several times, in Docker on this computer. No key enters Harbor or a container.
        Gives for each task the reward and the turns of every try that was judged."""
        desk.update(model=model, heat=heat, turns={})
        put("harbor.json", {
            "job_name": label, "jobs_dir": str(folder / "jobs"), "n_attempts": times, "n_concurrent_trials": 4, "quiet": True,
            "agents": [{"import_path": "solver:Solver", "kwargs": {"max_turns": settings["max_turns"]}}], "tasks": [{"path": path} for path in dict.fromkeys(t["folder"] for t in some)],
        })
        env = {"PATH": os.environ["PATH"], "HOME": os.environ["HOME"], "HARBOR_TELEMETRY": "0", "MODEL_URL": f"http://127.0.0.1:{door.server_port}/", "MODEL_KEY": key, "PYTHONPATH": str(Path(__file__).parent), "PYTHONDONTWRITEBYTECODE": "1"}
        with open(folder / "harbor.txt", "a") as said_there:
            harbor = subprocess.Popen(["harbor", "run", "-y", "-c", str(folder / "harbor.json")], env=env, stdout=said_there, stderr=said_there, start_new_session=True)
            try:
                harbor.wait()
            finally:
                if harbor.poll() is None:  # A stop is passed on once, and Harbor removes its containers before it ends.
                    signal.signal(signal.SIGTERM, signal.SIG_IGN)
                    harbor.terminate()
                    harbor.wait()
        found, broken = {}, "Harbor wrote no result."
        for file in sorted((folder / "jobs" / label).glob("*/result.json")):
            it = json.loads(file.read_text())
            reward, broke = ((it.get("verifier_result") or {}).get("rewards") or {}).get("reward"), it.get("exception_info") or {}
            # A try that ran out of time is still judged by what it left behind. One that broke otherwise says nothing about the model.
            if reward is not None and broke.get("exception_type") in (None, "AgentTimeoutError"):
                found.setdefault(os.path.realpath(it["task_id"]["path"]), []).append((reward, desk["turns"].get(it["trial_name"], [])))
            else:
                broken = str(broke.get("exception_message") or "The tests gave no reward.").strip().split("\n")[-1]
        if not found:
            sys.exit(f"No try was judged, so there is nothing to learn from. {broken[:300]}")
        return found

    def answers(model, label, step):
        if tasks:  # Each test task is tried as often as a task in a step, and the mean of the rewards is its answer.
            got = tries(tests, model, many, settings.get("temperature", 1.0), label) if tests else {}
            mine = [got.get(os.path.realpath(t["folder"])) for t in tests]
            return [f"{sum(r for r, _ in tried) / len(tried):g}" if tried else "no result" for tried in mine]
        how = kit.SamplingParams(max_tokens=said, temperature=0.0, stop=renderer.get_stop_sequences())
        asked = [model.sample(prompt=kit.ModelInput.from_ints(p), num_samples=1, sampling_params=how) for p in prompts]
        got = []
        rounds.append({"step": step, "said": got})
        for a in asked:
            got.append(read(a.result().sequences[0].tokens))
            if at is not None:  # Without test_at the answers are free text, which cannot be counted.
                put("rounds.json", rounds)
        return got

    def attempts(some, model, label):
        """The model answers each prompt several times. In rl an answer counts by how much better it did than the others to the same prompt, by the answer in the row or by graders (kept.py).
        In opd each token counts by how much likelier the teacher finds it than the model did. In agent_rl a try at a task counts as an answer in rl does."""
        if tasks:
            groups = tries([data[n] for n in some], model, many, settings.get("temperature", 1.0), label).values()
            rewards = [reward for group in groups for reward, _ in group]
            made = [scored(p, t, l, [reward - sum(r for r, _ in group) / len(group)] * len(t)) for group in groups for reward, turns in group for p, t, l in turns if t and len({r for r, _ in group}) > 1]
            print(f"{label}: rewards {' '.join(f'{r:g}' for r in rewards)}, and {len(made)} answers to learn from", flush=True)
            return made, {"reward": sum(rewards) / len(rewards)}
        how = kit.SamplingParams(max_tokens=room, temperature=settings.get("temperature", 1.0), stop=renderer.get_stop_sequences())
        asked = [model.sample(prompt=kit.ModelInput.from_ints(data[n][0]), num_samples=many, sampling_params=how) for n in some]
        made, rewards, gap, count, lengths, groups = [], [], 0.0, 0, [], []
        wrote = [[(list(a.tokens), list(a.logprobs)) for a in answer.result().sequences] for answer in asked]
        if technique == "rl":
            points = iter(rewarded.of([row[1] for row in data], [(n, read(tokens), len(tokens) < room) for n, group in zip(some, wrote) for tokens, _ in group]))
        for n, group in zip(some, wrote):
            prompt, _, lesson = data[n]
            lengths += [len(tokens) for tokens, _ in group]
            if technique == "rl":
                both = [(answer, point) for answer, point in zip(group, points) if point is not None]
                if not both:  # No grader could judge any of them.
                    continue
                group, got = zip(*both)
                rewards += got
                groups.append(sum(got) / len(got))
                # With points between 0 and 1 the same ones can differ from their own mean by a rounding error, and that teaches nothing.
                marks = [[g - groups[-1] if len(set(got)) > 1 else 0.0] * len(tokens) for g, (tokens, _) in zip(got, group)]
            else:
                graded = [teacher.compute_logprobs(kit.ModelInput.from_ints(lesson + tokens)) for tokens, _ in group]
                marks = [[t - s for t, s in zip(g.result()[len(lesson):], logprobs)] for g, (_, logprobs) in zip(graded, group)]
                gap, count = gap - sum(sum(m) for m in marks), count + sum(len(m) for m in marks)
            made += [scored(prompt, tokens, logprobs, mark) for (tokens, logprobs), mark in zip(group, marks) if any(mark)]  # Answers that all did the same teach nothing.
        seen = {"reward": sum(rewards) / len(rewards), "all_right": groups.count(1.0) / len(groups), "all_wrong": groups.count(0.0) / len(groups)} if rewards else {"loss": gap / count} if count else {}
        return made, {**seen, "tokens": sum(lengths) / len(lengths), "cut_off": sum(n >= room for n in lengths) / len(lengths)}

    def examples(model):
        """The good ones among the model's own answers to all prompts, by the tokens it wrote."""
        how, groups = kit.SamplingParams(max_tokens=room, temperature=settings.get("temperature", 1.0), stop=renderer.get_stop_sequences()), []
        for start in range(0, len(data), 16):
            put("progress.json", {"step": 0, "phase": "sampling", "done": start, "of": len(data)})
            asked = [model.sample(prompt=kit.ModelInput.from_ints(row[0]), num_samples=many, sampling_params=how) for row in data[start:start + 16]]
            groups += [[(tuple(a.tokens), read(a.tokens), len(a.tokens) < room) for a in answer.result().sequences] for answer in asked]
        kept = chosen(folder, put, settings, [row[1] for row in data], groups)
        return [(data[n][0] + list(tokens), [0.0] * len(data[n][0]) + [1.0] * len(tokens)) for n, tokens in kept]

    try:
        if where == "fireworks":
            client = service.create_lora_training_client(base_model=name, rank=RANK, seed=0, training_tier="free" if settings["free"] else "paid")
            if begun:
                client.load_state(begun["path"]).result()
        elif begun:
            try:  # The base model is named, because one model can be there in several versions with other prices.
                client = service.create_training_client_from_state(begun["path"], base_model=name).result()
            except kit.NotFoundError:
                sys.exit("Tinker no longer has the model it was to go on from. Its weights were deleted there or have expired.")
        else:
            client = service.create_lora_training_client(base_model=name, rank=RANK, seed=0).result()
        put("progress.json", {"step": 0, "phase": "before"})
        model = teacher = now("before")
        start = begun.get("path") if where == "tinker" else sampler  # Fireworks asks only what was saved for that.
        if picks:
            data, technique = examples(model), "sft"
            batches = drawn()
            put("progress.json", {"step": 0, "phase": "before"})
        if other and where == "fireworks":  # A model that is not being trained is asked over a connection of its own there.
            aside = connect()
            teacher = aside.create_sampling_client(base_model=other["model"], tokenizer=renderer.tokenizer)
        elif other:
            teacher = service.create_sampling_client(base_model=other["model"]).result()
        before = answers(model, "before", 0)
        put("progress.json", {"step": 0, "phase": "training"})
        seen = {}
        for step, some in enumerate(batches):
            rate = settings["learning_rate"] * (1 - step / steps)
            learn, seen = ([datum(n) for n in some], {}) if technique == "sft" else attempts(some, model, f"step-{step + 1}")
            if learn:
                passed, moved = client.forward_backward(learn, "cross_entropy" if technique == "sft" else "importance_sampling"), client.optim_step(kit.AdamParams(learning_rate=rate, beta1=0.9, beta2=0.95, eps=1e-8))
                loss = passed.result().metrics.get("loss:sum")
                moved.result()
                if technique == "sft":
                    seen = {} if loss is None else {"loss": loss / len(learn)}
                elif step + 1 < steps:
                    model = now(f"step-{step + 1}")
            put("progress.json", {"step": step + 1, "phase": "training", **seen})
            keep(step + 1, **seen)
            if step + 1 in (at or []):  # In rl and opd the model as it is now was fetched already.
                answers(now(f"test-{step + 1}") if technique == "sft" else model, "", step + 1)
        put("progress.json", {"step": steps, "phase": "after", **seen})  # The last step's numbers stay to be read.
        after = answers(now("after"), "after", steps)
        if where != "fireworks":
            made, session, state = client.save_weights_for_sampler("final").result().path, None, None  # At Tinker its path names the training, and another can go on from it. On this Mac it is the folder of the add-on.
        else:
            session = service.training_session_name
            with kit.FireworksClient(api_key=os.environ["FIREWORKS_API_KEY"]) as account:
                last = max((c for c in account.list_training_session_checkpoints(session) if c.get("promotable")), key=lambda c: c["createTime"])
                made = account.promote_session_checkpoint(name=last["name"], output_model_id=settings["name"], base_model=name).get("name", settings["name"])
            try:  # A training there cannot go on from the model itself. Without this the model is as good.
                state = client.save_state("state").result().path
            except Exception as error:
                state = print(f"No training can go on from it: {error}", flush=True)
    finally:
        leave(service)
        if aside:
            aside.close()
    put("tests.json", [{"prompt": m["name"] if tasks else m[-2]["content"], "right": "1" if tasks else m[-1]["content"], "before": b, "after": a} for m, b, a in zip(tests, before, after)])
    return {"model": made, "job": session, "rank": RANK, "format": format, "sampler": sampler, "state": state, **({"start": start} if begun else {})}


if __name__ == "__main__":
    if mode == "train":
        signal.signal(signal.SIGTERM, stopped)
        try:
            put("model.json", together() if where == "together" else loop())
        except SystemExit as end:
            if where != "mac":
                raise
            # Python would wait for the thread of the model, which may still download it, load it or write an answer.
            print(end.code, file=sys.stderr, flush=True)
            os._exit(1)
    else:
        print("\n" + json.dumps(talk()))
