/**
 * What code checks in every AI answer before a person sees it. Nothing here calls the AI.
 * Each check has a plain name because the screen shows it.
 */
import { LABELS, type Item, type Label, type Suggestion, type When } from "../../shared/types.ts";

export type Check = Suggestion["checks"][number];
export type Quote = { when: When; quote: string };

/** Quotes, dashes, case and spaces may differ. Every word has to be the same. */
export function normalise(text: string): string {
  return text
    .replace(/[‘’‚‛′`´]/g, "'")
    .replace(/[“”„‟″]/g, '"')
    .replace(/[‐‑‒–—―−]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** True when the quote is in the text as whole words, so "ear" isn't found in "wear". */
export function isQuotedFrom(quote: string, text: string): boolean {
  const q = normalise(quote);
  const t = normalise(text);
  if (!/[\p{L}\p{N}]/u.test(q)) return false;
  const isWord = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);
  for (let at = t.indexOf(q); at !== -1; at = t.indexOf(q, at + 1)) {
    const cutsStart = isWord(q[0]) && isWord(t[at - 1]);
    const cutsEnd = isWord(q.at(-1)) && isWord(t[at + q.length]);
    if (!cutsStart && !cutsEnd) return true;
  }
  return false;
}

const NOT_OURS_TO_SAY: { what: string; pattern: RegExp }[] = [
  { what: "money", pattern: /\b(pay|pays|paid|paying|payments?|payable|charge|charges|charged|charging|chargeable|costs?|costing|bill|bills|billed|billing|invoices?|invoiced|fees?|fines?|fined|refunds?|refunded|deduct\w*|owes?|owed|owing|rent|reimburse\w*|compensat\w*|money|dollars?|deposits?)\b|[$€£]\s?\d/i },
  { what: "the law", pattern: /\b(law|laws|legal|legally|illegal\w*|lawful\w*|unlawful\w*|lawsuits?|lawyers?|sued?|suing|tribunal|court case|tenancies act|liable|liability|liabilities|lease breach|breach\w*)\b/i },
  { what: "blame", pattern: /\b(blame\w*|guilt\w*|culpab\w*|negligen\w*|responsible|responsibility)\b|\b(at|whose|tenant's|landlord's|tenants'|their|nobody's|no one's|anyone's)\s+fault\b/i },
  // Housing words that put a damp or mould problem on how someone lives.
  { what: "how someone lives", pattern: /\bpoor(ly)?[ -]air(ing|ed)\b|\blife[ -]?styles?\b/i },
  { what: "a percentage", pattern: /\d\s?%|\b(percent|per cent|percentage)\b/i },
];

/** Returns what kind of thing was said that this tool never says, and the word that gave it away. */
export function offLimits(...texts: string[]): { what: string; word: string } | null {
  for (const text of texts) {
    for (const { what, pattern } of NOT_OURS_TO_SAY) {
      const found = normalise(text).match(pattern);
      if (found) return { what, word: found[0] };
    }
  }
  return null;
}

/** The person reading this wrote the move-out note, so "ask whoever wrote it" gets them nowhere. */
export function usefulNext(checkNext: string): string {
  return /^(ask|check with|confirm with)\b.*\bmove-out\b/i.test(checkNext)
    ? "Look at it again up close, and look for an earlier photo or repair record of this item."
    : checkNext;
}

export function checkLabel(...labels: (Label | null)[]): Check {
  const odd = labels.find((l) => l !== null && !LABELS.some((x) => x.value === l));
  return {
    name: "Uses only the three labels",
    passed: odd === undefined,
    detail: odd === undefined ? "" : `“${odd}” isn’t one of them.`,
  };
}

export function checkQuotes(item: Item, quotes: Quote[]): Check {
  const name = "Quoted words are in the notes";
  const noteOf = (when: When) => item[when].note;
  const wrong = quotes.filter((q) => !isQuotedFrom(q.quote, noteOf(q.when)));
  if (wrong.length > 0) {
    const list = wrong.map((q) => `“${q.quote}” isn’t in the ${q.when === "moveIn" ? "move-in" : "move-out"} note.`);
    return { name, passed: false, detail: list.join(" ") };
  }
  if (quotes.length === 0) {
    const hasNotes = noteOf("moveIn").trim() !== "" || noteOf("moveOut").trim() !== "";
    return { name, passed: !hasNotes, detail: hasNotes ? "The answer doesn’t quote either note." : "There are no notes to quote." };
  }
  return { name, passed: true, detail: quotes.length === 1 ? "Found word for word." : `All ${quotes.length} found word for word.` };
}

export function checkWords(...shown: string[]): Check {
  const found = offLimits(...shown);
  return {
    name: "Says nothing about money, law or blame",
    passed: found === null,
    detail: found ? `It mentioned ${found.what} (“${found.word}”).` : "",
  };
}

export function checkReason(reason: string): Check {
  const empty = !/\p{L}/u.test(reason);
  return { name: "Gives a reason", passed: !empty, detail: empty ? "The reason was empty." : "" };
}

/** House style for words on screen: no em dashes, single spaces. */
export function tidy(text: string): string {
  return text.replace(/\s*—\s*/g, ", ").replace(/\s+/g, " ").trim();
}
