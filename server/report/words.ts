import { changeOf, hiddenMark, plural } from "../../shared/compare.ts";
import { RATINGS, type Item, type Rating } from "../../shared/types.ts";

/** What each item is in the report. Every item is exactly one of these, so the counts add up. */
export type Kind = "worse" | "mark" | "better" | "same" | "gap" | "todo";

export function kindOf(item: Item): Kind {
  const change = changeOf(item);
  if (change === "to_do") return "todo";
  if (change === "cannot_compare") return "gap";
  if (change === "worse") return "worse";
  // The rating held, but there is a new mark: a person labelled it, or in a draft the tool has pointed it out.
  if (item.decision ? item.decision.label : hiddenMark(item)) return "mark";
  return change;
}

export const ratingText = (r: Rating | null) => (r === null ? "Not rated" : `${r} ${RATINGS.find((x) => x.value === r)!.word}`);
export const count = (n: number, word: string, many = plural(2, word)) => `${n} ${n === 1 ? word : many}`;

export function list(words: string[]): string {
  if (words.length < 2) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
type Day = { y: number; m: number; d: number };

/** Reads the calendar date as written. No time zones, so September 1 never turns into August 31. */
function day(text: string): Day | null {
  const hit = /^(\d{4})-(\d{2})-(\d{2})/.exec(text.trim());
  if (!hit) return null;
  const [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? { y, m, d } : null;
}
export function dateText(text: string): string {
  const d = day(text);
  return d ? `${MONTHS[d.m - 1]} ${d.d}, ${d.y}` : text.trim() || "Date not recorded";
}
/** For moments the tool recorded (photo added, label chosen): the date on this computer's clock. */
export function localDay(iso: string): string {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
}

export function timeBetween(from: string, to: string): string {
  const a = day(from);
  const b = day(to);
  if (!a || !b) return "Not known, a date is missing";
  let months = (b.y - a.y) * 12 + b.m - a.m;
  let days = b.d - a.d;
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(b.y, b.m - 1, 0)).getUTCDate();
  }
  if (months < 0) return "Check the dates: move-out is before move-in";
  const years = Math.floor(months / 12);
  const parts = [years && count(years, "year"), months % 12 && count(months % 12, "month")].filter((p): p is string => Boolean(p));
  if (parts.length) return parts.join(", ");
  return days ? count(days, "day") : "Same day";
}

/** "9 years" reads as an age. Anything else, such as "Painted before move-in", is shown as written. */
export function ageText(age: string): string {
  const text = age.trim();
  return /^\d+(\.\d+)?\s*(year|yr|month|week|day)s?$/i.test(text) ? `${text} old at move-in` : text;
}

/** The days on which something was recorded, in order and each once. */
export const daysOf = (moments: (string | null | undefined)[]): string[] =>
  [...new Set(moments.map((m) => (m ? localDay(m) : "")).filter(Boolean))].sort().map(dateText);

/** One day, two days, or the first and the last. */
export function daysText(days: string[]): string {
  return days.length > 2 ? `${days[0]} to ${days.at(-1)}` : list(days);
}

/** Which drawing stands for a room, from the words in its name. A drawing of the kind of room, never of this one. */
const ROOM_WORDS: [RegExp, string][] = [
  [/\b(bath|bathroom|ensuite|en-suite|washroom|powder|wc|toilet|shower)/i, "bathroom"],
  [/\b(kitchen|kitchenette|pantry)/i, "kitchen"],
  [/\b(laundry|washer|utility)/i, "laundry"],
  [/\b(balcony|patio|terrace|deck|porch|yard)/i, "balcony"],
  [/\b(bed|bedroom|nursery)/i, "bedroom"],
  [/\bdining/i, "dining"],
  [/\b(office|study|den)\b/i, "office"],
  [/\b(living|family|lounge|sitting)/i, "living"],
  [/\b(entrance|entry|entryway|hall|hallway|foyer|lobby|vestibule|corridor)\b/i, "entrance"],
];
export const drawingOf = (room: string) => ROOM_WORDS.find(([words]) => words.test(room))?.[1] ?? "room";
