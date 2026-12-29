import type { Item, Rating } from "../../../shared/types.ts";
import { ratingWord } from "../ui.tsx";

/** "2024-09-01" or a full timestamp, as "Sep 1, 2024". A plain date never shifts by a day. */
export function day(value: string | null | undefined): string {
  if (!value) return "";
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = plain ? new Date(+plain[1]!, +plain[2]! - 1, +plain[3]!) : new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" });
}

/** "9 years" reads as an age. Anything else, such as "Painted before move-in", is shown as written. */
export function ageText(age: string): string {
  const text = age.trim();
  return /^\d+(\.\d+)?\s*(year|yr|month|week|day)s?$/i.test(text) ? `${text} old at move-in` : text;
}

export const ratingText = (r: Rating | null) => (r === null ? "Not rated" : `${r} ${ratingWord(r)}`);

/** "5 to 2", or in words when one side has no rating. */
export function fromTo(item: Item): string {
  const a = item.moveIn.rating, b = item.moveOut.rating;
  if (a === null && b === null) return "not rated";
  if (a === null) return `no move-in rating, now ${b}`;
  if (b === null) return `was ${a}, not rated now`;
  return a === b ? `still ${a}` : `${a} to ${b}`;
}

export const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

/** A thrown error as a sentence a person can act on. */
export const plainError = (e: unknown): string =>
  e instanceof Error && !(e instanceof TypeError) ? e.message : "Something went wrong. Reload the page and try again.";
