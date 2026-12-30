import { changeOf, needsDecision, plural, summarize } from "../../../shared/compare.ts";
import { labelName, type Decision, type Inspection, type Item, type Label, type Suggestion, type When } from "../../../shared/types.ts";
import { list } from "../desk/format.ts";
import { ratingWord } from "../ui.tsx";
import type { Say } from "./suggest.ts";

/* What this screen may say. Each sentence says only what somebody saw, and who said it. */

export const n = (count: number, word: string) => `${count} ${plural(count, word)}`;
export const nothingNew = "Nothing new here";
export const labelOr = (label: Label | null) => (label ? labelName(label) : nothingNew);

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

/* ---- The last screen ---- */

export interface End {
  title: string;
  /** Real counts first, then what nobody looked at. */
  lines: string[];
  go: "walk" | "report";
}

const few = (words: string[]) => (words.length > 2 ? `${words.slice(0, 1).join("")} and ${words.length - 1} more` : list(words));

/** What the last screen says. Only "All done" when every item was looked at, and never "nothing" for something nobody saw. */
export function endOf(inspection: Inspection): End {
  const { items } = inspection;
  const s = summarize(items);
  const unseen = items.filter((i) => i.moveOut.status === "not_checked");
  const changes = items.filter((i) => needsDecision(i) && !(i.decision && i.decision.label === null)).length;
  const compared = s.worse + s.better + s.same;
  const unsafe = s.unsafe > 0 ? `${s.unsafe} unsafe` : "";
  const counts = [changes > 0 && n(changes, "change"), !changes && s.better > 0 && `${s.better} got better`, unsafe].filter(Boolean).join(", ");
  const say = (title: string, go: End["go"], ...lines: string[]): End => ({ title, go, lines: lines.filter(Boolean) });

  if (s.entered === 0) return say("Nothing walked yet", "walk", n(s.total, "item"));
  if (s.entered < s.total) return say(`${s.total - s.entered} left to walk`, "walk", counts || "No label to choose yet");
  if (unseen.length === s.total) {
    const reasons = [...new Set(unseen.map((i) => i.moveOut.notCheckedReason.trim()).filter(Boolean))];
    return say(s.total === 1 ? "Nobody could check it" : `Nobody could check the ${s.total} items`, "walk", reasons.length === 1 ? `“${reasons[0]}”` : "");
  }
  const missed = unseen.length ? `${few(unseen.map((i) => i.name))} ${unseen.length === 1 ? "wasn’t" : "weren’t"} checked` : "";
  if (compared === 0) return say("Nothing to compare", "report", missed, unsafe, unseen.length < s.total ? "No move-in ratings" : "");
  if (missed) return say(s.toDecide ? "All decided" : "No label to choose", "report", counts, missed);
  if (s.toDecide === 0 && s.cannotCompare === 0) return say(s.better ? "Nothing got worse" : "Nothing changed", "report", counts || n(s.total, "item"));
  return say("All done", "report", counts || "No label to choose");
}

/* ---- One item ---- */

/** What there is from move-in to compare with, in one plain line. */
export function moveInEvidence(item: Item): string {
  const { rating, note, photos } = item.moveIn;
  const has = [note.trim() && "a note", photos.length === 1 ? "a photo" : photos.length > 1 && `${photos.length} photos`].filter((x): x is string => Boolean(x));
  if (rating === null) return has.length ? `From move-in: ${list(has)}, but no rating.` : "There is no rating, note or photo from move-in.";
  return has.length ? `From move-in: ${list(["a rating", ...has])}.` : "From move-in: only a rating.";
}

export interface Chosen {
  label: Label | null;
  suggested: Label | null;
  at: string;
  /** Chosen in this browser. The record doesn't say who decided, so anyone else is "a person". */
  mine: boolean;
  unsaved?: boolean;
}

/** The two ratings in words: "Excellent to Poor". */
export function ratingsLine(item: Item): string {
  const a = item.moveIn.rating, b = item.moveOut.rating;
  const now = b === null ? (item.moveOut.status === "todo" ? "not walked yet" : "not checked") : ratingWord(b);
  if (a === null) return b === null ? "Not rated" : `No move-in rating, now ${now}`;
  if (b === null) return `Was ${ratingWord(a)}, ${now}`;
  return a === b ? `Still ${now}` : `${ratingWord(a)} to ${now}`;
}

/** Why an item takes no label. Empty when it does take one. */
export function standing(item: Item): string {
  const change = changeOf(item);
  if (change === "to_do") return "Not walked yet";
  if (needsDecision(item)) return "";
  return change === "cannot_compare" ? "Can’t be compared" : change === "better" ? "Got better" : "Same as at move-in";
}

export interface AiLine {
  text: string;
  /** A second short line under the first, when a person chose something else. */
  under?: string;
  /** Gold and a star: only while AI's suggestion is waiting for a person, or is what they chose. */
  gold: boolean;
}

/** The one line about AI beside the name of the item. Null when there is nothing to say. */
export function aiLine(say: Say, chosen: Chosen | null, slow: boolean, finished = false): AiLine | null {
  const lower = (l: Label | null) => (l ? labelName(l).toLowerCase() : "nothing new");
  if (chosen) {
    const who = chosen.mine && !finished ? "You" : "A person";
    if (chosen.suggested && chosen.suggested !== chosen.label) return { text: `${who} chose ${lower(chosen.label)}.`, under: `AI suggested ${lower(chosen.suggested)}.`, gold: false };
    if (chosen.suggested) return { text: `AI suggested ${lower(chosen.suggested)}`, gold: true };
    if (say.state === "unsure") return { text: "AI wasn’t sure", gold: false };
    return chosen.mine || finished ? null : { text: `A person chose ${lower(chosen.label)}`, gold: false };
  }
  if (say.state === "agree") return { text: `AI suggests ${lower(say.label)}`, gold: true };
  if (say.state === "unsure") return { text: "AI isn’t sure", gold: false };
  if (say.state === "failed") return { text: "AI didn’t answer", gold: false };
  if (say.state === "off") return { text: "AI is off", gold: false };
  if (say.state === "waiting") return { text: slow ? "AI hasn’t answered" : "AI is reading", gold: false };
  return null;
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
