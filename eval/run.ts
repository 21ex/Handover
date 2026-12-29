/**
 * Measures the suggestions on a written test set and compares them with simple rules.
 *
 *   npm run eval                          both halves
 *   npm run eval -- --split practice      one half: practice or held_back
 *   npm run eval -- --sample              the sample apartment, as a quick check
 *   npm run eval -- --limit 5             only the first few of each half (prints, doesn't save)
 *   npm run eval -- --repeat 3            ask everything several times and count how often the answer changes
 *   npm run eval -- --fresh               ask everything again, even where nothing changed since the last run
 *
 * Writes eval/results.json for the Accuracy page and eval/results.md for people.
 * An answer is kept from the last run when its case, prompts, model and effort are all the same. The report says how many were.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import ExcelJS from "exceljs";
import { questionFor } from "../shared/compare.ts";
import { labelName, type Item, type Label, type Rating, type Suggestion } from "../shared/types.ts";
import { health, usage } from "../server/ai/provider.ts";
import { EFFORT, suggestWithTrace } from "../server/ai/suggest.ts";
import { labelRules, markRules, type Mark, type PlainItem } from "./baseline.ts";

type Split = "practice" | "held_back";
interface Case {
  id: string;
  split: Split | "sample";
  kind: "label" | "new_mark";
  item: PlainItem;
  answer: string;
  alsoAccept: string[];
  why: string;
}
type Outcome = "right" | "unsure" | "wrong" | "failed";
interface CaseResult {
  id: string;
  kind: Case["kind"];
  item: string;
  answer: string;
  alsoAccept: string[];
  outcome: Outcome;
  /** What a person would see: a label or mark, or null when nothing was pre-selected. */
  shown: string | null;
  secondLabel: Label | null;
  firstRead: string | null;
  secondRead: string | null;
  firstReadRight: boolean;
  failedChecks: string[];
  reason: string;
  rules: Record<string, string>;
  /** Fingerprint of everything that led to this answer. */
  key: string;
  askedAt: string;
  /** Only with --repeat: every answer shown, in order. */
  repeats?: (string | null)[];
}
export interface Half {
  ranAt: string;
  model: string;
  provider: string;
  effort: string;
  prompts: string;
  /** Time, calls and cost cover the answers asked for in this run, not the ones kept from an earlier one. */
  seconds: number;
  calls: number;
  costUsd: number | null;
  kept: number;
  labels: {
    total: number; right: number; unsure: number; wrong: number; failed: number;
    firstReadRight: number; rightAmongAnswered: number;
    rules: { name: string; how: string; right: number }[];
  };
  marks: {
    total: number; right: number;
    newTotal: number; newFound: number; newSentToPerson: number; newMissed: number;
    oldTotal: number; oldRight: number; oldSentToPerson: number; oldCalledNew: number;
    unclearTotal: number; unclearRight: number; failed: number;
    rules: { name: string; how: string; right: number; newFound: number; oldCalledNew: number }[];
  };
  /** Wrong first reads: how many were stopped by the second read or a check, and how many reached the screen looking fine. */
  safety: { wrongFirstReads: number; caught: number; shownWrong: number; rightButHeldBack: number };
  repeat: { times: number; sameEveryTime: number; total: number } | null;
  cases: CaseResult[];
}
interface Results {
  baseline: string;
  practice: Half | null;
  held_back: Half | null;
  sample: Half | null;
}

const here = (name: string) => new URL(name, import.meta.url);
const env = new URL("../.env", import.meta.url);
if (existsSync(env)) process.loadEnvFile(env);

const { values: flags } = parseArgs({
  options: { split: { type: "string" }, repeat: { type: "string", default: "1" }, limit: { type: "string" }, sample: { type: "boolean", default: false }, fresh: { type: "boolean", default: false } },
});
const repeat = Math.max(1, Number(flags.repeat) || 1);
const limit = flags.limit ? Number(flags.limit) : Infinity;
const AT_ONCE = 6;

const sha = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 12);
const effort = process.env.AI_EFFORT?.trim() || EFFORT;
/** Fingerprint of the prompts for one question, or for both. */
const promptsFor = (name: RegExp) =>
  sha(readdirSync(here("../prompts/")).filter((f) => name.test(f)).sort().map((f) => readFileSync(here(`../prompts/${f}`), "utf8")).join("\n"));
const prompts = promptsFor(/^(label|mark)-/);
const promptsByKind = { label: promptsFor(/^label-/), new_mark: promptsFor(/^mark-/) };
const baseline = sha(readFileSync(here("baseline.ts"), "utf8"));

const ready = health();
if (!ready.ready) {
  console.error(ready.why);
  process.exit(1);
}

const wanted: (Split | "sample")[] = flags.sample ? ["sample"] : flags.split ? [flags.split as Split] : ["practice", "held_back"];
if (wanted.some((w) => !["practice", "held_back", "sample"].includes(w))) {
  console.error("--split has to be practice or held_back.");
  process.exit(1);
}

const all: Case[] = flags.sample ? await sampleCases() : (JSON.parse(readFileSync(here("cases.json"), "utf8")).cases as Case[]);
const file = here("results.json");
const results: Results = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : { baseline, practice: null, held_back: null, sample: null };
results.baseline = baseline;

for (const split of wanted) {
  const cases = all.filter((c) => c.split === split).slice(0, limit);
  console.log(`\n${split.replace("_", " ")}: ${cases.length} cases with ${ready.provider}, ${ready.model}`);
  const half = await run(cases, flags.fresh || repeat > 1 ? null : results[split]);
  results[split] = half;
  print(split, half);
}

if (limit === Infinity) {
  writeFileSync(file, `${JSON.stringify(results, null, 2)}\n`);
  writeFileSync(here("results.md"), toMarkdown(results));
  console.log("\nSaved eval/results.json and eval/results.md");
} else console.log("\nNot saved, because --limit leaves cases out.");

async function run(cases: Case[], earlier: Half | null): Promise<Half> {
  const before = { ...usage };
  const started = Date.now();
  const done: CaseResult[] = new Array(cases.length);
  let next = 0;
  let kept = 0;
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, cases.length) }, async () => {
    while (next < cases.length) {
      const at = next++;
      const c = cases[at]!;
      const same = earlier?.cases.find((e) => e.id === c.id && e.key === keyOf(c) && e.outcome !== "failed");
      if (same) kept++;
      const r = same ?? (await runOne(c));
      done[at] = r;
      console.log(`  ${r.outcome.padEnd(6)} ${r.id.padEnd(8)} ${r.item.slice(0, 34).padEnd(34)} answer ${r.answer.padEnd(13)} first ${String(r.firstRead).padEnd(13)} second ${r.secondRead}`);
    }
  }));
  // Nothing was asked, so the date, time and cost of the run that did the asking still stand.
  if (earlier && kept === cases.length) {
    console.log(`  Nothing was asked. These answers are from ${earlier.ranAt.slice(0, 16).replace("T", " ")} UTC. Add --fresh to ask again.`);
    return { ...earlier, ...tally(done, cases), cases: done };
  }
  return {
    ranAt: new Date(started).toISOString(),
    model: ready.model,
    provider: ready.provider,
    effort,
    prompts,
    kept,
    seconds: Math.round((Date.now() - started) / 1000),
    calls: usage.calls - before.calls,
    costUsd: usage.costKnown ? Math.round((usage.costUsd - before.costUsd) * 100) / 100 : null,
    ...tally(done, cases),
    repeat: repeat > 1
      ? { times: repeat, total: done.length, sameEveryTime: done.filter((r) => new Set(r.repeats).size === 1).length }
      : null,
    cases: done,
  };
}

async function runOne(c: Case): Promise<CaseResult> {
  const item = toItem(c);
  if (questionFor(item) !== c.kind) throw new Error(`Case ${c.id} says ${c.kind}, but its ratings and notes don't lead to that question.`);
  const accepted = [c.answer, ...c.alsoAccept];
  const { suggestion: s, first } = await suggestWithTrace(item);
  const shown = shownBy(s);
  const firstRead = first ? (c.kind === "label" ? first.label : first.mark) : null;
  const repeats = [shown];
  for (let i = 1; i < repeat; i++) repeats.push(shownBy((await suggestWithTrace(item)).suggestion));
  return {
    id: c.id,
    kind: c.kind,
    item: `${c.item.name}, ${c.item.room}`,
    answer: c.answer,
    alsoAccept: c.alsoAccept,
    outcome: s.status === "failed" ? "failed" : shown !== null && accepted.includes(shown) ? "right" : shown === null || shown === "cannot_tell" ? "unsure" : "wrong",
    shown,
    secondLabel: s.alternative,
    firstRead,
    secondRead: s.secondRead ? (c.kind === "label" ? s.secondRead.label : s.secondRead.mark) : null,
    firstReadRight: firstRead !== null && accepted.includes(firstRead),
    failedChecks: s.checks.filter((k) => !k.passed).map((k) => `${k.name}: ${k.detail}`),
    reason: s.reason,
    key: keyOf(c),
    askedAt: s.at,
    rules: Object.fromEntries((c.kind === "label" ? labelRules : markRules).map((r) => [r.name, r.run(c.item)])),
    ...(repeat > 1 ? { repeats } : {}),
  };
}

function keyOf(c: Case): string {
  return sha(JSON.stringify([c.kind, c.item, c.answer, c.alsoAccept, ready.model, ready.provider, effort, promptsByKind[c.kind]]));
}

function shownBy(s: Suggestion): string | null {
  return s.status === "failed" ? null : s.kind === "label" ? s.label : s.mark;
}

function tally(done: CaseResult[], cases: Case[]): Pick<Half, "labels" | "marks" | "safety"> {
  const labels = done.filter((r) => r.kind === "label");
  const marks = done.filter((r) => r.kind === "new_mark");
  const ok = (r: CaseResult, said: string | null | undefined) => said != null && [r.answer, ...r.alsoAccept].includes(said);
  const n = (list: CaseResult[], test: (r: CaseResult) => boolean) => list.filter(test).length;
  const fresh = marks.filter((r) => r.answer === "new");
  const old = marks.filter((r) => r.answer === "already_there");
  const unclear = marks.filter((r) => r.answer === "cannot_tell");
  const answered = labels.filter((r) => r.outcome === "right" || r.outcome === "wrong");
  if (done.length !== cases.length) throw new Error("Some cases have no result.");
  return {
    labels: {
      total: labels.length,
      right: n(labels, (r) => r.outcome === "right"),
      unsure: n(labels, (r) => r.outcome === "unsure"),
      wrong: n(labels, (r) => r.outcome === "wrong"),
      failed: n(labels, (r) => r.outcome === "failed"),
      firstReadRight: n(labels, (r) => r.firstReadRight),
      rightAmongAnswered: answered.length,
      rules: labelRules.map(({ name, how }) => ({ name, how, right: n(labels, (r) => ok(r, r.rules[name])) })),
    },
    marks: {
      total: marks.length,
      right: n(marks, (r) => r.outcome === "right"),
      newTotal: fresh.length,
      newFound: n(fresh, (r) => r.shown === "new"),
      newSentToPerson: n(fresh, (r) => r.shown === "cannot_tell"),
      newMissed: n(fresh, (r) => r.shown === "already_there"),
      oldTotal: old.length,
      oldRight: n(old, (r) => r.shown === "already_there"),
      oldSentToPerson: n(old, (r) => r.shown === "cannot_tell"),
      oldCalledNew: n(old, (r) => r.shown === "new"),
      unclearTotal: unclear.length,
      unclearRight: n(unclear, (r) => r.outcome === "right"),
      failed: n(marks, (r) => r.outcome === "failed"),
      rules: markRules.map(({ name, how }) => ({
        name, how,
        right: n(marks, (r) => ok(r, r.rules[name])),
        newFound: n(fresh, (r) => r.rules[name] === "new"),
        oldCalledNew: n(old, (r) => r.rules[name] === "new"),
      })),
    },
    safety: {
      wrongFirstReads: n(done, (r) => r.outcome !== "failed" && !r.firstReadRight),
      caught: n(done, (r) => !r.firstReadRight && r.outcome === "unsure"),
      shownWrong: n(done, (r) => r.outcome === "wrong"),
      rightButHeldBack: n(done, (r) => r.firstReadRight && r.outcome === "unsure"),
    },
  };
}

function toItem(c: Case): Item {
  const at = "2000-01-01T00:00:00.000Z";
  return {
    id: c.id, number: 0, room: c.item.room, name: c.item.name, ageAtMoveIn: c.item.ageAtMoveIn,
    moveIn: { rating: c.item.moveIn.rating as Rating | null, note: c.item.moveIn.note, photos: [] },
    moveOut: { rating: c.item.moveOut.rating as Rating | null, note: c.item.moveOut.note, photos: [], status: "rated", notCheckedReason: "", via: null, enteredAt: at },
    addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: at,
  };
}

/** The sample apartment. Its answers are used here to score a quick check and nowhere else in the tool. */
async function sampleCases(): Promise<Case[]> {
  const answers: Record<string, string> = {};
  for (const [answer, items] of Object.entries({
    wear: [2, 5, 13, 14, 19, 24],
    damage: [3, 4, 6, 9, 17, 20],
    maintenance: [7, 11, 15, 18, 23, 25],
    new: [16],
    already_there: [8],
  })) for (const i of items) answers[i] = answer;

  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(fileURLToPath(here("../sample/maple-court-210.xlsx")));
  const rows = (sheet: string) => {
    const out = new Map<string, Record<string, string>>();
    let head: string[] = [];
    book.getWorksheet(sheet)!.eachRow((row) => {
      const cells = (row.values as unknown[]).slice(1).map((v) => String(v ?? "").trim());
      if (cells[0] === "Item") head = cells;
      else if (head.length) out.set(cells[0]!, Object.fromEntries(head.map((h, i) => [h, cells[i] ?? ""])));
    });
    return out;
  };
  const before = rows("Move-in");
  const after = rows("Move-out");
  const rating = (r: Record<string, string>) => Number(r["Rating (1 to 5)"]) || null;
  return Object.entries(answers).map(([number, answer]) => {
    const a = before.get(number)!;
    const b = after.get(number)!;
    return {
      id: `item ${number}`, split: "sample", kind: answer === "new" || answer === "already_there" ? "new_mark" : "label",
      item: {
        name: a["What to check"]!, room: a.Room!, ageAtMoveIn: a["Age at move-in"]!,
        moveIn: { rating: rating(a), note: a.Note ?? "" }, moveOut: { rating: rating(b), note: b.Note ?? "" },
      },
      answer, alsoAccept: [], why: "",
    };
  });
}

function print(name: string, h: Half) {
  const best = Math.max(...h.labels.rules.map((r) => r.right));
  console.log(`  Labels: ${h.labels.right} of ${h.labels.total} right, ${h.labels.unsure} unsure, ${h.labels.wrong} missed, ${h.labels.failed} failed. First read alone ${h.labels.firstReadRight}. Best rule ${best}.`);
  console.log(`  Marks: ${h.marks.right} of ${h.marks.total} right. New found ${h.marks.newFound} of ${h.marks.newTotal}, missed ${h.marks.newMissed}. Old called new ${h.marks.oldCalledNew} of ${h.marks.oldTotal}.`);
  console.log(`  First reads that missed ${h.safety.wrongFirstReads}: ${h.safety.caught} caught, ${h.safety.shownWrong} shown. Right but held back ${h.safety.rightButHeldBack}.`);
  console.log(`  ${h.calls} calls, ${h.seconds} seconds, cost ${h.costUsd === null ? "unknown" : `$${h.costUsd}`}${name === "sample" ? " (sample)" : ""}`);
}

function toMarkdown(r: Results): string {
  const word = (v: string | null) =>
    v === null ? "nothing pre-selected"
    : v === "wear" || v === "damage" || v === "maintenance" ? labelName(v)
    : ({ new: "New mark", already_there: "Already there", cannot_tell: "Can’t tell" } as Record<Mark, string>)[v as Mark];
  const section = (title: string, about: string, h: Half | null): string => {
    if (!h) return `## ${title}\n\nNot run yet.\n`;
    const l = h.labels;
    const m = h.marks;
    const s = h.safety;
    const notRight = h.cases.filter((c) => c.outcome !== "right");
    const eitherWay = h.cases.filter((c) => c.outcome === "right" && c.shown !== c.answer);
    const stale = h.prompts !== prompts ? "\n\n**The prompts have changed since this half was run.**" : "";
    const lines = [
      `## ${title}`, "", about + stale, "",
      `Run ${h.ranAt.slice(0, 16).replace("T", " ")} UTC with ${h.model} (${h.provider}, ${h.effort} effort, prompts ${h.prompts}). ${h.calls} calls, ${h.seconds} seconds, ${h.costUsd === null ? "cost unknown" : `$${h.costUsd.toFixed(2)} at list price`}.${h.kept ? ` ${h.kept} of ${h.cases.length} answers were kept from an earlier run because nothing behind them had changed.` : ""}`, "",
      `### Labels for ${l.total} items that got worse`, "",
      "| | Right | Unsure | Missed | Failed |", "| --- | --- | --- | --- | --- |",
      `| **The tool** (two reads and checks) | ${l.right} | ${l.unsure} | ${l.wrong} | ${l.failed} |`,
      `| First read alone | ${l.firstReadRight} | | ${l.total - l.firstReadRight - l.failed} | ${l.failed} |`,
      ...l.rules.map((x) => `| Rule: ${x.name.toLowerCase()} | ${x.right} | 0 | ${l.total - x.right} | 0 |`), "",
      `### Marks the ratings miss, ${m.total} items`, "",
      "| | Right | New marks found | New marks missed | Old marks called new |", "| --- | --- | --- | --- | --- |",
      `| **The tool** (two reads and checks) | ${m.right} of ${m.total} | ${m.newFound} of ${m.newTotal} (${m.newSentToPerson} more sent to a person) | ${m.newMissed} | ${m.oldCalledNew} of ${m.oldTotal} (${m.oldSentToPerson} more sent to a person) |`,
      ...m.rules.map((x) => `| Rule: ${x.name.toLowerCase()} | ${x.right} of ${m.total} | ${x.newFound} of ${m.newTotal} | ${m.newTotal - x.newFound} | ${x.oldCalledNew} of ${m.oldTotal} |`),
      ...(m.unclearTotal ? ["", `${m.unclearTotal} of these can’t be settled from the notes. The tool said so for ${m.unclearRight}.`] : []), "",
      ...(eitherWay.length ? [`Counted as right because the test set accepts a second answer: ${eitherWay.map((c) => `${c.id} (expected ${word(c.answer)}, shown ${word(c.shown)})`).join(", ")}.`, ""] : []),
      "### Do the checks help?", "",
      s.wrongFirstReads === 0
        ? `The first read missed nothing here, so this part can’t show how well the second read catches a miss. ${s.rightButHeldBack} right ${s.rightButHeldBack === 1 ? "answer was" : "answers were"} held back as unsure.`
        : `The first read missed ${s.wrongFirstReads} ${s.wrongFirstReads === 1 ? "time" : "times"}. The second read or a check caught ${s.caught} of those. ${s.shownWrong} ${s.shownWrong === 1 ? "miss was" : "misses were"} shown with no warning. ${s.rightButHeldBack} right ${s.rightButHeldBack === 1 ? "answer was" : "answers were"} held back as unsure.`,
      ...(h.repeat ? ["", `Asked ${h.repeat.times} times each, ${h.repeat.sameEveryTime} of ${h.repeat.total} items got the same answer every time.`] : []), "",
      `### Everything it didn’t get right (${notRight.length})`, "",
      ...(notRight.length ? ["| Case | Item | Expected | Shown | First read | Second read | Reason shown |", "| --- | --- | --- | --- | --- | --- | --- |"] : ["None."]),
      ...notRight.map((c) => `| ${c.id} | ${c.item} | ${[c.answer, ...c.alsoAccept].map(word).join(" or ")} | ${c.outcome === "failed" ? "No answer" : word(c.shown)} | ${word(c.firstRead)} | ${word(c.secondRead)} | ${c.reason.replace(/\|/g, "/")} |`), "",
    ];
    return lines.join("\n");
  };
  return [
    "# How well the suggestions do", "",
    "Made by `npm run eval`. Don’t edit it by hand. What the numbers mean and how the test was set up is in [README.md](README.md).", "",
    section("Held-back half", "These cases were never used to change the prompts.", r.held_back),
    section("Practice half", "These cases could be looked at while the prompts were being written, so expect them to flatter the tool.", r.practice),
    section("Sample apartment", "The apartment file that comes with the tool. A quick check only: it is small, and the simple rules were written by someone who had read it.", r.sample),
  ].join("\n");
}
