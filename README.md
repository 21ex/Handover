# TenantBuddy

Compares an apartment at move-in and move-out. A property manager records the move-out on a phone, AI suggests whether each problem is normal wear, damage or maintenance, and the manager makes the final call and gets a finished report.

## Start it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
cp .env.example .env
npm run dev
```

Open http://localhost:5173. To use a real phone, connect it to the same Wi-Fi and open the "Network" address shown in the terminal.

Suggested labels need an AI key. Create a free Gemini key in [Google AI Studio](https://aistudio.google.com) and add it to `.env` as `GEMINI_API_KEY`, then restart. Everything else works without a key.

## Use it

1. **Move-in:** load the Excel file, or press "Use apartment 210".
2. **Move-out:** go room by room and enter a rating, a note and photos.
3. **Review:** see what changed, then accept or change each suggested label.
4. **Report:** finish the report and save it.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app |
| `npm run check` | Runs the type check and tests |
| `npm run score` | Tests the AI on our 20 made-up notes |

The apartment, tenant and results are made up. The build plan is in `PLAN.md`.
