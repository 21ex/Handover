import { canFinish, changeOf, isDecided, isUnsafe, needsDecision, plural, questionFor, summarize } from "../../../shared/compare.ts";
import { labelName, type Decision, type Inspection, type Item, type Label, type Suggestion, type When } from "../../../shared/types.ts";
import { day, list } from "../desk/format.ts";
import type { Say } from "./suggest.ts";

/* What this screen may say. Each sentence says only what somebody saw, and who said it. */

export const n = (count: number, word: string) => `${count} ${plural(count, word)}`;
export const nothingNew = "Nothing new here";
export const labelOr = (label: Label | null) => (label ? labelName(label) : nothingNew);

/* ---- The figures ---- */

export interface FigureLine {
  key: "worse" | "better" | "same" | "gaps";
  value: number;
  name: string;
  under: string;
}

/** The four figures. A zero is only printed once every item was compared, because until then it would mean "nobody looked". */
export function figuresOf(items: Item[]): FigureLine[] {
  const s = summarize(items);
  const compared = s.worse + s.better + s.same;
  const same = items.filter((i) => changeOf(i) === "same");
  const toCheck = same.filter((i) => needsDecision(i) && !isDecided(i)).length;
  const marks = same.filter((i) => i.decision?.label).length;
  const notChecked = items.filter((i) => i.moveOut.status === "not_checked").length;
  const all: FigureLine[] = [
    { key: "worse", value: s.worse, name: "got worse", under: "" },
    { key: "better", value: s.better, name: "got better", under: "" },
    { key: "same", value: s.same, name: "same rating", under: toCheck ? `${toCheck} to check` : marks ? n(marks, "new mark") : "" },
    { key: "gaps", value: s.cannotCompare, name: "can’t be compared", under: notChecked === s.cannotCompare && notChecked > 0 && compared === 0 ? "nobody saw them" : "" },
  ];
  return compared === s.total && s.total > 1 ? all : all.filter((f) => f.value > 0);
}

/** One line of progress. Items with a decision to make come first, then how far the walk is. */
export function progressOf(items: Item[]): { text: string; done: number; total: number; finished: boolean } {
  const s = summarize(items);
  if (s.entered === 0) return { text: `0 of ${n(s.total, "item")} walked`, done: 0, total: s.total, finished: false };
  if (s.toDecide > 0) return { text: `${s.decided} of ${s.toDecide} decided`, done: s.decided, total: s.toDecide, finished: s.decided === s.toDecide && s.entered === s.total };
  return { text: s.entered < s.total ? `${s.entered} of ${n(s.total, "item")} walked` : "No label to choose", done: s.entered, total: s.total, finished: false };
}

/** "4 unchanged, 1 got better, 2 can’t be compared" */
export function restLine(items: Item[]): string {
  const count = (c: ReturnType<typeof changeOf>) => items.filter((i) => changeOf(i) === c).length;
  return [
    count("same") && `${count("same")} unchanged`,
    count("better") && `${count("better")} got better`,
    count("cannot_compare") && `${count("cannot_compare")} can’t be compared`,
    count("worse") && `${count("worse")} got worse`,
  ].filter(Boolean).join(", ");
}

/* ---- When there is no item to open ---- */

export interface Whole {
  title: string;
  lines: string[];
  go: "walk" | "report";
}

/** The board when no item needs a person. Says what nobody saw first, then what couldn't be compared, then what was found. */
export function wholeBoard(inspection: Inspection): Whole {
  const { items } = inspection;
  const s = summarize(items);
  const unsafe = items.filter(isUnsafe);
  const notChecked = items.filter((i) => i.moveOut.status === "not_checked");
  const compared = s.worse + s.better + s.same;
  const danger = unsafe.length ? [`Unsafe: ${list(unsafe.slice(0, 3).map((i) => `${i.name} (${i.room})`))}${unsafe.length > 3 ? `, and ${unsafe.length - 3} more` : ""}. Get ${unsafe.length === 1 ? "this" : "these"} fixed today.`] : [];
  const go = canFinish(inspection).ok ? "report" : "walk";

  if (s.entered === 0) return { title: "Nothing walked yet", lines: ["Once someone starts the walk, each change shows up here as it’s entered.", "You can leave this page open."], go };
  if (s.entered < s.total) return {
    title: "No label to choose yet",
    lines: [...danger, `${s.total - s.entered} of ${n(s.total, "item")} ${s.total - s.entered === 1 ? "hasn’t" : "haven’t"} been walked. Each change shows up here as it’s entered.`],
    go,
  };
  if (notChecked.length === s.total) {
    const reasons = [...new Set(notChecked.map((i) => i.moveOut.notCheckedReason.trim()).filter(Boolean))];
    return {
      title: s.total === 1 ? "Nobody could check the item" : `Nobody could check any of the ${s.total} items`,
      lines: [...(reasons.length === 1 ? [`The reason given: “${reasons[0]}”.`] : []), "Go back and check them, then add ratings. Until then there is no move-out record to compare."],
      go: "walk",
    };
  }
  const unseen = notChecked.length ? [`Nobody checked ${n(notChecked.length, "item")}.`] : [];
  const gaps = s.cannotCompare - notChecked.length;
  const without = gaps > 0 ? [`${n(gaps, "item")} ${gaps === 1 ? "has" : "have"} no move-in rating, so ${gaps === 1 ? "it" : "they"} can’t be compared.`] : [];
  if (compared === 0) return { title: "No item could be compared", lines: [...danger, ...unseen, ...without, "What was written at move-out is the new starting point."], go };

  const noted = items.filter((i) => changeOf(i) === "better" && i.moveOut.note.trim()).length;
  const better = s.better > 0 ? [`${n(s.better, "item")} got better.${noted ? ` ${noted === s.better ? (noted === 1 ? "It has a note" : "Each has a note") : `${noted} of them ${noted === 1 ? "has" : "have"} a note`}, so read ${noted === 1 ? "it" : "them"} too.` : ""}`] : [];
  const written = items.filter((i) => changeOf(i) === "same" && i.moveOut.note.trim()).length;
  const same = s.same > 0 ? [`${n(s.same, "item")} kept the same rating${written ? `. AI read ${written === 1 ? "the 1 note" : `the ${written} notes`} and found what was there at move-in` : ", with no new note"}.`] : [];
  const title = compared < s.total ? "No label to choose" : s.better === 0 && written === 0 ? "Nothing changed" : "Nothing got worse";
  return { title, lines: [...danger, ...unseen, ...without, ...better, ...same], go };
}

/* ---- One item ---- */

/** What there is from move-in to compare with, in one plain line. */
export function moveInEvidence(item: Item): string {
  const { rating, note, photos } = item.moveIn;
  const has = [note.trim() && "a note", photos.length === 1 ? "a photo" : photos.length > 1 && `${photos.length} photos`].filter((x): x is string => Boolean(x));
  if (rating === null) return has.length ? `From move-in: ${list(has)}, but no rating.` : "There is no rating, note or photo from move-in.";
  return has.length ? `From move-in: ${list(["a rating", ...has])}.` : "From move-in: only a rating.";
}

/** Bits of a line, where `strong` ones are what a person did or still has to do. */
export type Bits = { text: string; strong?: boolean }[];

export interface Spot {
  /** suggested: AI's word is in the space. empty: a blank to fill. chosen: a person's word. none: no label belongs here. */
  state: "suggested" | "empty" | "chosen" | "none";
  word: string;
  /** AI's word, struck out, when a person chose another. */
  struck: string;
  who: Bits;
}

export interface Chosen {
  label: Label | null;
  suggested: Label | null;
  at: string;
  /** Chosen in this browser. The record doesn't say who decided, so anyone else is "a person". */
  mine: boolean;
  unsaved?: boolean;
}

/** The label space and the line under it: what the word is, and who put it there. */
export function spotOf(item: Item, say: Say, chosen: Chosen | null, finished = false): Spot {
  if (chosen) {
    const by = chosen.mine && !finished ? { text: "Chosen by you.", strong: true } : { text: `Chosen by a person${chosen.at ? `, ${day(chosen.at)}` : ""}.`, strong: true };
    const differs = chosen.suggested !== null && chosen.suggested !== chosen.label;
    const ai = chosen.label === null && !differs ? "It gets no label in the report."
      : chosen.suggested === null ? ""
      : differs ? `AI suggested ${labelName(chosen.suggested)}.` : "AI suggested the same.";
    return {
      state: "chosen", word: labelOr(chosen.label), struck: differs ? labelName(chosen.suggested!) : "",
      who: [by, ...(chosen.unsaved ? [{ text: "Not saved yet." }] : []), ...(ai ? [{ text: ai }] : [])],
    };
  }
  if (!needsDecision(item)) return { state: "none", word: "No label needed", struck: "", who: [] };
  if (say.state === "agree") return { state: "suggested", word: labelName(say.label), struck: "", who: [{ text: "Suggested by AI." }, { text: "Not decided yet.", strong: true }] };
  if (say.state === "waiting") return { state: "empty", word: "", struck: "", who: [{ text: "Not decided yet.", strong: true }] };
  return { state: "empty", word: "", struck: "", who: [{ text: "Not picked." }, { text: "You choose.", strong: true }] };
}

/** "Read twice. Both said Damage." Built from the two saved reads, never fixed words. Empty when nothing was saved about them. */
export function readsLine(s: Suggestion): string {
  const two = s.secondRead;
  if (!two) return s.checks.some((c) => c.name === "Second read agrees" && !c.passed) ? "Read once. The second read didn’t finish." : "";
  if (!two.agrees) return "Read twice. The answers differed.";
  const label = two.label ? labelName(two.label) : "";
  if (two.mark === "cannot_tell") return "Read twice. Neither could tell if it’s new.";
  if (two.mark === "already_there") return "Read twice. Both said it was there at move-in.";
  if (two.mark === "new") return label ? `Read twice. Both said new, and ${label}.` : "Read twice. Both said the mark is new.";
  return label ? `Read twice. Both said ${label}.` : "Read twice. Neither chose a label.";
}

/** The second label that also fits, when the suggestion has one. */
export const alsoLine = (s: Suggestion): string => (s.alternative && s.alternative !== s.label ? `Could also be ${labelName(s.alternative)}.` : "");

const SAYS = "(Normal wear|Damage|Maintenance|no label|a new mark|nothing new|can’t tell)";
const DIFFER = new RegExp(`^Two separate reads of the notes disagree\\. The first says ${SAYS}: ([\\s\\S]+?) The second says ${SAYS}(?:: ([\\s\\S]+)|\\.)$`);

/** The two answers when they differed, so each gets the same space. Null if the saved reason is worded some other way. */
export function twoAnswers(s: Suggestion): { said: string; why: string }[] | null {
  if (s.secondRead?.agrees !== false) return null;
  const m = DIFFER.exec(s.reason);
  return m ? [{ said: m[1]!, why: m[2]! }, { said: m[3]!, why: m[4] ?? "" }] : null;
}

/** What kept a label from being picked, in the words of the check that stopped it. */
export function heldBack(s: Suggestion): string {
  if (s.secondRead?.agrees === false) return "";
  return s.checks.filter((c) => !c.passed && c.detail).map((c) => c.detail).join(" ");
}

/** "Look closely" becomes "look closely", after "To be sure:". Initials such as "TV" stay as they are. */
export const lowerFirst = (text: string) => (/^\p{Lu}(?!\p{Lu})/u.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text);

/** AI's quoted words, only when they are a smaller part of the note. Marking all of it would mark nothing. */
export function quotesToMark(note: string, s: Suggestion | null, when: When): string[] {
  if (!s) return [];
  return s.evidence.filter((e) => e.when === when && e.quote.trim().length <= note.trim().length * 0.6).map((e) => e.quote);
}

/** What the last row of a photo comparison says while it is closed. Empty when there aren't two photos. */
export function photoLine(item: Item, aiOff: boolean): string {
  if (!item.moveIn.photos.length || !item.moveOut.photos.length) return "";
  const c = item.photoCheck;
  if (!c) return aiOff ? "" : "AI is comparing the photos";
  if (c.status === "failed") return "AI didn’t compare the photos";
  if (c.sameView === "no") return "AI compared the photos: different views";
  return `AI compared the photos: ${c.differences.length ? n(c.differences.length, "difference") : "no clear difference"}`;
}

/** Flip lays one date over the other, so it needs two photos that show the same view. */
export const canFlip = (item: Item) => item.moveIn.photos.length > 0 && item.moveOut.photos.length > 0 && item.photoCheck?.status === "ok" && item.photoCheck.sameView === "yes";

/** Why the empty side of a pair matters. */
export function missingPhoto(item: Item, when: When): string {
  if (when === "moveOut") return "So the photos can’t show what it looks like now.";
  return changeOf(item) === "worse" || questionFor(item) === "new_mark" ? "So the photos can’t show if this is new." : "So there is no earlier photo to compare with.";
}

/** The line about AI being off never denies suggestions that are on the screen. */
export function aiOffLine(items: Item[]): string {
  return items.some((i) => i.suggestion && i.suggestion.status !== "failed") ? "AI is off. Suggestions made earlier are still here." : "AI is off, so you choose each label yourself.";
}

/** Another device changed what a decision rested on, so the server cleared it. */
export function clearedBecause(before: { item: Item; decision: Decision }, now: Item): string {
  if (now.decision) return "";
  const was = before.item;
  const rating = was.moveIn.rating !== now.moveIn.rating || was.moveOut.rating !== now.moveOut.rating;
  const note = was.moveIn.note.trim() !== now.moveIn.note.trim() || was.moveOut.note.trim() !== now.moveOut.note.trim();
  if (!rating && !note) return `The label was cleared on another screen. It was ${labelOr(before.decision.label)}.`;
  return `The ${rating && note ? "rating and note" : rating ? "rating" : "note"} changed, so this needs a new decision. It was ${labelOr(before.decision.label)}.`;
}
