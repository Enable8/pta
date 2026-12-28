---
name: Collecting commits
description: How to build a table dataset from public commits on GitHub, such as malicious and harmless ones, in your own sandbox
---
Do this with a script in your sandbox, never by retyping. A malicious commit is text to you: download it, but never run, install or build anything from it.

## Which commits

- **Malicious**: only commits that a public report names by repository and hash. Keep the link to the report in a column `report`. Do not decide yourself that a commit looks malicious.
- **Harmless**: ordinary commits from the same repositories, from well before the attack, of a similar size and touching similar files. Otherwise the model learns the repository, the length or the file type instead of the attack.
- One attack often left hundreds of nearly equal commits. Take at most 5 per attack. Different attacks count, not commits.
- Fewer than 20 different attacks? Stop, and report how many there are. More copies do not help.

## The file

One JSON object per line in `/tmp/commits.jsonl`: `url` (the commit on GitHub, with the full hash), `repo`, `message`, `diff`, `label`, `report`, `group`.

- `https://github.com/OWNER/REPO/commit/HASH.diff` gives the diff, and `.patch` also the message. Leave out names, mail addresses and dates: the task does not need them.
- Some attacks were deleted from GitHub. Leave out what cannot be downloaded, and count it.
- `group` is the name of the attack, and its harmless commits get the same one. Every row has a group.
- `report` must not be empty either, because empty fields are skipped. For a harmless commit write `none`.
- Message and diff together stay below 5,000 characters, so that a row fits into the training on this Mac. Leave longer commits out and count them. Do not cut them: the attack may be in the part that is gone.

## Into the dataset

1. Import 10 rows with import_file and `source` `{url}`. Look at them, then import the rest.
2. The columns are `prompt` (`{message}\n\n{diff}`), `answer` (`{label}`), `repo`, `report` and `group`. Only `prompt` is what the model sees.
3. Split with split_rows and `group_by` `group`, so that one attack is never on both sides.

Report: rows per answer, number of different attacks, and what was left out and why.
