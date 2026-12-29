/**
 * One suggestion for one item. Two separate reads of the same facts, then code checks both.
 * When the reads disagree, or a check fails, nothing is pre-selected and the person decides from scratch.
 */
import { z } from "zod";
import { fingerprint, questionFor } from "../../shared/compare.ts";
import { labelName, type Item, type Label, type Suggestion } from "../../shared/types.ts";
import { checkLabel, checkQuotes, checkReason, checkWords, isQuotedFrom, offLimits, tidy, usefulNext, type Check } from "./checks.ts";
import { moveInProof, recordFor } from "./facts.ts";
import { prompt } from "./prompts.ts";
import { ask, model, type Answer, type Effort, type Part } from "./provider.ts";

type Mark = NonNullable<Suggestion["mark"]>;
const label = z.enum(["wear", "damage", "maintenance"]);
const mark = z.enum(["new", "already_there", "cannot_tell"]);
const evidence = z.array(z.object({ when: z.enum(["moveIn", "moveOut"]), quote: z.string() }));

/** The order matters: the words come first and the label after them. */
const LabelFirst = z.object({ evidence, reason: z.string(), label: label.nullable(), alternative: label.nullable(), checkNext: z.string() });
const LabelSecond = z.object({
  test: z.object({ wear: z.string(), damage: z.string(), maintenance: z.string() }),
  label: label.nullable(),
  why: z.string(),
});
const MarkFirst = z.object({ evidence, mark, reason: z.string(), label: label.nullable(), alternative: label.nullable(), checkNext: z.string() });
const MarkSecond = z.object({ before: z.string(), after: z.string(), mark, label: label.nullable(), why: z.string() });

interface FirstRead {
  evidence: Suggestion["evidence"];
  reason: string;
  label: Label | null;
  alternative: Label | null;
  mark: Mark | null;
  checkNext: string;
}
interface SecondRead {
  label: Label | null;
  mark: Mark | null;
  why: string;
}

/** Low was enough on the practice half of the test set. AI_EFFORT overrides it. */
export const EFFORT: Effort = "low";
const MARK_WORDS: Record<Mark, string> = { new: "a new mark", already_there: "nothing new", cannot_tell: "can’t tell" };

/** The suggestion, plus what the first read said before anything was checked. The test report needs both. */
export interface Traced {
  suggestion: Suggestion;
  first: { label: Label | null; mark: Mark | null } | null;
}

export async function suggestWithTrace(item: Item): Promise<Traced> {
  const kind = questionFor(item);
  const blank: Suggestion = {
    kind: kind ?? "label", status: "failed", label: null, alternative: null, mark: null, reason: "", evidence: [], checkNext: "",
    checks: [], secondRead: null, model: model(), at: new Date().toISOString(), basedOn: fingerprint(item),
  };
  // Missing ratings, better ratings without a note and items not walked yet never reach the AI.
  if (!kind) return { suggestion: { ...blank, reason: "There is nothing to suggest for this item." }, first: null };

  // Neither read sees the other's answer, so they can run at the same time.
  const [first, second] = await Promise.all([firstRead(kind, item), secondRead(kind, item)]);
  if (!first.ok) return { suggestion: { ...blank, reason: first.why, checks: first.checks }, first: null };
  const suggestion = settle({ ...blank, model: first.model }, first.read, first.checks, second, item);
  return { suggestion, first: { label: first.read.label, mark: first.read.mark } };
}

export const suggest = async (item: Item): Promise<Suggestion> => (await suggestWithTrace(item)).suggestion;

/** Puts the two reads and the checks together. It only leans towards an answer when everything lines up. */
function settle(blank: Suggestion, first: FirstRead, checked: Check[], second: Answer<SecondRead>, item: Item): Suggestion {
  const checks = [...checked];
  const answer: Suggestion = {
    ...blank,
    status: "ok",
    label: first.label,
    alternative: first.alternative,
    mark: first.mark,
    reason: first.reason,
    // A quote that isn't in the note can't be shown as one. The failed check still says what it was.
    evidence: first.evidence.filter((e) => isQuotedFrom(e.quote, item[e.when].note)),
    checkNext: first.checkNext,
    checks,
  };
  /** Nothing pre-selected. "Already there" would hide the item from the review, so it becomes "can't tell" and a person looks. */
  const undecided = (): Suggestion => ({
    ...answer, status: "unsure", label: null, alternative: null, mark: answer.mark === "already_there" ? "cannot_tell" : answer.mark,
  });

  if (!second.ok) {
    checks.push({ name: "Second read agrees", passed: false, detail: `The second read didn’t finish. ${second.why}` });
    return undecided();
  }

  const two = second.data;
  // With nothing from move-in to go by, no label is suggested, so the two reads only have to agree that the mark is new.
  const noProof = first.mark === "new" && moveInProof(item) === "none";
  const sameMark = first.mark === two.mark;
  const agrees = sameMark && (noProof || first.label === two.label);
  const says = (read: { label: Label | null; mark: Mark | null }) =>
    !sameMark ? MARK_WORDS[read.mark!] : read.label ? labelName(read.label) : "no label";
  checks.push({ name: "Second read agrees", passed: agrees, detail: agrees ? "" : `First read: ${says(first)}. Second read: ${says(two)}.` });
  answer.secondRead = { label: noProof ? null : two.label, mark: two.mark, agrees };

  if (!agrees) {
    const why = tidy(two.why);
    answer.reason = `Two separate reads of the notes disagree. The first says ${says(first)}: ${first.reason} The second says ${says(two)}${why && !offLimits(why) ? `: ${why}` : "."}`;
    if (!sameMark) answer.mark = "cannot_tell";
    return undecided();
  }
  if (noProof) {
    checks.push({ name: "Something from move-in to compare with", passed: false, detail: "There is no move-in note or photo of this item, so no label is pre-selected." });
  }
  const nothingToGoOn = first.mark === null ? first.label === null : first.mark === "cannot_tell";
  return checks.every((c) => c.passed) && !nothingToGoOn ? answer : undecided();
}

type Checked = { ok: true; read: FirstRead; checks: Check[]; model: string } | { ok: false; why: string; checks: Check[] };

/** Asks, checks, and asks once more if a check failed, saying what was wrong. */
async function firstRead(kind: Suggestion["kind"], item: Item): Promise<Checked> {
  const system = await prompt(kind === "label" ? "label-first-read" : "mark-first-read");
  let content: Part[] = recordFor(item);
  let failedBefore: string[] = [];
  for (let attempt = 1; ; attempt++) {
    const answer: Answer<FirstRead> =
      kind === "label"
        ? withMark(await ask({ system, content, schema: LabelFirst, effort: EFFORT }))
        : await ask({ system, content, schema: MarkFirst, effort: EFFORT });
    if (!answer.ok) return { ok: false, why: answer.why, checks: [] };

    const read: FirstRead = { ...answer.data, reason: tidy(answer.data.reason), checkNext: usefulNext(tidy(answer.data.checkNext)) };
    if (read.alternative === read.label || read.label === null) read.alternative = null;
    if (read.mark !== null && read.mark !== "new") read.label = read.alternative = null;

    const words = checkWords(read.reason, read.checkNext, ...read.evidence.map((e) => e.quote));
    const reason = checkReason(read.reason);
    const checks = [checkLabel(read.label, read.alternative), checkQuotes(item, read.evidence), words, reason].map((c) =>
      failedBefore.includes(c.name) ? { ...c, detail: `${c.detail} The first try didn’t pass, so it was asked again.`.trim() } : c,
    );
    const failed = checks.filter((c) => !c.passed);
    if (failed.length === 0) return { ok: true, read, checks, model: answer.model };
    if (attempt === 1) {
      failedBefore = failed.map((c) => c.name);
      content = [...content, { type: "text", text: `An earlier answer couldn’t be used. ${failed.map((c) => c.detail).join(" ")} Write a new answer that follows every rule.` }];
      continue;
    }
    // Twice is enough. Words the tool must never show, or no reason at all, mean there is no suggestion.
    if (!words.passed) return { ok: false, why: "The suggestion was held back because it talked about something this tool leaves to people. Choose the label yourself.", checks };
    if (!reason.passed) return { ok: false, why: "The suggestion came without a reason, so it was held back. Choose the label yourself.", checks };
    return { ok: true, read, checks, model: answer.model };
  }
}

const withMark = (a: Answer<z.infer<typeof LabelFirst>>): Answer<FirstRead> => (a.ok ? { ...a, data: { ...a.data, mark: null } } : a);

async function secondRead(kind: Suggestion["kind"], item: Item): Promise<Answer<SecondRead>> {
  const content = recordFor(item);
  if (kind === "label") {
    const a = await ask({ system: await prompt("label-second-read"), content, schema: LabelSecond, effort: EFFORT });
    return a.ok ? { ...a, data: { label: a.data.label, mark: null, why: a.data.why } } : a;
  }
  const a = await ask({ system: await prompt("mark-second-read"), content, schema: MarkSecond, effort: EFFORT });
  return a.ok ? { ...a, data: { label: a.data.mark === "new" ? a.data.label : null, mark: a.data.mark, why: a.data.why } } : a;
}
