/** How old things were at move-out. Plain code, no AI. */

const PLAIN_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Whole months between two dates such as 2024-09-01. Null when either isn't a date or they are the wrong way round. */
export function monthsBetween(from: string, to: string): number | null {
  const a = PLAIN_DATE.exec(from), b = PLAIN_DATE.exec(to);
  if (!a || !b) return null;
  const months = (+b[1]! - +a[1]!) * 12 + (+b[2]! - +a[2]!) - (+b[3]! < +a[3]! ? 1 : 0);
  return months >= 0 ? months : null;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
export function monthsInWords(months: number): string {
  const years = Math.floor(months / 12), rest = months % 12;
  if (!years) return count(rest, "month");
  return rest ? `${count(years, "year")} ${count(rest, "month")}` : count(years, "year");
}

/** "2 years" at move-in and 2 years 3 months of living there make "About 4 years 3 months old". Empty when it can't be worked out. */
export function ageAtMoveOut(ageAtMoveIn: string, moveIn: string, moveOut: string): string {
  const lived = monthsBetween(moveIn, moveOut);
  const age = /^(\d+(?:\.\d+)?)\s*(year|yr|month)s?$/i.exec(ageAtMoveIn.trim());
  if (lived === null || !age) return "";
  const before = Number(age[1]) * (age[2]!.toLowerCase() === "month" ? 1 : 12);
  return `About ${monthsInWords(Math.round(before) + lived)} old`;
}
