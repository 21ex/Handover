# How well the suggestions do

Made by `npm run eval`. Don’t edit it by hand. What the numbers mean and how the test was set up is in [README.md](README.md).

## Held-back half

These cases were never used to change the prompts. This is the number to trust.

Run 2026-12-29 21:44 UTC with claude-opus-5-6 (claude-code, low effort, prompts 29e8e1d8e1b8). 99 calls, 79 seconds, $1.47 at list price.

### Labels for 32 items that got worse

| | Right | Unsure | Missed | Failed |
| --- | --- | --- | --- | --- |
| **The tool** (two reads and checks) | 32 | 0 | 0 | 0 |
| First read alone | 32 | | 0 | 0 |
| Rule: size of the drop | 15 | 0 | 17 | 0 |
| Rule: maintenance words, then size of the drop | 17 | 0 | 15 | 0 |
| Rule: words for all three labels, then size of the drop | 18 | 0 | 14 | 0 |

### Marks the ratings miss, 16 items

| | Right | New marks found | New marks missed | Old marks called new |
| --- | --- | --- | --- | --- |
| **The tool** (two reads and checks) | 16 of 16 | 7 of 7 (0 more sent to a person) | 0 | 1 of 6 (0 more sent to a person) |
| Rule: any note means a new mark | 8 of 16 | 7 of 7 | 0 | 6 of 6 |
| Rule: new words in the note | 8 of 16 | 7 of 7 | 0 | 6 of 6 |
| Rule: mostly new words, and phrases such as same as before | 7 of 16 | 6 of 7 | 1 | 6 of 6 |

3 of these can’t be settled from the notes. The tool said so for 3.

Counted as right because the test set accepts a second answer: N24 (expected Already there, shown New mark).

### Do the checks help?

The first read missed nothing here, so this part can’t show how well the second read catches a miss. 0 right answers were held back as unsure.

### Everything it didn’t get right (0)

None.

## Practice half

These cases could be looked at while the prompts were being written, so expect them to flatter the tool.

**The prompts have changed since this half was run.**

Run 2026-12-29 21:41 UTC with claude-opus-5-6 (claude-code, low effort, prompts f7a99743372b). 16 calls, 13 seconds, $0.26 at list price. 16 of 24 answers were kept from an earlier run because nothing behind them had changed.

### Labels for 16 items that got worse

| | Right | Unsure | Missed | Failed |
| --- | --- | --- | --- | --- |
| **The tool** (two reads and checks) | 16 | 0 | 0 | 0 |
| First read alone | 16 | | 0 | 0 |
| Rule: size of the drop | 8 | 0 | 8 | 0 |
| Rule: maintenance words, then size of the drop | 10 | 0 | 6 | 0 |
| Rule: words for all three labels, then size of the drop | 11 | 0 | 5 | 0 |

### Marks the ratings miss, 8 items

| | Right | New marks found | New marks missed | Old marks called new |
| --- | --- | --- | --- | --- |
| **The tool** (two reads and checks) | 8 of 8 | 3 of 3 (0 more sent to a person) | 0 | 0 of 4 (0 more sent to a person) |
| Rule: any note means a new mark | 3 of 8 | 3 of 3 | 0 | 4 of 4 |
| Rule: new words in the note | 3 of 8 | 3 of 3 | 0 | 4 of 4 |
| Rule: mostly new words, and phrases such as same as before | 2 of 8 | 2 of 3 | 1 | 4 of 4 |

1 of these can’t be settled from the notes. The tool said so for 1.

### Do the checks help?

The first read missed nothing here, so this part can’t show how well the second read catches a miss. 0 right answers were held back as unsure.

### Everything it didn’t get right (0)

None.

## Sample apartment

The apartment file that comes with the tool. A quick check only: it is small, and the simple rules were written by someone who had read it.

Run 2026-12-29 21:44 UTC with claude-opus-5-6 (claude-code, low effort, prompts 29e8e1d8e1b8). 40 calls, 33 seconds, $0.56 at list price.

### Labels for 18 items that got worse

| | Right | Unsure | Missed | Failed |
| --- | --- | --- | --- | --- |
| **The tool** (two reads and checks) | 18 | 0 | 0 | 0 |
| First read alone | 18 | | 0 | 0 |
| Rule: size of the drop | 12 | 0 | 6 | 0 |
| Rule: maintenance words, then size of the drop | 18 | 0 | 0 | 0 |
| Rule: words for all three labels, then size of the drop | 18 | 0 | 0 | 0 |

### Marks the ratings miss, 2 items

| | Right | New marks found | New marks missed | Old marks called new |
| --- | --- | --- | --- | --- |
| **The tool** (two reads and checks) | 2 of 2 | 1 of 1 (0 more sent to a person) | 0 | 0 of 1 (0 more sent to a person) |
| Rule: any note means a new mark | 1 of 2 | 1 of 1 | 0 | 1 of 1 |
| Rule: new words in the note | 2 of 2 | 1 of 1 | 0 | 0 of 1 |
| Rule: mostly new words, and phrases such as same as before | 2 of 2 | 1 of 1 | 0 | 0 of 1 |

### Do the checks help?

The first read missed nothing here, so this part can’t show how well the second read catches a miss. 0 right answers were held back as unsure.

### Everything it didn’t get right (0)

None.
