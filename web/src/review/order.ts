import { changeOf, factsOf, hiddenMark, isDecided, isUnsafe, needsDecision } from "../../../shared/compare.ts";
import type { Inspection, Item } from "../../../shared/types.ts";

/** Where an item sits in the list. The first five need a label, the rest are there to look up. */
export type Place = "unsafe" | "marks" | "read" | "room" | "better" | "gaps" | "same" | "todo";

export interface Group {
  key: string;
  place: Place;
  name: string;
  items: Item[];
}

/** Places that sit under "need no label". */
const FOLDED: readonly Place[] = ["better", "gaps", "same"];

export function placeOf(item: Item): Place {
  const change = changeOf(item);
  if (change === "to_do") return "todo";
  if (isUnsafe(item)) return "unsafe";
  if (hiddenMark(item)) return "marks";
  if (change === "worse") return "room";
  if (needsDecision(item)) return "read";
  return change === "cannot_compare" ? "gaps" : change === "better" ? "better" : "same";
}

/** What the list remembers about each item, so that an answer from AI never moves a row while someone is reading. */
export type Held = ReadonlyMap<string, { place: Place; facts: string }>;

/**
 * Keeps every row where it is until the person opens another item, or until its own ratings or notes change.
 * The open item never moves, whatever changes.
 */
export function hold(before: Held, items: Item[], openId: string, moved: boolean): Held {
  return new Map(items.map((i) => {
    const had = before.get(i.id);
    const facts = factsOf(i);
    const stay = had && had.place !== "todo" && (i.id === openId || (!moved && had.facts === facts));
    return [i.id, { place: stay ? had.place : placeOf(i), facts }];
  }));
}

/** Unsafe first, then marks the ratings miss, then every other change room by room, then what needs no label. */
export function groupsOf(inspection: Inspection, held: Held = new Map()): Group[] {
  const rooms = [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])];
  const at = (i: Item) => held.get(i.id)?.place ?? placeOf(i);
  const inOrder = [...inspection.items].sort((a, b) => rooms.indexOf(a.room) - rooms.indexOf(b.room) || a.number - b.number);
  const take = (place: Place, name: string, room?: string): Group => ({
    key: room === undefined ? place : `room ${room}`,
    place,
    name,
    items: inOrder.filter((i) => at(i) === place && (room === undefined || i.room === room)),
  });
  return [
    take("unsafe", "Unsafe"),
    take("marks", "New mark"),
    take("read", "Note to read"),
    ...rooms.map((room) => take("room", room, room)),
    take("better", "Got better"),
    take("gaps", "Can’t be compared"),
    take("same", "Unchanged"),
    take("todo", "Not walked yet"),
  ].filter((g) => g.items.length > 0);
}

export const isFolded = (g: Group) => FOLDED.includes(g.place);
export const needsLabelGroups = (groups: Group[]) => groups.filter((g) => !isFolded(g) && g.place !== "todo");
export const foldedGroups = (groups: Group[]) => groups.filter(isFolded);
/** Everything someone can step through: all of it except what nobody has walked. */
export const orderOf = (groups: Group[]): Item[] => groups.filter((g) => g.place !== "todo").flatMap((g) => g.items);

export const isOpenDecision = (i: Item) => needsDecision(i) && !isDecided(i);

/** The next one without a label, going down the list and then round to the top. Never the one it starts from. */
export function nextUndecided(order: Item[], fromId = ""): Item | null {
  const at = order.findIndex((i) => i.id === fromId);
  return [...order.slice(at + 1), ...order.slice(0, Math.max(0, at))].find(isOpenDecision) ?? null;
}

/** One up or one down, stopping at both ends. */
export function stepFrom(order: Item[], fromId: string, by: 1 | -1): Item | null {
  const at = order.findIndex((i) => i.id === fromId);
  if (at < 0) return order[0] ?? null;
  return order[at + by] ?? null;
}

/** What to open when the address names no item, or one that isn't here: the first with a real photo to look at, or else the first one. Null when nothing waits for a person: then the last screen shows. */
export const firstToOpen = (order: Item[]): Item | null => {
  const open = order.filter(isOpenDecision);
  return open.find((i) => i.moveOut.photos.length > 0) ?? open[0] ?? null;
};
