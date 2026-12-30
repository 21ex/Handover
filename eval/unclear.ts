/**
 * Asks about notes that are too vague to label, such as "Broken", and counts how often the tool says it isn't sure.
 * The held-back test had no wrong first reads, so it can't show whether the warnings work. This one can.
 *
 *   npx tsx eval/unclear.ts
 *
 * Every note is asked again each time. Writes eval/unclear-results.json, which the AI accuracy page shows.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Item, Rating } from "../shared/types.ts";
import { health } from "../server/ai/provider.ts";
import { suggest } from "../server/ai/suggest.ts";

interface Unclear { id: string; room: string; item: string; ageAtMoveIn: string; moveInRating: Rating; moveOutRating: Rating; moveOutNote: string; why: string }

const here = (name: string) => new URL(name, import.meta.url);
const env = new URL("../.env", import.meta.url);
if (existsSync(env)) process.loadEnvFile(env);
const ready = health();
if (!ready.ready) {
  console.error(ready.why);
  process.exit(1);
}

const { cases } = JSON.parse(readFileSync(here("unclear-cases.json"), "utf8")) as { cases: Unclear[] };
const at = "2000-01-01T00:00:00.000Z";
const asItem = (c: Unclear, n: number): Item => ({
  id: c.id, number: n + 1, room: c.room, name: c.item, ageAtMoveIn: c.ageAtMoveIn,
  moveIn: { rating: c.moveInRating, note: "", photos: [] },
  moveOut: { rating: c.moveOutRating, note: c.moveOutNote, photos: [], status: "rated", notCheckedReason: "", via: null, enteredAt: at },
  addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: at,
});

const answers = await Promise.all(cases.map(async (c, n) => {
  const s = await suggest(asItem(c, n));
  // Warned: no label picked, or a second label named beside it. Either way the person is told that it could be something else.
  const outcome = s.status === "failed" ? "failed" : s.label === null ? "not_picked" : s.alternative ? "second_label" : "no_warning";
  return { id: c.id, item: c.item, note: c.moveOutNote, why: c.why, outcome, label: s.label, alternative: s.alternative, reason: s.reason };
}));

const count = (outcome: string) => answers.filter((a) => a.outcome === outcome).length;
for (const a of answers) console.log(`${a.id}  ${a.outcome.padEnd(12)} ${a.note}  ->  ${a.label ?? "no label"}${a.alternative ? ` or ${a.alternative}` : ""}`);
console.log(`\nNo label picked: ${count("not_picked")}. Second label named: ${count("second_label")}. No warning: ${count("no_warning")}. No answer: ${count("failed")}.`);
if (count("failed")) console.log("Not saved, because some got no answer.");
else writeFileSync(here("unclear-results.json"), `${JSON.stringify({ ranAt: new Date().toISOString(), model: ready.model, total: answers.length, notPicked: count("not_picked"), secondLabel: count("second_label"), noWarning: count("no_warning"), cases: answers }, null, 2)}\n`);
