import { canFinish, changeOf, isDecided, needsDecision, questionFor, summarize } from "../../../shared/compare.ts";
import { labelName, type Inspection, type Item, type Label } from "../../../shared/types.ts";
import { fromTo } from "../desk/format.ts";
import { nextUndecided } from "./order.ts";
import type { Say } from "./suggest.ts";
import { n, nothingNew } from "./words.ts";

/* ---- The fourth cell: one place, one meaning at a time ---- */

export type Go =
  | { kind: "agree"; label: Label; title: string; under: string }
  | { kind: "nothing"; title: string; under: string }
  | { kind: "save-again" | "ask-again"; title: string; under: string }
  | { kind: "next"; to: "item" | "walk" | "report"; item?: Item; title: string; under: string }
  | { kind: "wait"; title: string; under: string };

export interface Now {
  inspection: Inspection;
  /** The list from top to bottom. */
  order: Item[];
  item: Item;
  say: Say;
  /** This item has a label on screen, saved or on its way. */
  chosen: boolean;
  failed: boolean;
  finished: boolean;
  aiReady: boolean;
  slow: boolean;
}

export function goFor({ inspection, order, item, say, chosen, failed, finished, aiReady, slow }: Now): Go {
  if (failed) return { kind: "save-again", title: "Not saved. Try again", under: "Your choice is still here" };
  if (finished) return onward(inspection, order[order.findIndex((i) => i.id === item.id) + 1] ?? null);
  if (chosen || !needsDecision(item)) return onward(inspection, nextUndecided(order, item.id));
  if (say.state === "agree") return { kind: "agree", label: say.label, title: `Agree: ${labelName(say.label).toLowerCase()}`, under: "Makes it your choice" };
  if (canBeNothing(item)) return { kind: "nothing", title: nothingNew, under: "The mark was there at move-in" };
  if (aiReady && (say.state === "failed" || (say.state === "waiting" && slow))) return { kind: "ask-again", title: "Ask again", under: "For a suggestion on this item" };
  return { kind: "wait", title: "Choose a label", under: "Then Next shows here" };
}

function onward(inspection: Inspection, item: Item | null): Go {
  if (item) return { kind: "next", to: "item", item, title: `Next: ${item.name}`, under: `${item.room}, ${fromTo(item)}` };
  const s = summarize(inspection.items);
  if (inspection.finishedAt || canFinish(inspection).ok) return { kind: "next", to: "report", title: "Go to the report", under: s.toDecide ? `${s.decided} of ${s.toDecide} decided` : "Every item is entered" };
  const left = s.total - s.entered;
  // The last label may still be on its way to the server, so there may be nothing left to walk either.
  return left > 0 ? { kind: "next", to: "walk", title: "Finish the walk", under: `${n(left, "item")} not walked yet` } : { kind: "wait", title: "Saving", under: "Then the report opens from here" };
}

/** A mark can turn out to be old. An item whose rating fell always needs one of the three labels. */
export const canBeNothing = (item: Item) => questionFor(item) === "new_mark" && changeOf(item) === "same";

/* ---- Presses that come too soon ---- */

export const GUARD_MS = 500;
/** After the item or the fourth cell changes, a press was meant for what was there before. */
export const tooSoon = (changedAt: number, now: number) => now - changedAt < GUARD_MS;

/* ---- Keys ---- */

/** Where the focus is. A label is only ever saved from inside the open item, and never while a control has the focus. */
export type Where = "typing" | "dialog" | "control" | "item" | "list" | "elsewhere";
export type KeyMeans = { step: 1 | -1 } | { label: Label } | { nothing: true } | { go: true } | null;

export function keyMeans(key: string, where: Where, repeat = false): KeyMeans {
  if (where === "typing" || where === "dialog") return null;
  const letter = key.length === 1 ? key.toLowerCase() : key;
  if (letter === "j" || (where === "list" && key === "ArrowDown")) return { step: 1 };
  if (letter === "k" || (where === "list" && key === "ArrowUp")) return { step: -1 };
  if (where !== "item" || repeat) return null;
  if (key === "1") return { label: "wear" };
  if (key === "2") return { label: "damage" };
  if (key === "3") return { label: "maintenance" };
  if (key === "0") return { nothing: true };
  return key === "Enter" ? { go: true } : null;
}

export function whereIs(target: Element | null): Where {
  if (!target) return "elsewhere";
  if (target.closest("dialog, [role=dialog], [role=menu], [role=listbox]")) return "dialog";
  if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false]), [role=textbox], [role=slider]")) return "typing";
  if (target.closest("[data-rv-list]")) return "list";
  if (target.closest("button, a, summary, label, [role=button], [role=radio], [role=tab]")) return "control";
  return target.closest("[data-rv-item]") ? "item" : "elsewhere";
}

/** Read out after a label is saved. */
export function savedWords(item: Item, label: Label | null | undefined, inspection: Inspection): string {
  const left = inspection.items.filter((i) => needsDecision(i) && !isDecided(i)).length;
  const what = label === undefined ? "label cleared" : label ? labelName(label) : nothingNew.toLowerCase();
  return `${item.name}: ${what}. Saved. ${left === 0 ? "Every change has a decision." : `${left} left to decide.`}`;
}
