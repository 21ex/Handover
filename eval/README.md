# Testing the suggestions

This folder measures how often the suggested labels are right, and whether AI does better than a simple rule. The latest numbers are in [results.md](results.md). The Accuracy page reads the same numbers from `results.json`.

```
npm run eval                          both halves, about 145 requests
npm run eval -- --split held_back     one half: practice or held_back
npm run eval -- --sample              the sample apartment
npm run eval -- --limit 5             a quick look, not saved
npm run eval -- --repeat 3            ask everything three times and count how often the answer changes
npm run eval -- --fresh               ask again even where nothing has changed
```

It needs an Anthropic API key in `.env`, or `AI_PROVIDER=claude-code` with Claude Code signed in. An answer is kept from the last run when its case, prompts, model and effort are all the same.

## What is tested

`cases.json` has 72 made-up items, written by the same AI model the tool uses, Claude Opus 5.6, in a separate session. It had the project brief and the sample file but wasn't shown the prompts, rules or code.

- 48 items got worse and need one of the three labels.
- 24 items kept their rating but have a note. The question is whether the note describes a new mark.
- 24 of the 72 are the practice half, which could be looked at while the prompts were being written. The other 48 are the held-back half.

## The simple rules

`baseline.ts` holds three rules for labels and three for marks: word lists, the size of the drop, and new words in the note. The AI is compared with whichever rule gets the most right.

The rules and `cases.json` were committed together at 16:34 on 29 December 2026, before any scoring, and neither has changed since. The SHA-256 of the file is `4e52cf3da2729889d5ce60cc19562b86898c658b4ce42400a6df2b50c785e5f3`. Their author had read the sample apartment, so the word lists suit it. That is why the best rule gets every sample label right.

## How the prompts changed

1. The first version got 17 of 18 sample labels right. It called a part that had worn out normal wear. The prompts now say that a working part that no longer does its job is maintenance, even when it simply wore out.
2. The practice half then had one miss, a mark called new when the move-in note was blank and nothing said when it happened. The prompts now say that a blank note proves nothing either way. These two early runs weren't saved.
3. One paragraph about treating notes as data was reworded.
4. The held-back half was run once, after all of that. No prompt was changed because of it.
5. The practice half was then run again with the same final prompts, and got 24 of 24.

## What the numbers don't show

- **Real notes may be harder.** The cases were written by an AI and answered by an AI. They may share the same idea of what is obvious. A set of real inspections, labelled by property managers, would be a better test.
- **The second read is barely tested.** Every first read matched the right answer in the held-back half, so there was no miss to catch. The two reads did disagree once, on N13, a swollen cupboard door. Both said the mark was new, but one said Damage and the other Normal wear, so the tool showed both and picked neither. The tests in `tests/ai-checks.test.ts` cover this with a stand-in for the AI.
- **Labels on new marks aren't scored.** For items with the same rating, only new, already there or can't tell is checked.
- **A few requests were repeated.** 48 items need 96 requests and the held-back run made 99. A request is sent again when an answer fails a check or comes back unreadable. "First read" means the answer after that, and the results don't record which ones were repeated.
- **The test is small.** One or two items going the other way would change the result.
- **Photos, spoken rooms and trades aren't measured here.** What the photo comparison said about six computer-made pairs is in [photo-pairs.md](photo-pairs.md). Spoken rooms and trades were only tried by hand.
- **Wear against damage is a judgement.** Seven cases accept a second answer because a fair manager could defend either. Reading them again, these are open to argument too: N22 and N08 (a second mark, or the old one in other words), N09, L04 and L13. L28 accepts a second answer where similar cases L26 and L27 don't. The answers were left as first written, because the test had already been run.
