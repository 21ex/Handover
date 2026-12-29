import { isCurrent, questionFor } from "../../../shared/compare.ts";
import { labelName, type Health, type Item, type Label, type Suggestion } from "../../../shared/types.ts";

/** What the suggestion area of a card should say. Only "agree" ever picks a main button. */
export type Say =
  | { state: "none" }
  | { state: "off" }
  | { state: "waiting" }
  | { state: "failed"; why: string }
  | { state: "unsure"; s: Suggestion }
  | { state: "agree"; s: Suggestion; label: Label };

export function sayFor(item: Item, ai: Health["ai"] | null): Say {
  if (!questionFor(item)) return { state: "none" };
  const off = ai !== null && !ai.ready;
  const s = item.suggestion;
  if (!s || !isCurrent(item)) return { state: off ? "off" : "waiting" };
  if (s.status === "failed") return off ? { state: "off" } : { state: "failed", why: s.reason };
  const settled = s.status === "ok" && s.label !== null && s.secondRead?.agrees !== false && (s.kind === "label" || s.mark === "new");
  return settled ? { state: "agree", s, label: s.label! } : { state: "unsure", s };
}

const lower = (l: Label) => labelName(l).toLowerCase();

/** The suggestion as a heading, the reason, and what stopped it from picking a label. */
export function wording(say: Extract<Say, { state: "agree" | "unsure" }>): { heading: string; reason: string; held: string } {
  const { s } = say;
  if (say.state === "agree") {
    const heading = s.kind === "new_mark" ? `This mark looks new, and looks like ${lower(say.label)}.` : `This looks like ${lower(say.label)}.`;
    return { heading, reason: s.reason, held: "" };
  }
  if (s.secondRead?.agrees === false) {
    // The heading already says the two reads disagree, so the reason doesn't need to say it again.
    return { heading: "Not sure. Two reads of the notes gave different answers.", reason: s.reason.replace(/^Two separate reads of the notes disagree\.\s*/, ""), held: "" };
  }
  const heading = s.kind === "new_mark"
    ? s.mark === "new" ? "This mark looks new, but the label isn’t clear." : "The notes don’t say if this mark is new."
    : s.label && s.alternative ? `Not sure. It could be ${lower(s.label)} or ${lower(s.alternative)}.`
    : "Not sure. The notes don’t settle this one.";
  return { heading, reason: s.reason, held: s.checks.filter((c) => !c.passed && c.detail).map((c) => c.detail).join(" ") };
}
