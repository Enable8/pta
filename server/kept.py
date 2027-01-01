"""Rejection sampling, for mac.py and hosted.py alike: which of the answers that the model wrote to the training prompts it learns from."""
import json, sys, time


def graded(folder, put, said):
    """Groundwork asks the graders, because the logins are there (grading.ts). It finds the answers in answers.json and adds a line to grades.jsonl for each.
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
