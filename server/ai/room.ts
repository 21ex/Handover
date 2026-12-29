/** Turns one spoken walk through a room into draft entries. A person approves each one before it is saved. */
import { z } from "zod";
import { RATINGS, type Item, type Rating, type RoomDraft } from "../../shared/types.ts";
import { isQuotedFrom, normalise, tidy } from "./checks.ts";
import { asData } from "./facts.ts";
import { prompt } from "./prompts.ts";
import { ask, type Answer } from "./provider.ts";

/** Thrown when there is no draft to show. The message is a plain sentence for the screen. */
export class AiUnavailable extends Error {
  override name = "AiUnavailable";
}

type Entry = RoomDraft["entries"][number];
interface Draft {
  entries: { item: string; quotes: string[]; note: string; rating: number | null; ratingFrom: Entry["ratingFrom"] }[];
  leftover: string[];
}

export async function draftRoom(room: string, items: Item[], transcript: string): Promise<RoomDraft> {
  const here = items.filter((i) => i.room === room);
  const words = transcript.trim();
  const draft: RoomDraft = { room, transcript, entries: [], leftover: [], notMentioned: here.map((i) => i.id) };
  if (!words) return draft;
  if (here.length === 0) return { ...draft, leftover: [words] };

  // Short ids that exist only for this request. The schema allows no others, so an entry can't land in another room.
  const ids = here.map((_, n) => `item-${n + 1}`) as [string, ...string[]];
  const list = here.map((i, n) => ({ id: ids[n], name: i.name, moveIn: { rating: i.moveIn.rating, note: i.moveIn.note.trim() || null } }));
  const schema = z.object({
    entries: z.array(z.object({
      item: z.enum(ids),
      quotes: z.array(z.string()),
      note: z.string(),
      rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]).nullable(),
      ratingFrom: z.enum(["said", "suggested", "none"]),
    })),
    leftover: z.array(z.string()),
  });
  const system = await prompt("room-draft");
  const content = [{ type: "text" as const, text: `${asData("room", { room, items: list })}\n\n${asData("transcript", words)}` }];

  let answer: Answer<Draft> = await ask({ system, content, schema, effort: "low" });
  if (!answer.ok) throw new AiUnavailable(answer.why);
  const invented = quotesNotIn(answer.data, words);
  if (invented.length > 0) {
    const again: Answer<Draft> = await ask({
      system, schema, effort: "low",
      content: [...content, { type: "text", text: `An earlier answer couldn’t be used. These quotes aren’t in the transcript word for word: ${JSON.stringify(invented)}. Copy each quote exactly, as one unbroken stretch.` }],
    });
    if (again.ok) answer = again;
  }

  const byId = new Map(here.map((i, n) => [ids[n]!, i]));
  const entries = mergeRepeats(answer.data.entries).flatMap((e) => {
    const item = byId.get(e.item);
    const quotes = e.quotes.filter((q) => isQuotedFrom(q, words));
    // An entry with no real words behind it is dropped. The item then shows up as not mentioned, so nobody relies on it.
    if (!item || quotes.length === 0) return [];
    return [{ itemId: item.id, note: tidy(e.note), quote: quotes.map((q) => q.trim()).join(" … "), ...settleRating(e, quotes) }];
  });
  const mentioned = new Set(entries.map((e) => e.itemId));
  return {
    ...draft,
    entries,
    leftover: answer.data.leftover.map((l) => l.trim()).filter((l) => isQuotedFrom(l, words)),
    notMentioned: here.filter((i) => !mentioned.has(i.id)).map((i) => i.id),
  };
}

const quotesNotIn = (draft: Draft, words: string) =>
  [...draft.entries.flatMap((e) => e.quotes), ...draft.leftover].filter((q) => !isQuotedFrom(q, words));

/** One entry for each item, even if the answer lists it twice. The later rating is the one that counts. */
function mergeRepeats(entries: Draft["entries"]): Draft["entries"] {
  const merged = new Map<string, Draft["entries"][number]>();
  for (const e of entries) {
    const had = merged.get(e.item);
    merged.set(e.item, !had ? e : {
      item: e.item,
      quotes: [...had.quotes, ...e.quotes],
      note: [had.note, e.note].filter(Boolean).join(". "),
      ...(e.rating !== null ? { rating: e.rating, ratingFrom: e.ratingFrom } : { rating: had.rating, ratingFrom: had.ratingFrom }),
    });
  }
  return [...merged.values()];
}

const NUMBER_WORDS: Record<Rating, string> = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };

/** "Said" has to be true: the number or the rating word must be in the quoted words. Otherwise it is only a suggestion. */
export function settleRating(e: { rating: number | null; ratingFrom: Entry["ratingFrom"] }, quotes: string[]): Pick<Entry, "rating" | "ratingFrom"> {
  if (e.rating === null || e.ratingFrom === "none") return { rating: null, ratingFrom: "none" };
  const rating = e.rating as Rating;
  const spoken = new Set(normalise(quotes.join(" ")).match(/[a-z]+|\d+/g) ?? []);
  const word = RATINGS.find((r) => r.value === rating)!.word.toLowerCase();
  const said = [word, String(rating), NUMBER_WORDS[rating]].some((w) => spoken.has(w));
  return { rating, ratingFrom: e.ratingFrom === "said" && said ? "said" : "suggested" };
}
