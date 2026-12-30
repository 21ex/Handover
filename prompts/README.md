# Prompts

Each file here is the full prompt for one job. The server reads them when it needs them, so an edit takes effect on the next request.

| File | Job |
| --- | --- |
| `label-first-read.md` | The rating fell: suggest one label, a reason, the words it rests on and what to look at next. |
| `label-second-read.md` | The same facts read again from a different angle. It is never shown the first answer. |
| `mark-first-read.md` | The rating stayed the same but there is a note: is it a new mark, an old one, or can't tell? |
| `mark-second-read.md` | The second read for that question. |
| `photo-check.md` | Compare the two photos and point at differences. No label, no rating. |
| `room-draft.md` | Turn one spoken walk through a room into entries to approve. |
| `floor-plan.md` | Find the rooms on an uploaded floor plan. A person moves or accepts every box. |
| `trades.md` | Suggest who should do each repair. |

The three label meanings are copied word for word from the inspection file. A test checks they stay the same as in `shared/types.ts`.

Code checks every answer after these prompts run. See `server/ai/checks.ts`.
