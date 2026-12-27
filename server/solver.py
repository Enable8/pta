"""The agent that works on a Harbor task when a model is scored. It runs on this computer, so the container needs no network and no login.

The model writes one bash script at a time and sees what it prints. MODEL_URL leads back to scores.ts, which asks the model.
"""
import asyncio, json, os, re, urllib.request

from harbor.agents.base import BaseAgent

TURNS, LONGEST = 50, 10_000
RULES = """You work on a task in a Linux container. Answer with one bash script in a ```bash block. It is run, and you get its output. Every script starts in a new shell in the working directory. Work in small steps and check your result. When the task is finished, answer without a code block.

The task:

"""


def ask(messages):
    request = urllib.request.Request(os.environ["MODEL_URL"], json.dumps(messages).encode(), {"authorization": f"Bearer {os.environ['MODEL_KEY']}"})
    with urllib.request.urlopen(request, timeout=600) as response:
        return json.loads(response.read())

def cut(text):
    return text if len(text) <= LONGEST else f"{text[:LONGEST // 2]}\n[...]\n{text[-LONGEST // 2:]}"


class Solver(BaseAgent):
    @staticmethod
    def name():
        return "solver"

    def version(self):
        return "1"

    async def setup(self, environment):
        pass

    async def run(self, instruction, environment, context):
        messages = [{"role": "user", "content": RULES + instruction}]
        for _ in range(TURNS):
            said = await asyncio.to_thread(ask, messages)
            script = re.search(r"```(?:bash|sh)\n(.*)\n```", said, re.DOTALL)
            if not script:
                return
            try:
                result = await environment.exec(script[1], timeout_sec=120)
                seen = f"{result.stdout or ''}{result.stderr or ''}\n[exit code {result.return_code}]"
            except (asyncio.TimeoutError, RuntimeError) as error:
                seen = f"[The script did not finish: {error}]"
            messages += [{"role": "assistant", "content": said}, {"role": "user", "content": cut(seen)}]
