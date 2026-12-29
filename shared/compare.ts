import type { Inspection, Item, Label } from "./types.ts";

/** Plain code decides what changed. AI never does arithmetic and never sees a missing rating as a zero. */
export type Change = "worse" | "better" | "same" | "cannot_compare" | "to_do";

export function changeOf(item: Item): Change {
  if (item.moveOut.status === "todo") return "to_do";
  const before = item.moveIn.rating;
  const after = item.moveOut.rating;
  if (before === null || after === null) return "cannot_compare";
  return after < before ? "worse" : after > before ? "better" : "same";
}

/** Same rating, but the note describes something new, or might. Ratings alone would miss these. */
export function hiddenMark(item: Item): boolean {
  if (changeOf(item) !== "same") return false;
  const s = item.suggestion;
  return s?.kind === "new_mark" && isCurrent(item) && (s.mark === "new" || s.mark === "cannot_tell");
}

export function whyNotComparable(item: Item): string {
  if (changeOf(item) !== "cannot_compare") return "";
  const inGap = item.moveIn.rating === null;
  const outGap = item.moveOut.rating === null;
  const why = [
    inGap && `No move-in rating${item.moveIn.note ? ` (“${item.moveIn.note}”)` : ""}.`,
    outGap && `No move-out rating${item.moveOut.notCheckedReason ? ` (“${item.moveOut.notCheckedReason}”)` : ""}.`,
  ].filter(Boolean);
  return why.join(" ");
}

export function nextStepForGap(item: Item): string {
  if (changeOf(item) !== "cannot_compare") return "";
  if (item.moveOut.rating === null) return "Go back and check it, then add a rating.";
  return "There is nothing to compare it with. Keep the move-out note and photos as the new starting point.";
}

export function isUnsafe(item: Item): boolean {
  return item.moveOut.rating === 1;
}

/** Which question the AI should be asked about this item, if any. */
export function questionFor(item: Item): "label" | "new_mark" | null {
  const change = changeOf(item);
  if (change === "worse") return "label";
  if (change === "same" && item.moveOut.note.trim()) return "new_mark"; // better is a change that needs no label
  return null;
}

/** The words and ratings a person decided on. If any of them change, the decision no longer stands. */
export function factsOf(item: Item): string {
  return JSON.stringify([
    item.name, item.room, item.ageAtMoveIn,
    item.moveIn.rating, item.moveIn.note.trim(),
    item.moveOut.rating, item.moveOut.note.trim(),
  ]);
}

/** What a suggestion rests on: the same facts, and whether a move-in photo exists, since that can prove a mark is new. */
export function fingerprint(item: Item): string {
  return JSON.stringify([factsOf(item), item.moveIn.photos.length > 0]);
}
export const isCurrent = (item: Item) => item.suggestion?.basedOn === fingerprint(item);

/** The rating didn't fall, there is a note, and no AI has read it (it is off, busy or failed). So a person has to. */
export function needsReading(item: Item): boolean {
  return questionFor(item) === "new_mark" && (!isCurrent(item) || item.suggestion?.status === "failed");
}

export function needsDecision(item: Item): boolean {
  const change = changeOf(item);
  if (change === "to_do" || change === "cannot_compare") return false;
  // Once a person has decided, the item stays on the list even if the AI is asked again and changes its mind.
  return change === "worse" || hiddenMark(item) || needsReading(item) || item.decision !== null;
}
export const isDecided = (item: Item) => item.decision !== null;

export interface Summary {
  total: number;
  entered: number;
  worse: number;
  better: number;
  same: number;
  hidden: number;
  cannotCompare: number;
  unsafe: number;
  toDecide: number;
  decided: number;
  byLabel: Record<Label, number>;
}

export function summarize(items: Item[]): Summary {
  const count = (test: (i: Item) => boolean) => items.filter(test).length;
  const deciding = items.filter(needsDecision);
  const labelled = (l: Label) => deciding.filter((i) => i.decision?.label === l).length;
  return {
    total: items.length,
    entered: count((i) => changeOf(i) !== "to_do"),
    worse: count((i) => changeOf(i) === "worse"),
    better: count((i) => changeOf(i) === "better"),
    same: count((i) => changeOf(i) === "same"),
    hidden: count(hiddenMark),
    cannotCompare: count((i) => changeOf(i) === "cannot_compare"),
    unsafe: count(isUnsafe),
    toDecide: deciding.length,
    decided: deciding.filter(isDecided).length,
    byLabel: { wear: labelled("wear"), damage: labelled("damage"), maintenance: labelled("maintenance") },
  };
}

/** Finished means every item was looked at or explained, and a person decided every change. */
export function canFinish(inspection: Inspection): { ok: boolean; missing: string[] } {
  const s = summarize(inspection.items);
  const missing = [
    s.entered < s.total && `${s.total - s.entered} ${plural(s.total - s.entered, "item")} not walked yet`,
    s.decided < s.toDecide && `${s.toDecide - s.decided} ${plural(s.toDecide - s.decided, "change")} without a decision`,
  ].filter((x): x is string => Boolean(x));
  return { ok: missing.length === 0, missing };
}

/** Fix before the next tenant: everything rated 1 or 2, unsafe first. The label doesn't matter here. */
export function fixList(items: Item[]): Item[] {
  const rank = (i: Item) =>
    (isUnsafe(i) ? 0 : 10) + (i.decision?.label === "maintenance" ? 0 : i.decision?.label === "damage" ? 1 : 2);
  return items
    .filter((i) => i.moveOut.rating !== null && (i.moveOut.rating <= 2 || i.decision?.label === "maintenance"))
    .sort((a, b) => rank(a) - rank(b) || a.moveOut.rating! - b.moveOut.rating! || a.number - b.number);
}

/** The AI couldn't settle this one, and there is something to look at while someone is still in the room. */
export function worthALook(item: Item): string {
  const s = item.suggestion;
  if (!s || !isCurrent(item) || item.decision || !needsDecision(item)) return "";
  if (s.status !== "unsure" && s.mark !== "new" && s.mark !== "cannot_tell") return "";
  // The person holding the phone is the one who wrote the note, so asking them gets nowhere.
  return /^(ask|check with)\b.*\bmove-out\b/i.test(s.checkNext) ? "Look at it once more, note exactly where it is and take a close photo." : s.checkNext;
}

/** Asked before leaving the apartment, while it can still be fixed. Mostly plain rules; "look" is what the AI would check. */
export function beforeYouLeave(items: Item[]): { itemId: string; ask: string; look?: string }[] {
  const out: { itemId: string; ask: string; look?: string }[] = [];
  for (const i of items) {
    const change = changeOf(i);
    const look = worthALook(i);
    if (change === "to_do") out.push({ itemId: i.id, ask: "Not checked yet" });
    else if (look && i.moveOut.photos.length === 0) out.push({ itemId: i.id, ask: "Take a closer look and a photo", look });
    else if (change === "worse" && !i.moveOut.note.trim()) out.push({ itemId: i.id, ask: "It got worse, but there’s no note saying how" });
    else if (i.moveOut.rating !== null && i.moveOut.rating <= 2 && i.moveOut.photos.length === 0)
      out.push({ itemId: i.id, ask: "Rated poor or unsafe with no photo" });
    else if (i.moveIn.photos.length > 0 && i.moveOut.photos.length === 0 && change !== "cannot_compare")
      out.push({ itemId: i.id, ask: "Has a move-in photo but no move-out photo" });
  }
  return out;
}

export function plural(n: number, word: string): string {
  return n === 1 ? word : `${word}s`;
}
