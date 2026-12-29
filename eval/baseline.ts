/**
 * Simple rules with no AI in them. The AI has to beat the best of these to be worth using.
 *
 * Written before eval/cases.json existed and not changed since (the fingerprint is in eval/README.md).
 * They are meant to be hard to beat: the word lists are broad, and the test report compares the AI
 * with whichever rule scores highest, not with the weakest one.
 */
import type { Label } from "../shared/types.ts";

export interface PlainItem {
  name: string;
  room: string;
  ageAtMoveIn: string;
  moveIn: { rating: number | null; note: string };
  moveOut: { rating: number | null; note: string };
}
export type Mark = "new" | "already_there" | "cannot_tell";

/** Things that stop working or fail on their own, and water. */
const MAINTENANCE = [
  "leak", "leaks", "leaking", "leaked", "drip", "drips", "dripping", "mould", "mold", "mouldy", "moldy", "black spots",
  "damp", "moisture", "condensation", "water stain", "water damage", "wet", "rust", "rusty", "rusted", "corroded", "corrosion",
  "loose", "wobbly", "wobbles", "worn washer", "seal", "sealant", "caulk", "caulking", "draft", "drafty", "rot", "rotten", "rotting",
  "not working", "doesn't work", "does not work", "stopped working", "won't turn on", "won't start", "won't light", "won't open",
  "won't close", "won't latch", "won't lock", "won't drain", "no power", "no heat", "no hot water", "dead", "shuts off", "cuts out",
  "trips", "breaker", "wiring", "sparks", "flickers", "flickering", "barely turns", "barely works", "noisy", "loud", "grinding",
  "rattles", "rattling", "squeaks", "squeaking", "hums", "buzzing", "clogged", "blocked", "slow drain", "drains slowly", "backs up",
  "low pressure", "sagging", "sags", "settling", "settled", "crack in the ceiling", "peeling ceiling", "from the unit above",
  "from above", "upstairs", "pest", "mice", "roof", "pipe", "valve", "motor", "compressor", "thermostat", "building",
];

/** Things people do. */
const DAMAGE = [
  "burn", "burns", "burnt", "burned", "scorch", "scorched", "hole", "holes", "punched", "kicked", "smashed", "shattered", "snapped",
  "torn", "ripped", "ripped off", "broken", "broke", "missing", "gone", "removed", "pulled out", "pulled off", "dent", "dents", "dented",
  "gouge", "gouges", "gouged", "deep scratch", "deep scratches", "chewed", "clawed", "pet", "dog", "cat", "urine", "stain", "stained",
  "stains", "wine", "ink", "paint spilled", "spill", "spilled", "crayon", "marker", "sticker", "stickers", "graffiti", "drilled",
  "cut", "cuts", "slashed", "cracked", "chipped", "chip", "bent", "forced", "painted over",
];

/** Things that happen slowly to everything. */
const WEAR = [
  "faded", "fading", "fade", "worn", "worn thin", "wear", "scuff", "scuffs", "scuffed", "light scratch", "light scratches",
  "small scratches", "minor scratches", "hairline", "nail hole", "nail holes", "pin holes", "pinholes", "small nail", "dull", "dulled",
  "yellowed", "yellowing", "discoloured", "discolored", "traffic", "walkway", "flattened", "matted", "tarnished", "thin", "thinning",
  "loose thread", "sun", "sun-faded", "smudge", "smudges", "furniture marks", "small marks", "light marks", "rubbed", "polish worn",
];

const plain = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, " ");
const has = (note: string, words: string[]) =>
  words.some((w) => new RegExp(`(^|[^a-z])${w.replace(/[-]/g, "[- ]")}($|[^a-z])`).test(plain(note)));

const drop = (i: PlainItem) => (i.moveIn.rating ?? 0) - (i.moveOut.rating ?? 0);
const bySize = (i: PlainItem): Label => (drop(i) >= 2 ? "damage" : "wear");

export const labelRules: { name: string; how: string; run: (i: PlainItem) => Label }[] = [
  {
    name: "Size of the drop",
    how: "Two or more points down is damage, one point is normal wear.",
    run: bySize,
  },
  {
    name: "Maintenance words, then size of the drop",
    how: "A word such as leak, loose or not working means maintenance. Otherwise go by the size of the drop.",
    run: (i) => (has(i.moveOut.note, MAINTENANCE) ? "maintenance" : bySize(i)),
  },
  {
    name: "Words for all three labels, then size of the drop",
    how: "Look for maintenance words, then normal wear words, then damage words. If none match, go by the size of the drop.",
    run: (i) =>
      has(i.moveOut.note, MAINTENANCE) ? "maintenance"
      : has(i.moveOut.note, WEAR) ? "wear"
      : has(i.moveOut.note, DAMAGE) ? "damage"
      : bySize(i),
  },
];

const FILLER = new Set(
  ("a an and are as at be been but by for from has have in is it its near of off on or same some still that the there these this to was were " +
    "with no not now one two three few several small light minor slight slightly little bit very old older again before after").split(" "),
);
const stem = (w: string) => w.replace(/(ies)$/, "y").replace(/(es|s|ed|ing)$/, "");
const words = (note: string) =>
  new Set((plain(note).match(/[a-z]+/g) ?? []).filter((w) => w.length > 1 && !FILLER.has(w)).map(stem));

export const markRules: { name: string; how: string; run: (i: PlainItem) => Mark }[] = [
  {
    name: "Any note means a new mark",
    how: "If the rating held but someone wrote a note, call it new.",
    run: () => "new",
  },
  {
    name: "New words in the note",
    how: "If the move-out note uses a word that isn't in the move-in note, call it new. Otherwise it was already there.",
    run: (i) => {
      const before = words(i.moveIn.note);
      return [...words(i.moveOut.note)].some((w) => !before.has(w)) ? "new" : "already_there";
    },
  },
  {
    name: "Mostly new words, and phrases such as same as before",
    how: "Phrases such as same as before mean it was already there. Otherwise it is new when at least half of the words are new.",
    run: (i) => {
      if (/(same as|as before|still there|no change|unchanged|already|not new|at move-?in|like before)/.test(plain(i.moveOut.note))) return "already_there";
      if (/(not checked|could not|couldn't|blocked|not inspected|no access)/.test(plain(i.moveIn.note))) return "cannot_tell";
      const before = words(i.moveIn.note);
      const after = [...words(i.moveOut.note)];
      if (after.length === 0) return "already_there";
      return after.filter((w) => !before.has(w)).length / after.length >= 0.5 ? "new" : "already_there";
    },
  },
];
