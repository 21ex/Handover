# Handover

A property manager walks an empty apartment with a phone, then finishes the move-out report at a desk. Handover compares every item with its move-in record, suggests why each one got worse, and leaves every decision to the person.

## The problem

Apartments are checked at move-in and again at move-out. Comparing the two by hand is slow, and it is easy to mistake ordinary wear for damage. Ratings alone also miss things: a sink rated 4 on both dates can still have a new chip.

## What it does

The job is four steps, with the same names on every screen. The next one is always marked, and each says how much is left.

1. **Move-in record.** Press **Add an apartment** and load the Excel file, fill it in on the screen, or download a blank Excel file to fill in. Or press **Try the sample apartment**. Items appear by room, and anything with no move-in rating is pointed out. The move-out sheet in the file is never loaded: the move-out is entered during the walk. (`server/import.ts`)
2. **Walk the apartment.** On a phone, press **Same as move-in** when an item hasn't changed. When it has, pick a rating, add a note and take a photo, with the move-in photo shown first to match the view. When an item got worse and has no move-out photo yet, **Take photo** is the main button, and it can be skipped. Photos already on the phone can be used too. An item that can't be reached gets **Couldn't check** and a reason. Changes are kept on the phone until they are sent. **Before you leave** lists what is missing and what deserves a closer look. (`web/src/walk/`)
3. **Decide what changed.** Plain code compares the ratings. AI reads the notes and suggests normal wear, damage or maintenance, with its reason and the words it used. A person picks the label for every item, one at a time. (`web/src/pages/Review.tsx`)
4. **Report.** A PDF and a web page with both dates, both ratings, both notes, the photos and a room map with the number of every marked item. It shows the labels the person chose. If they changed a suggestion, the report says so. The last page is a list of what to fix before the next tenant, unsafe items first. When it is finished, **Download PDF**, **Print** and **Fix list** are on the same screen. (`server/report/`)

**Without an Excel file**, three short steps ask for the apartment, its rooms and what to check in each, with common rooms and items ready. Everything starts as "Not rated". Then each item is rated on the same kind of screen as the walk. These move-in ratings can be changed until the first move-out rating is saved. A record loaded from Excel stays as it was in the file. The report says "Move-in record entered by hand" when that is the case. (`shared/byhand.ts`, `web/src/pages/AddApartment.tsx`, `web/src/pages/MoveIn.tsx`)

**Edit details** changes the apartment, the building and the two dates until the report is finished.

The **fix list** shows the room and the problem for each job. A person chooses the trade, then prints the list, downloads it for Excel, or copies it into a message on a computer. With one trade on show, only that trade's jobs are copied.

`npm run save-report` puts the newest finished report in `report/` and checks every rating and note in it against the Excel file. (`scripts/save-report.ts`)

## On a phone and on a computer

The first screen is the apartment as a floor in 3D, with a mark on each thing that needs attention: red for damage, orange for maintenance, yellow for normal wear, grey for what can't be compared. A mark is a ring while it is only a suggestion, and filled once a person has decided. (`web/src/floor/`)

- **The floor is put together from ready-made 3D rooms.** It starts as an example, worked out from the names of the rooms. On **Floor plan**, drag a room and the others make space while it moves. It lines up with the walls near it, and rooms never cover each other, so the floor can have any outline. Tap a room to drag its walls or pick another ready-made room. The rooms show where things are, not how the real ones look, so a manager who only has a few photos needs no drawing. (`web/src/floor/layout.ts`, `web/src/pages/Layout.tsx`)
- **A drawing builds the floor by itself.** Add a picture of the floor plan and AI finds each room and copies the sizes printed on it. The code turns those into metres, works out the scale and measures the rooms that have no printed size. The 3D floor then has the same shape and proportions, with the ready-made furniture in it. Nothing is saved until a person has checked it. (`server/ai/plan.ts`, `web/src/floor/layout.ts`)
- **Every room has a size, in metres or feet.** Type it or nudge it, and the floor follows. The screen says where each size came from: set by hand, printed on the drawing, measured on the drawing, or only an estimate. Estimates never go in the report. (`shared/measure.ts`)
- **Tap a room to go in.** The camera flies into it, and its photos and items open under it.
- **The report shows the same 3D floor**, with the number of every marked item. If no browser can draw it, the report draws it flat. (`server/report/floor.ts`)
- **A mark stands on the thing its item names.** Drag it to where the problem really is.
- **On a computer there is a dashboard** beside the same pages: every apartment, what needs attention, all photos side by side, a table of every item to search, sort and download for Excel, and charts. Every chart can be read as a table. (`web/src/dash/`)
- **A QR code** opens the apartment on a phone.
- **Large letters and small screens.** It was checked down to 320 px wide, sideways, and with the letters at twice the size. Every button has a word on it.
- **Listen** reads the move-in note during the walk, and the summary on the report page, with the voice the device already has.

## Where AI is used, and why

| Job | Why code isn't enough |
| --- | --- |
| Suggest a label for an item that got worse | The same drop can be age, an accident or a failed part. Only the notes say which. |
| Spot a new mark when the rating stayed the same | The two notes have to be compared by meaning, not by matching words. |
| Point at differences between two photos | It says where to look. It never labels or rates. |
| Turn a spoken walk through a room into entries | The person checks every entry before anything is saved. |
| Suggest who does each repair | Saves sorting the list by hand. |
| Find the rooms and printed sizes on a floor plan | Every drawing looks different. The code does the sums, and a person checks the result. |

Finding changes, counting, spotting missing ratings and building the report are plain code (`shared/compare.ts`). The model is Claude Opus 5.6. Every prompt is in [`prompts/`](prompts/), one file for each job.

## How AI answers are checked

- **A second read.** Each label and each possible new mark is read twice with different instructions. The second read never sees the first answer. If they disagree, the tool shows both and doesn't pick. This happened on held-back case N13, a swollen cupboard door.
- **Checks in code.** The quoted words must be in the notes, the label must be one of the three, and wording that goes beyond the condition of the item is refused. (`server/ai/checks.ts`)
- **A person.** The report stays locked until someone has decided every change. If AI is off or fails, the tool says so and the person labels the item without a suggestion. The **AI accuracy** page in the app says whether AI is on, what is sent to it and how it did on the test notes.

## How well it does

48 made-up notes were kept back while the prompts were written, then run once.

| Held-back notes | The tool | Best simple rule |
| --- | --- | --- |
| Label for an item that got worse | 32 of 32 | 18 of 32 |
| New mark, old mark or can't tell | 16 of 16 | 8 of 16 |

- On the sample apartment, a keyword rule ties the AI: both get 18 of 18 labels, because the rule's author had read those notes. The difference shows on new ones. "Runs non stop unless you jiggle the handle" (L34) is maintenance. The word list says normal wear.
- The same AI model wrote the test notes and their answers in a separate session, so real notes may be harder.
- Every first read matched the right answer on the held-back notes, so they don't show how well the second read catches a mistake.
- One of the 16 marks counts as right through a second accepted answer (N24).
- **Vague notes, to test the warnings.** We took 8 notes from another of our team's builds that could mean more than one thing, such as "Broken". Run once, the tool warned about 5: it named a second label for 4 and picked no label for 1. It gave no warning on "Does not close properly", "Crack" and "Stuck halfway". ([`eval/unclear-results.json`](eval/unclear-results.json), run again with `npm run eval:unclear`)

How the test was made is in [`eval/README.md`](eval/README.md), the numbers are in [`eval/results.md`](eval/results.md), and every answer is in `eval/results.json`. Ask everything again with `npm run eval -- --fresh`.

## Tricky cases it handles

- **No rating on one of the dates.** Shown as "Can't be compared" with the reason and a next step. Nothing is guessed.
- **A new mark with the same rating.** The sink in the sample is 4 on both dates. With the move-in photo there, the tool suggests damage. Without it nothing proves the chip is new, so the tool doesn't choose a label. It suggests another look, and the person decides. (If the AI's advice is to ask whoever wrote the move-out note, the tool shows a fixed line instead, because that is the person reading it.)
- **An item that got better.** Counted as a change, with no label.
- **A photo made with AI.** Before a photo is made smaller, the tool reads the record inside the file. If that names AI, the photo gets the label **AI watermark found**, on screen and in the report. It is only a label: ratings, suggestions, counts and the steps never look at it. If there is no record it says only that, never that a photo is real, because a record is easy to remove. (`shared/origin.ts`)
- **An unsafe item.** Flagged during the walk and listed first in the report and the repair list.

## What doesn't work yet

- **Over plain Wi-Fi, phone browsers block some features:** the live camera overlay, the microphone button, and opening the page with no signal. The phone's own camera and the microphone on its keyboard still work, and a page that is already open keeps saving. The walk says so: "Keep this page open until you're back on Wi-Fi."
- **There is no sign-in.** Anyone on the same Wi-Fi can open the tool.
- **AI can be wrong without warning.** That is why a person decides every label.
- **Photo comparison, spoken rooms, trades and floor plans haven't been measured.** They were tried on a few examples. On six computer-made pairs the photo comparison found every change that had been put in ([`eval/photo-pairs.md`](eval/photo-pairs.md)), but those are clean pictures.
- **Most phone checks were done in a phone-sized browser window**, with the camera, keyboard and lost signal simulated.
- **It doesn't connect to property software**, such as Yardi. The **Work orders** page, opened from the fix list, is a mock-up of how the jobs could arrive there. It uses the real fix list, says it is a mock-up, and sends nothing. (`web/src/pages/Orders.tsx`)

## What is made up

The apartment, the ratings, the notes and the test notes are made up. The photos in [`sample/photos/`](sample/photos/) are real, taken by the team for this project. They show what the notes are about. There is no real Apartment 210. Sending work orders is mocked: the jobs are the inspection's own, but the page isn't connected to anything. The pictures in [`eval/photo-pairs/`](eval/photo-pairs/), used to try out the photo comparison, are computer-made in Blender. The scripts that made them are in its `source/` folder.

## Start it

You need [Node.js](https://nodejs.org) 22.12 or newer, and Google Chrome or Edge for the PDF.

```
npm install
cp .env.example .env
npm start
```

Open http://localhost:4310 and press **Try the sample apartment**, which loads `sample/maple-court-210.xlsx`. To use a phone, join the same Wi-Fi and scan the code behind Open on a phone. A narrow browser window works too.

The pictures are added by hand: move-in ones in the move-in record, move-out ones during the walk, or both on the **Photos** page, on a phone or a computer. **Add photos** at the top of the move-in record opens it. Add many files there at once. A name like `item-16-move-in.jpg` or `item-16-move-out-2.jpg` gives the item number and the date, as the names in `sample/photos/` do, and that photo is saved to its item. Any other photo is shown one at a time with "Which item is this?", and nothing is saved until a person has chosen.

For AI suggestions, put an Anthropic API key in `.env`, or set `AI_PROVIDER=claude-code` if Claude Code is installed and signed in on the computer. Without either, everything else still works. With AI on, item details, notes, spoken text and photos are sent to Anthropic.

`npm test` runs the automated tests and `npm run check` checks the types.

## Tools and components

- **AI coding tools:** Claude Code with Claude Opus 5.6 wrote the code, the prompts, the tests and the test notes.
- **AI in the tool:** Claude Opus 5.6, through the Anthropic SDK or Claude Code. The microphone button uses the browser's own speech service.
- **Packages:** React, Vite, Hono, Zod, ExcelJS, three.js, qrcode-generator and tsx (MIT); idb (ISC); Anthropic SDK and Puppeteer (Apache-2.0). For testing: Vitest (MIT), TypeScript and fake-indexeddb (Apache-2.0).
- **Fonts:** Newsreader for screen titles, big numbers and report headings, and Figtree for everything else (both OFL-1.1). Their licence is in [`THIRD-PARTY-NOTICES.txt`](THIRD-PARTY-NOTICES.txt).
- **Pictures:** the rooms on screen, in 2D and 3D, were made with Blender by the scripts in `web/src/art/source/` and `web/src/floor/source/` (GPL, which covers the program and not the pictures it makes).
