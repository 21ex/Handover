import { RATINGS } from "../shared/types.ts";

/**
 * Which way a file's ratings run, going only by what the file says: "1 = best, 5 = worst", or a key with "1 | Excellent".
 * Numbers alone never decide it. Here 5 is always the best.
 */
export interface Meaning {
  number: number;
  word: string;
  /** How good the word is, from 1 to 5. */
  good: number;
  /** The file's own words, to show the person. */
  quote: string;
}
export type Scale =
  | { runs: "up" | "unsaid" }
  | { runs: "down"; quote: string; sameWords: boolean }
  | { runs: "both"; quotes: [string, string] };

const HOW_GOOD: [number, string][] = [
  [5, "excellent|perfect|best|highest|as new|like new|brand new|new"],
  [4.5, "very good"],
  [4, "good"],
  [3, "fair|average|acceptable|satisfactory|okay|ok"],
  [2, "poor|bad|unsatisfactory|unacceptable"],
  [1, "very poor|very bad|unsafe|dangerous|hazardous|terrible|worst|lowest"],
];
const WORD = HOW_GOOD.flatMap(([, w]) => w.split("|")).sort((a, b) => b.length - a.length).join("|");
const howGood = (word: string) => HOW_GOOD.find(([, w]) => w.split("|").includes(word))![0];

const TOKEN = new RegExp(String.raw`(?<![\d./-])(?<number>10|\d)(?!\d|[./-]\d)|\b(?<word>${WORD})\b`, "gi");
/** What may stand between a number and its word. Anything else, a comma included, means they don't belong together. */
const LINK = /^\s*(?:(?:=|:|[-–—]|\(|\||\bis\b|\bmeans\b|\bequals\b|\bbeing\b)\s*){0,2}(?:the\s+)?$/i;
const SAYS_SO = /=|\b(?:is|means|equals|being)\b/i;
const ABOUT_RATINGS = /\b(?:ratings?|rated|scores?|scored|scale|grades?|graded|condition|legend)\b/i;
const SUPERLATIVE = /^(?:best|worst|highest|lowest)$/;

/** `rows` are the file's own explanations: covers, keys and headings, with cells joined by " | ". Never the notes about an item. */
export function readScale(rows: string[]): Scale {
  const said: Meaning[] = [];
  const bare: Meaning[] = []; // rows that hold a number, its word and nothing else
  for (const row of rows) {
    const { meanings, linked } = meaningsIn(row);
    if (meanings.length >= 3) said.push(...meanings);
    else if (!linked) continue; // "1 new lock"
    else if (ABOUT_RATINGS.test(row) || meanings.some((m) => SUPERLATIVE.test(m.word))) said.push(...meanings);
    else if (meanings.length === 1 && meanings[0]!.quote === row.trim()) bare.push(...meanings);
  }
  if (new Set(bare.map((m) => m.number)).size >= 2) said.push(...bare);
  return directionOf(said);
}

export function directionOf(said: Meaning[]): Scale {
  let up = 0;
  let down = 0;
  for (const [n, a] of said.entries()) {
    for (const b of said.slice(n + 1)) {
      if (a.number === b.number) {
        if (Math.abs(a.good - b.good) >= 2) up++, down++; // one number, two opposite meanings
      } else if (a.good !== b.good) a.number < b.number === a.good < b.good ? up++ : down++;
    }
  }
  const numbers = said.map((m) => m.number);
  const middle = new Set(numbers).size > 1 ? (Math.min(...numbers) + Math.max(...numbers)) / 2 : 3;
  /** Above zero when a high number is good, below zero when it's bad. */
  const lean = (m: Meaning) => (m.number - middle) * (m.good - 3);
  if (new Set(numbers).size === 1 && !up && !down) {
    // One number is only enough at the end of the scale: "1 is the best".
    const total = numbers[0] === 1 || numbers[0] === 5 ? lean(said[0]!) : 0;
    if (total > 0) up++;
    if (total < 0) down++;
  }
  if (!up && !down) return { runs: "unsaid" };
  if (!down) return { runs: "up" };
  const most = (sign: 1 | -1) => said.reduce((a, b) => (sign * lean(b) > sign * lean(a) ? b : a)).quote;
  if (up) return { runs: "both", quotes: [most(1), most(-1)] };
  const wordFor = (n: number) => RATINGS.find((r) => r.value === n)?.word.toLowerCase();
  return {
    runs: "down",
    quote: most(-1),
    sameWords: numbers.includes(1) && numbers.includes(5) && said.every((m) => m.word === wordFor(6 - m.number)),
  };
}

/** A whole cell that is one rating word, such as "Good". */
export function meaningOfWord(text: string): Pick<Meaning, "word" | "good"> | null {
  const word = text.trim().toLowerCase();
  return new RegExp(`^(?:${WORD})$`).test(word) ? { word, good: howGood(word) } : null;
}

/** Pairs each word with the number before it or the number after it, whichever way the row is written. */
function meaningsIn(row: string): { meanings: Meaning[]; linked: boolean } {
  const tokens = [...row.matchAll(TOKEN)];
  const pair = (number: RegExpMatchArray | undefined, word: RegExpMatchArray): (Meaning & { strength: number }) | null => {
    if (!number?.groups!.number) return null;
    const [from, to] = number.index! < word.index! ? [number, word] : [word, number];
    const between = row.slice(from.index! + from[0].length, to.index);
    if (!LINK.test(between)) return null;
    const name = word[0].toLowerCase();
    const quote = row.slice(from.index, to.index! + to[0].length) + (between.includes("(") ? ")" : "");
    return { number: Number(number[0]), word: name, good: howGood(name), quote, strength: SAYS_SO.test(between) ? 2 : between.trim() ? 1 : 0 };
  };
  const inOrder = tokens.flatMap((t, n) => (t.groups!.word ? [{ before: pair(tokens[n - 1], t), after: pair(tokens[n + 1], t) }] : []));
  const take = (side: "before" | "after") => inOrder.flatMap((w) => w[side] ?? []);
  const [before, after] = [take("before"), take("after")];
  const strength = (list: typeof before) => list.reduce((sum, m) => sum + m.strength, 0);
  const best = before.length !== after.length ? (before.length > after.length ? before : after) : strength(after) > strength(before) ? after : before;
  return { meanings: best, linked: strength(best) > 0 };
}
