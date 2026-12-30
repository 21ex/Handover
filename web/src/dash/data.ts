import { changeOf, fixList, isUnsafe, needsDecision, summarize, type Change } from "../../../shared/compare.ts";
import { markOf, TONES, type Tone } from "../../../shared/map.ts";
import { LABELS, RATINGS, TRADES, type Inspection, type Item, type When } from "../../../shared/types.ts";

/* The sums behind the dashboard. Plain code, no screen: every number a person sees here can be checked in the items table. */

export const CHANGES: { value: Change; name: string }[] = [
  { value: "worse", name: "Worse" },
  { value: "same", name: "Same" },
  { value: "better", name: "Better" },
  { value: "cannot_compare", name: "Can’t be compared" },
  { value: "to_do", name: "Not checked yet" },
];
export const changeName = (c: Change) => CHANGES.find((x) => x.value === c)!.name;

export interface Part { key: string; name: string; n: number }
export interface Bar { name: string; parts: Part[]; total: number }
const bar = (name: string, parts: Part[]): Bar => ({ name, parts: parts.filter((p) => p.n > 0), total: parts.reduce((n, p) => n + p.n, 0) });

export const roomNames = (all: Inspection[]) => [...new Set(all.flatMap((i) => [...i.rooms, ...i.items.map((x) => x.room)]))];
const toneNow = (i: Item) => markOf(i)?.tone ?? null;

/** What the map marks, room by room. Rooms with nothing marked stay in, so a clean room is seen to be clean. */
export const byRoom = (all: Inspection[]): Bar[] => roomNames(all).map((room) => {
  const items = all.flatMap((i) => i.items).filter((i) => i.room === room);
  return bar(room, TONES.map((t) => ({ key: t.tone, name: t.name, n: items.filter((i) => toneNow(i) === t.tone).length })));
});

/** Only these can be compared: rated at move-in and again at move-out. */
export const ratedTwice = (items: Item[]) => items.filter((i) => i.moveIn.rating !== null && i.moveOut.rating !== null);

/** How many items had each rating at move-in and at move-out, counting the same items both times. */
export const byRating = (all: Item[], items = ratedTwice(all)) => RATINGS.map((r) => ({
  rating: r.value, word: r.word,
  moveIn: items.filter((i) => i.moveIn.rating === r.value).length,
  moveOut: items.filter((i) => i.moveOut.rating === r.value).length,
}));

/** The jobs on the fix list, by who does them. */
export function byTrade(all: Inspection[]): Bar[] {
  const jobs = all.flatMap((i) => fixList(i.items));
  const bars = TRADES.map((t) => bar(t.name, [{ key: "jobs", name: "Jobs", n: jobs.filter((j) => j.trade === t.value).length }]));
  bars.push(bar("Nobody yet", [{ key: "jobs", name: "Jobs", n: jobs.filter((j) => j.trade === null).length }]));
  return bars.filter((b) => b.total > 0).sort((a, b) => b.total - a.total);
}

/** How people used the suggestions: only decisions where there was one to keep or change. */
export function agreement(all: Inspection[]) {
  const decided = all.flatMap((i) => i.items).filter((i) => i.decision?.suggested);
  const kept = decided.filter((i) => i.decision!.label === i.decision!.suggested);
  return {
    total: decided.length, kept: kept.length,
    byLabel: LABELS.map((l) => {
      const of = decided.filter((i) => i.decision!.suggested === l.value);
      const same = of.filter((i) => i.decision!.label === l.value).length;
      return bar(l.name, [{ key: "kept", name: "Kept", n: same }, { key: "changed", name: "Changed", n: of.length - same }]);
    }).filter((b) => b.total > 0),
  };
}

/** The things that got worse most often, across apartments. A name counts once for each apartment item. */
export function mostOften(all: Inspection[], most = 8): Bar[] {
  const found = new Map<string, { name: string; n: number }>();
  for (const i of all.flatMap((x) => x.items)) {
    if (changeOf(i) !== "worse") continue;
    const key = i.name.trim().toLowerCase();
    found.set(key, { name: found.get(key)?.name ?? i.name.trim(), n: (found.get(key)?.n ?? 0) + 1 });
  }
  return [...found.values()].sort((a, b) => b.n - a.n).slice(0, most).map((f) => bar(f.name, [{ key: "jobs", name: "Got worse", n: f.n }]));
}

export function totals(all: Inspection[]) {
  const s = all.map((i) => summarize(i.items));
  const sum = (of: (x: (typeof s)[number]) => number) => s.reduce((n, x) => n + of(x), 0);
  return {
    apartments: all.length, finished: all.filter((i) => i.finishedAt).length,
    left: sum((x) => x.toDecide - x.decided), unsafe: sum((x) => x.unsafe),
    jobs: all.reduce((n, i) => n + fixList(i.items).length, 0),
    walked: sum((x) => x.entered), items: sum((x) => x.total),
  };
}

/** What a manager should look at first: unsafe things, then changes nobody has decided. Finished reports are left alone. */
export function attention(all: Inspection[]): { inspection: Inspection; item: Item; why: "unsafe" | "decide" }[] {
  const open = all.filter((i) => !i.finishedAt).flatMap((inspection) => inspection.items.map((item) => ({ inspection, item })));
  return [
    ...open.filter((x) => isUnsafe(x.item)).map((x) => ({ ...x, why: "unsafe" as const })),
    ...open.filter((x) => !isUnsafe(x.item) && needsDecision(x.item) && !x.item.decision).map((x) => ({ ...x, why: "decide" as const })),
  ];
}

export type Stage = "walk" | "decide" | "report" | "finished";
export const STAGES: { value: Stage; name: string }[] = [
  { value: "walk", name: "Being checked" }, { value: "decide", name: "To decide" }, { value: "report", name: "Ready" }, { value: "finished", name: "Finished" },
];
export function stageOf(i: Inspection): Stage {
  const s = summarize(i.items);
  return i.finishedAt ? "finished" : s.entered < s.total || s.total === 0 ? "walk" : s.decided < s.toDecide ? "decide" : "report";
}

/* ---- the items table ---- */

export type Column = "number" | "name" | "room" | "moveIn" | "moveOut" | "change" | "label" | "photos" | "trade";
export interface Sort { by: Column; down: boolean }
export interface Filter { text: string; room: string; change: Change | ""; tone: Tone | ""; }
export const NO_FILTER: Filter = { text: "", room: "", change: "", tone: "" };

export function filterItems(items: Item[], f: Filter): Item[] {
  const words = f.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((i) => {
    if (f.room && i.room !== f.room) return false;
    if (f.change && changeOf(i) !== f.change) return false;
    if (f.tone && toneNow(i) !== f.tone) return false;
    const text = [i.name, i.room, i.moveIn.note, i.moveOut.note, i.moveOut.notCheckedReason, i.decision?.note ?? "", `#${i.number}`].join(" ").toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

const tradeName = (i: Item) => TRADES.find((t) => t.value === i.trade)?.name ?? "";
const toneOrder = (i: Item) => { const n = TONES.findIndex((t) => t.tone === toneNow(i)); return n < 0 ? null : n; };
/** Empty cells always come last, whichever way it is sorted. */
export function sortItems(items: Item[], rooms: string[], { by, down }: Sort): Item[] {
  const value = (i: Item): number | string | null => {
    switch (by) {
      case "number": return i.number;
      case "name": return i.name.toLowerCase();
      case "room": return rooms.indexOf(i.room);
      case "moveIn": return i.moveIn.rating;
      case "moveOut": return i.moveOut.rating;
      case "change": return CHANGES.findIndex((c) => c.value === changeOf(i));
      case "label": return toneOrder(i);
      case "photos": return i.moveIn.photos.length + i.moveOut.photos.length;
      case "trade": return tradeName(i) || null;
    }
  };
  return [...items].sort((a, b) => {
    const x = value(a), y = value(b);
    if (x === null || y === null) return x === y ? a.number - b.number : x === null ? 1 : -1;
    const way = typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number);
    return (down ? -way : way) || a.number - b.number;
  });
}

/* ---- photos ---- */

export type PhotoFilter = "all" | "both" | "missing" | "none" | "changed";
export const PHOTO_FILTERS: { value: PhotoFilter; name: string }[] = [
  { value: "all", name: "All" }, { value: "both", name: "Both photos" }, { value: "missing", name: "One missing" }, { value: "none", name: "No photos" }, { value: "changed", name: "Got worse" },
];
export function photoItems(items: Item[], f: PhotoFilter): Item[] {
  return items.filter((i) => {
    const a = i.moveIn.photos.length > 0, b = i.moveOut.photos.length > 0;
    return f === "all" ? true : f === "both" ? a && b : f === "missing" ? a !== b : f === "none" ? !a && !b : changeOf(i) === "worse";
  });
}
/** Only names like "item-16-move-in.jpg", or "item-16-move-in-2.jpg" for the next photo of the same side. Anything else around it, such as "copy", could mean something, so it doesn't count. */
const PHOTO_NAME = /^item-(\d{1,6})-move-(in|out)(?:-(\d{1,3}))?\.[a-z0-9]+$/i;
/** Some computers don't say what kind of file a photo from an iPhone is. */
const isPicture = (f: File) => f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name);

export interface Placed { file: File; itemId: string; when: When }
/** Which item and side each file is for, by its name alone. When the name doesn't say, or no single item has that number, a person has to. */
export function sortPhotos(files: File[], items: Item[]): { placed: Placed[]; loose: File[]; other: File[] } {
  const placed: Placed[] = [], loose: File[] = [], other: File[] = [];
  for (const file of files) {
    if (!isPicture(file)) { other.push(file); continue; }
    const [, number, side] = PHOTO_NAME.exec(file.name) ?? [];
    const found = number ? items.filter((i) => i.number === Number(number)) : [];
    if (found.length === 1) placed.push({ file, itemId: found[0]!.id, when: side!.toLowerCase() === "in" ? "moveIn" : "moveOut" });
    else loose.push(file);
  }
  // The first photo of a side is the one shown everywhere, so "-2" is never saved before it.
  const turn = ({ file }: Placed) => Number(PHOTO_NAME.exec(file.name)?.[3] ?? 1);
  return { placed: placed.sort((a, b) => turn(a) - turn(b)), loose, other };
}
export const countPhotos = (items: Item[]) => items.reduce((n, i) => n + i.moveIn.photos.length + i.moveOut.photos.length, 0);
