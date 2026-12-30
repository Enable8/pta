"""The agent that works on a Harbor task when a model is scored or trained. It runs on this computer, so the container needs no network and no login.

The model writes one bash script at a time and sees what it prints. MODEL_URL leads back to scores.ts, or in a training to hosted.py, which asks the model.
"""
import asyncio, json, os, re, urllib.request

from harbor.agents.base import BaseAgent

TURNS, LONGEST = 50, 10_000
RULES = """You work on a task in a Linux container. Answer with one bash script in a ```bash block. It is run, and you get its output. Every script starts in a new shell in the working directory. Work in small steps and check your result. When the task is finished, answer without a code block.

The task:

"""


def ask(messages, trial):
    """`trial` tells a training which try is asking."""
    request = urllib.request.Request(os.environ["MODEL_URL"], json.dumps(messages).encode(), {"authorization": f"Bearer {os.environ['MODEL_KEY']}", "x-trial": trial})
    with urllib.request.urlopen(request, timeout=600) as response:
        return json.loads(response.read())

def cut(text):
    return text if len(text) <= LONGEST else f"{text[:LONGEST // 2]}\n[...]\n{text[-LONGEST // 2:]}"


class Solver(BaseAgent):
    def __init__(self, *args, max_turns=TURNS, **kwargs):
        super().__init__(*args, **kwargs)
        self.turns = int(max_turns)

    @staticmethod
    def name():
        return "solver"

    def version(self):
        return "1"

    async def setup(self, environment):
        pass

    async def run(self, instruction, environment, context):
        messages = [{"role": "user", "content": RULES + instruction}]
        try:
            for _ in range(self.turns):
                said = await asyncio.to_thread(ask, messages, self.logs_dir.parent.name)
                messages.append({"role": "assistant", "content": said})
                script = re.search(r"```(?:bash|sh)\n(.*)\n```", said, re.DOTALL)
                if not script:
                    return
                try:
                    result = await environment.exec(script[1], timeout_sec=120)
                    seen = f"{result.stdout or ''}{result.stderr or ''}\n[exit code {result.return_code}]"
                except (asyncio.TimeoutError, RuntimeError) as error:
                    seen = f"[The script did not finish: {error}]"
                messages.append({"role": "user", "content": cut(seen)})
        finally:  # What was said stays with the logs of the trial.
            (self.logs_dir / "conversation.json").write_text(json.dumps(messages, indent=1))
