"""What the model's own answers to the training prompts are worth, for mac.py and hosted.py alike: which ones a rejection sampling learns from, and the reward of each in rl."""
import json, re, sys, time


def plain(text):
    """As plain in datasets.ts, which counts the right answers of a test: case, quotes and a full stop at the end do not matter."""
    return re.sub(r"""^["'`*\s]+|["'`*.\s]+$""", "", text.strip().lower())

class Rewards:
    """The reward of every answer in rl. Without graders it is 1 for the answer in the row and else 0, with graders their points.
    None stands for an answer that no grader could judge. With graders an answer that is empty or was cut off gets 0, and they are not asked."""
    def __init__(self, folder, put, settings):
        self.folder, self.put, self.graders, self.told = folder, put, settings.get("graders"), []

    def of(self, rights, answers):
        """`answers` has for each its row, its text, and whether the model came to its end."""
        if not self.graders:
            return [float(plain(text) == plain(rights[row])) for row, text, _ in answers]
        # The same answer to the same prompt is graded once in a step.
        new = list(dict.fromkeys((row, text) for row, text, ended in answers if ended and text))
        if not new:
            return [0.0] * len(answers)
        before = len(self.told)
        self.told += [{"row": row, "said": text} for row, text in new]
        points = dict(zip(new, graded(self.folder, self.put, self.told, False)[before:]))
        return [points[row, text] if ended and text else 0.0 for row, text, ended in answers]


def graded(folder, put, said, tells=True):
    """PTA asks the graders, because the logins are there (grading.ts). It finds the answers in answers.json and adds a line to grades.jsonl for each.
    When it is closed meanwhile, this waits until it is back. None stands for an answer that no grader could judge."""
    put("answers.json", said)
    grades, before = folder / "grades.jsonl", None
    while True:
        text = grades.read_text() if grades.exists() else ""
        got = [json.loads(line) for line in text[:text.rfind("\n") + 1].split("\n") if line]
        broken = next((it["error"] for it in got if "error" in it), None)
        if broken:
            sys.exit(f"The answers could not be graded: {' '.join(broken.split())}")
        if len(got) != before:  # Every write is news to whoever follows the training.
            before = len(got)
            if tells:
                put("progress.json", {"step": 0, "phase": "grading", "done": before, "of": len(said)})
        if before >= len(said):
            return [it["score"] for it in got]
        time.sleep(1)

def chosen(folder, put, settings, rights, groups):
    """`groups` has for each prompt its answers: what is learned from one, its text, and whether the model came to its end.
    An answer that was cut off would teach the model never to end, and an exact copy teaches nothing new. All others that are good are kept."""
    fresh, good = {}, {}
    for row, group in enumerate(groups):
        for what, text, ended in group:
            if ended and text:
                fresh[row, what] = text
    if settings.get("graders"):
        scores = graded(folder, put, [{"row": row, "said": text} for (row, _), text in fresh.items()]) if fresh else []
        good = {key: score is not None and score >= settings["threshold"] for key, score in zip(fresh, scores)}
    else:
        scores, good = [], {(row, what): text == rights[row] for (row, what), text in fresh.items()}
    kept, every = [key for key in fresh if good[key]], [(row, what, ended) for row, group in enumerate(groups) for what, _, ended in group]
    put("kept.json", {
        "asked": len(every), "passed": sum(ended and good.get((row, what), False) for row, what, ended in every), "kept": len(kept),
        "prompts": len(groups), "solved": len({row for row, _ in kept}), "cut_off": sum(not ended for *_, ended in every), "ungraded": sum(score is None for score in scores),
    })
    if not kept:
        sys.exit(f"None of the {len(every)} answers was good enough, so there is nothing to learn from and nothing was trained. {sum(not ended for *_, ended in every)} were cut off at {settings['max_tokens']} tokens.")
    return kept
