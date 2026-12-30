import { changeOf, needsDecision } from "./compare.ts";
import { labelName, type Item, type Label } from "./types.ts";

/* What the room map marks. Plain code: a mark only repeats what a person decided, or shows that nobody has yet. */

/** "gap" can't be compared. "open" has no label yet. "fix" is rated poor or unsafe, with nothing changed since move-in. */
export type Tone = Label | "gap" | "open" | "fix";
export const TONES: { tone: Tone; name: string }[] = [
  { tone: "damage", name: "Damage" },
  { tone: "maintenance", name: "Maintenance" },
  { tone: "wear", name: "Normal wear" },
  { tone: "gap", name: "Can’t be compared" },
  { tone: "open", name: "To decide" },
  { tone: "fix", name: "Still poor" },
];
export const toneName = (tone: Tone) => TONES.find((t) => t.tone === tone)!.name;

export interface Mark {
  item: Item;
  tone: Tone;
  /** What the AI suggests, while nobody has decided. Drawn as a ring, never filled. */
  suggested: Label | null;
  unsafe: boolean;
  /** For a screen reader: "Tap, Kitchen, Maintenance". */
  says: string;
}

export function markOf(item: Item): Mark | null {
  const change = changeOf(item);
  if (change === "to_do") return null;
  const unsafe = item.moveOut.rating === 1;
  const poor = item.moveOut.rating !== null && item.moveOut.rating <= 2;
  let tone: Tone;
  let suggested: Label | null = null;
  if (change === "cannot_compare") tone = "gap";
  else if (needsDecision(item)) {
    if (item.decision) {
      if (item.decision.label === null && !poor) return null; // a person looked, and there is nothing new
      tone = item.decision.label ?? "fix";
    } else {
      tone = "open";
      suggested = item.suggestion && item.suggestion.status !== "failed" ? item.suggestion.label : null;
    }
  } else if (poor) tone = "fix";
  else return null;
  const word = tone === "open" ? (suggested ? `To decide, AI suggests ${labelName(suggested).toLowerCase()}` : "To decide") : toneName(tone);
  return { item, tone, suggested, unsafe, says: `${item.name}, ${item.room}, ${word}${unsafe ? ", unsafe" : ""}` };
}
export const marksOf = (items: Item[]): Mark[] => items.flatMap((i) => markOf(i) ?? []);
/** What a mark is called in the legend: "Damage", or "Damage?" while it is only AI's suggestion. */
export const nameOfMark = (m: Pick<Mark, "tone" | "suggested">) => (m.tone === "open" && m.suggested ? `${labelName(m.suggested)}?` : toneName(m.tone));
/** Every kind of mark there is, in the order of the legend, with how many. A suggestion is counted apart from a decision. */
export function legendOf(marks: Mark[]): { tone: Tone; suggested: Label | null; name: string; count: number }[] {
  const kinds = [...TONES.map((t) => ({ tone: t.tone, suggested: null as Label | null }))];
  kinds.splice(3, 0, ...(["damage", "maintenance", "wear"] as const).map((l) => ({ tone: "open" as Tone, suggested: l as Label | null })));
  return kinds.map((k) => ({ ...k, name: nameOfMark(k), count: marks.filter((m) => m.tone === k.tone && (m.tone === "open" ? m.suggested : null) === k.suggested).length })).filter((k) => k.count > 0);
}
export const countTones = (marks: Mark[]) => TONES.map((t) => ({ ...t, count: marks.filter((m) => m.tone === t.tone).length })).filter((t) => t.count > 0);
