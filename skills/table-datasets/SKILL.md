---
name: Table datasets
description: How to shape a fine-tuning dataset from company records: columns, answers, balance, size and split
---
A table dataset teaches by example. One row is one case with its right answer.

## Columns

- `prompt`: exactly what the model will see in use, no more. The text has to look the same in training and in use, to the last character.
- `answer`: exactly what it should say. Keep the form the same in all rows.
- Further columns such as `category` or `date` are welcome. Training ignores them, and they help with review and splitting.

## Where the answer comes from

Best first:

1. A field that a person filled in as part of their work, such as the reason of a closed case.
2. What happened later in the same thread: the reply that solved it.
3. Worked out by you from several records. Name all of them as sources.

Leave a record out when the answer stands nowhere. A row with a guessed answer is worse than no row.

## Leaks

The answer must not stand in the prompt. Look out for tags, status lines, subjects written after the fact, and replies that are part of the same text. Ask of every field: was this known when the question came in?

## Balance and size

- Below 50 examples training is not worth it. From about 100 a 4B model gains reliably on average. Plan for 500 to 2,000 to get near a strong ready-made model. (University of Freiburg, arXiv 2612.05231, 17 narrow tasks.)
- Real records are uneven. Keep the common cases common, but look at every answer with fewer than 10 rows: drop it, merge it, or find more.
- Keep cases where the right answer is "this cannot be told from here", and count them.

## Split

Use split_rows once the rows are final. Keep 10 to 20 percent as a test. Group by customer or sender when a column has it, so that the same person is not on both sides. Never look at test rows to improve the training rows.
