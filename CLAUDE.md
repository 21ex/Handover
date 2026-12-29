# TenantBuddy

An AI tool that compares an apartment at move-in and move-out. Four people are building it at the same time, each with their own AI.

**Read `PLAN.md` before writing code.** Ask which part you're building (A, B, C or D) if you haven't been told. Read all of sections 3, 6 and 8, plus your own part in section 9. Part C also needs section 7.

## Rules

- Change only the files that belong to your part. They're listed in section 5 of `PLAN.md`.
- Ask before changing `shared/types.ts`, `src/design/` or `package.json`. Part A owns them.
- Use the shared components and the variables in `src/design/tokens.css`. No new colours, fonts, button styles or UI libraries. See them all at `#/design`.
- Never fake a result. If the AI call fails, show an error and never return made-up labels.
- Never write about who pays, deposits, costs or the law.
- Never commit keys, names, schools or employers. Keys go in `.env`.
- Work on your own branch and open a pull request. Never push to `main` directly or force-push.

## Commands

- `npm run dev` starts the app at http://localhost:5173
- `npm run check` runs the type check and tests. Run it before every pull request.

## How it fits together

- `shared/compare.ts` decides what changed. Use `statusOf`, `needsDecision` and `isUrgent`, and don't repeat that logic.
- Screens get data from `useInspection()` and make changes with `run(() => api.something())`.
- The testing tools in the footer fill in the move-out and add sample labels, so you can build without waiting for other parts.
- Check your screens at 390 px and 1280 px wide before you finish.
