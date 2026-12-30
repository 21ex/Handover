import { sizeText } from "../../../shared/measure.ts";
import type { Box, FloorPlan, Inspection, PlacedRoom, RoomDims, RoomSize } from "../../../shared/types.ts";
import { roomKind } from "../art/kind.ts";
import { overlap, planOf, SHAPE, SIZE } from "./plan.ts";

/* A floor put together from ready-made rooms: rows of rooms, from the front door back. Rows always fill the floor, so there is never a gap to tidy. No 3D in here. */

export type Rows = PlacedRoom[][];
export type Drop = { row: number; at: number } | { between: number };
export const SCALE: Record<RoomSize, number> = { s: 0.68, m: 1, l: 1.5 };
export const MOST_IN_ROW = 4;
const LEAST_DEEP = 2.7; // a row of one small room is still a room, not a corridor

/** The rooms as they are placed. Rooms that are gone are dropped and new ones get a row of their own at the back, so a saved floor always fits the record. */
export function rowsOfFloor(names: readonly string[], saved?: Rows | null): Rows {
  if (!saved?.length) {
    const rows = new Map<number, { x: number; room: PlacedRoom }[]>();
    for (const r of planOf(names).rooms) {
      const y = Math.round(r.y * 100);
      rows.set(y, [...(rows.get(y) ?? []), { x: r.x, room: { name: r.name, kind: r.kind, size: "m" } }]);
    }
    return [...rows].sort(([a], [b]) => a - b).map(([, row]) => row.sort((a, b) => a.x - b.x).map((r) => r.room));
  }
  const left = new Set(names);
  const rows = saved.map((row) => row.filter((r) => left.delete(r.name))).filter((row) => row.length);
  const fresh = [...left].map((name): PlacedRoom => ({ name, kind: roomKind(name), size: "m" }));
  while (fresh.length) rows.push(fresh.splice(0, MOST_IN_ROW));
  return rows;
}

/** Metres in one unit of the ready-made rooms. */
const METRE = 0.8;
export type Sizes = Record<string, RoomDims>;
/** Where a size comes from: a person, a number printed on the drawing, the scale of the drawing, or only what such a room usually is. */
export type SizeFrom = RoomDims["from"] | "scaled" | "usual";
export interface Floor { /** By share of a square picture: x runs right and y runs down, from the back. */ boxes: Record<string, Box>; sizes: Record<string, { w: number; d: number; from: SizeFrom }> }
type Rects = Record<string, Box>; // in metres

const squared = (rects: Rects): Rects => {
  const all = Object.values(rects);
  const x = Math.min(...all.map((r) => r.x)), y = Math.min(...all.map((r) => r.y));
  const most = Math.max(...all.map((r) => r.x + r.w - x), ...all.map((r) => r.y + r.h - y)) || 1;
  return Object.fromEntries(Object.entries(rects).map(([name, r]) => [name, { x: (r.x - x) / most, y: (r.y - y) / most, w: r.w / most, h: r.h / most, ...(r.kind && { kind: r.kind }) }]));
};

/** The floor from rows of ready-made rooms. A room with a real size gets exactly that. The others take what is left, so the floor stays tidy. */
export function floorOfRows(rows: Rows, real: Sizes = {}): Floor {
  const area = (r: PlacedRoom) => SIZE[r.kind] * SCALE[r.size] * 16;
  const sum = (row: PlacedRoom[]) => row.reduce((n, r) => n + area(r), 0);
  const W = Math.sqrt(rows.reduce((n, row) => n + sum(row), 0) * SHAPE) || 1;
  const sizes: Floor["sizes"] = {}, rects: Rects = {};
  let y = 0;
  rows.forEach((row, n) => {
    const known = row.flatMap((r) => real[r.name] ?? []), free = row.filter((r) => !real[r.name]);
    const usual = (r: PlacedRoom) => (W * METRE * area(r)) / sum(row);
    const left = W * METRE - known.reduce((a, r) => a + r.w, 0), wanted = free.reduce((a, r) => a + usual(r), 0);
    const give = known.length ? Math.min(1.35, Math.max(0.75, left / (wanted || 1))) : 1;
    const deep = known.length ? Math.max(...known.map((r) => r.d)) : Math.max(LEAST_DEEP, sum(row) / W) * METRE;
    let x = 0;
    for (const r of row) {
      const size = real[r.name] ?? { w: usual(r) * give, d: deep, from: "usual" as const };
      // Against the row behind it, so rooms touch and a door fits. The last row stands against the one in front.
      const back = n < rows.length - 1 || rows.length === 1;
      rects[r.name] = { x, y: back ? y - deep : y - size.d, w: size.w, h: size.d, kind: r.kind };
      sizes[r.name] = size;
      x += size.w;
    }
    y -= deep;
  });
  return { boxes: squared(rects), sizes };
}
export const boxesOf = (rows: Rows, real: Sizes = {}) => floorOfRows(rows, real).boxes;

/** Sides that nearly meet on a drawing are one wall. */
function snap(rects: Rects, at: "x" | "y", long: "w" | "h") {
  const all = Object.values(rects), sides = all.flatMap((r) => [r[at], r[at] + r[long]]).sort((a, b) => a - b);
  const near = Math.min((sides.at(-1)! - sides[0]!) * 0.03, Math.min(...all.map((r) => r[long])) * 0.35);
  const wall = new Map<number, number>();
  for (let i = 0; i < sides.length; ) {
    let j = i + 1;
    while (j < sides.length && sides[j]! - sides[i]! < near) j++;
    const mid = sides.slice(i, j).reduce((a, b) => a + b, 0) / (j - i);
    for (; i < j; i++) wall.set(sides[i]!, mid);
  }
  for (const r of all) { const end = wall.get(r[at] + r[long])!; r[at] = wall.get(r[at])!; r[long] = end - r[at]; }
}

/** Boxes that still lie over each other meet in the middle, so there is one wall between them. */
function apart(rects: Rects) {
  const all = Object.values(rects);
  all.forEach((a, n) => all.slice(n + 1).forEach((b) => {
    const x = overlap(a.x, a.w, b.x, b.w), y = overlap(a.y, a.h, b.y, b.h);
    if (x <= 0 || y <= 0) return;
    const [at, long, by] = x < y ? (["x", "w", x] as const) : (["y", "h", y] as const);
    const [first, next] = a[at] + a[long] / 2 < b[at] + b[long] / 2 ? [a, b] : [b, a];
    first[long] -= by / 2; next[at] += by / 2; next[long] -= by / 2;
  }));
}

/** Gives rooms their real length along one side, and moves the ones after them along, so nothing lies over anything else. */
function stretch(rects: Rects, want: Record<string, number>, at: "x" | "y", long: "w" | "h"): Rects {
  const [other, across] = at === "x" ? (["y", "h"] as const) : (["x", "w"] as const);
  const order = Object.keys(rects).sort((a, b) => rects[a]![at] - rects[b]![at]), out: Rects = {};
  for (const name of order) {
    const r = rects[name]!;
    const before = Object.keys(out).flatMap((o) => {
      const p = rects[o]!, gap = r[at] - p[at] - p[long];
      return gap > -1e-6 && overlap(p[other], p[across], r[other], r[across]) > 1e-6 ? [out[o]![at] + out[o]![long] + Math.max(0, gap)] : [];
    });
    out[name] = { ...r, [at]: before.length ? Math.max(...before) : r[at], [long]: want[name] ?? r[long] };
  }
  return out;
}

/** The floor from a drawing: every room where it is drawn, as big as it really is. Rooms that aren't on the drawing stand behind it. */
export function floorOfPlan(names: readonly string[], plan: Pick<FloorPlan, "photo" | "rooms" | "wide" | "wideFrom">, real: Sizes = {}): Floor {
  const drawn = names.filter((n) => plan.rooms[n]), kind = (n: string) => plan.rooms[n]?.kind ?? roomKind(n);
  const { width, height } = plan.photo;
  const usual = (n: string) => SIZE[kind(n)] * 16 * METRE * METRE;
  const metres = plan.wide ? plan.wide / width : Math.sqrt(drawn.reduce((a, n) => a + usual(n), 0) / drawn.reduce((a, n) => a + plan.rooms[n]!.w * width * plan.rooms[n]!.h * height, 0));
  let rects: Rects = Object.fromEntries(drawn.map((n) => { const b = plan.rooms[n]!; return [n, { x: b.x * width * metres, y: b.y * height * metres, w: b.w * width * metres, h: b.h * height * metres, kind: kind(n) }]; }));
  if (drawn.length) { snap(rects, "x", "w"); snap(rects, "y", "h"); apart(rects); }
  const sizes: Floor["sizes"] = {};
  const wants = (side: "w" | "d") => Object.fromEntries(drawn.flatMap((n) => {
    const r = rects[n]!, size = real[n], now = side === "w" ? r.w : r.h;
    // A printed size leaves out the walls, so a small difference from the drawing is expected and the drawing keeps its shape.
    return size && (size.from === "typed" || Math.abs(size[side] / now - 1) > 0.15) ? [[n, size[side]]] : [];
  }));
  for (const n of drawn) sizes[n] = real[n] ?? { w: rects[n]!.w, d: rects[n]!.h, from: plan.wide && plan.wideFrom === "printed" ? "scaled" : "usual" };
  const [w, d] = [wants("w"), wants("d")];
  rects = stretch(stretch(rects, w, "x", "w"), d, "y", "h");
  const back = drawn.length ? Math.min(...drawn.map((n) => rects[n]!.y)) : 0;
  let x = drawn.length ? Math.min(...drawn.map((n) => rects[n]!.x)) : 0;
  for (const n of names) if (!plan.rooms[n]) {
    const side = Math.sqrt(usual(n)), size = real[n] ?? { w: side, d: side, from: "usual" as const };
    rects[n] = { x, y: back - size.d, w: size.w, h: size.d, kind: kind(n) };
    sizes[n] = size;
    x += size.w;
  }
  return { boxes: squared(rects), sizes };
}

type Placed = Pick<Inspection, "layout" | "floorPlan" | "items" | "rooms" | "sizes">;
export const roomNames = (i: Pick<Inspection, "items" | "rooms">) => [...new Set([...i.rooms, ...i.items.map((x) => x.room)])].filter((n) => i.items.some((x) => x.room === n));
/** The floor a person put together or drew. Null means nobody has, and the map is an example. */
export function floorOf(i: Placed): Floor | null {
  if (i.layout?.length) return floorOfRows(rowsOfFloor(roomNames(i), i.layout), i.sizes);
  return i.floorPlan && Object.keys(i.floorPlan.rooms).length ? floorOfPlan(roomNames(i), i.floorPlan, i.sizes) : null;
}
export const drawnOf = (i: Placed): Record<string, Box> | null => floorOf(i)?.boxes ?? null;
/** The size of a room as words, when it is known. A usual size is never passed off as a real one. */
export function saidSize(i: Placed & Pick<Inspection, "units">, room: string): string {
  const size = floorOf(i)?.sizes[room];
  return !size || size.from === "usual" ? "" : `${size.from === "scaled" ? "About " : ""}${sizeText(size, i.units ?? "m")}`;
}

/** Rows of ready-made rooms that stand about where the rooms of a drawing do, for moving them by hand. */
export function rowsOfPlan(boxes: Record<string, Box>): Rows {
  const rows: { y: number; h: number; rooms: [string, Box][] }[] = [];
  // The deepest rooms make the rows, and the others join the one they stand beside.
  for (const [name, b] of Object.entries(boxes).sort(([, a], [, z]) => z.h - a.h)) {
    const row = rows.find((r) => r.rooms.length < MOST_IN_ROW && overlap(r.y, r.h, b.y, b.h) > b.h * 0.5);
    if (row) row.rooms.push([name, b]); else rows.push({ y: b.y, h: b.h, rooms: [[name, b]] });
  }
  return rows.sort((a, z) => z.y + z.h / 2 - a.y - a.h / 2)
    .map((r) => r.rooms.sort(([, a], [, z]) => a.x - z.x || a.y - z.y).map(([name, b]) => ({ name, kind: b.kind ?? roomKind(name), size: "m" })));
}

const spotIn = (rows: Rows, name: string) => { const row = rows.findIndex((r) => r.some((x) => x.name === name)); return { row, at: rows[row]?.findIndex((x) => x.name === name) ?? -1 }; };

/** Puts a room somewhere else. Gives the same rows back when nothing would change or the row is full. */
export function moveTo(rows: Rows, name: string, drop: Drop): Rows {
  const from = spotIn(rows, name);
  const room = rows[from.row]?.[from.at];
  if (!room) return rows;
  const next = rows.map((row) => [...row]);
  next[from.row]!.splice(from.at, 1);
  if ("between" in drop) {
    if (rows[from.row]!.length === 1 && (drop.between === from.row || drop.between === from.row + 1)) return rows;
    next.splice(drop.between, 0, [room]);
  } else {
    const same = drop.row === from.row;
    if (same && (drop.at === from.at || drop.at === from.at + 1)) return rows;
    if (!same && rows[drop.row]!.length >= MOST_IN_ROW) return rows;
    next[drop.row]!.splice(same && drop.at > from.at ? drop.at - 1 : drop.at, 0, room);
  }
  return next.filter((row) => row.length);
}

export type Way = "left" | "right" | "back" | "front";
/** One step with a button: past its neighbour, or into the next row, or a row of its own at the edge. */
export function step(rows: Rows, name: string, way: Way): Rows {
  const { row, at } = spotIn(rows, name);
  if (row < 0) return rows;
  if (way === "left") return at ? moveTo(rows, name, { row, at: at - 1 }) : rows;
  if (way === "right") return at < rows[row]!.length - 1 ? moveTo(rows, name, { row, at: at + 2 }) : rows;
  const to = way === "back" ? row + 1 : row - 1;
  const other = rows[to];
  if (!other) return moveTo(rows, name, { between: way === "back" ? rows.length : 0 });
  if (other.length >= MOST_IN_ROW) return moveTo(rows, name, { between: way === "back" ? to + 1 : to });
  return moveTo(rows, name, { row: to, at: Math.round((at / rows[row]!.length) * other.length) });
}
export const change = (rows: Rows, name: string, part: Partial<PlacedRoom>): Rows => rows.map((row) => row.map((r) => (r.name === name ? { ...r, ...part } : r)));
