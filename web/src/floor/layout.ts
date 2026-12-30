import { LONGEST, sizeText } from "../../../shared/measure.ts";
import type { Box, FloorPlan, Inspection, PlacedRoom, RoomDims, RoomSize } from "../../../shared/types.ts";
import { roomKind } from "../art/kind.ts";
import { overlap, planOf, SHAPE, SIZE } from "./plan.ts";

/* A floor put together from ready-made rooms. It starts as rows of rooms, from the front door back, and once a person moves or resizes one, every room keeps its own place. No 3D in here. */

export type Rows = PlacedRoom[][];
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
export interface Floor { /** By share of a square picture: x runs right and y runs down, from the back. */ boxes: Record<string, Box>; sizes: Record<string, { w: number; d: number; from: SizeFrom }>; /** The same rooms in metres. */ rects: Rects }
export type Rects = Record<string, Box>; // in metres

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
  return { boxes: squared(rects), sizes, rects };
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
  return { boxes: squared(rects), sizes, rects };
}

/** The floor from rooms a person placed one by one. Rooms that came later stand behind it. */
export function floorOfPlaces(names: readonly string[], placed: readonly PlacedRoom[], real: Sizes = {}, plan?: Pick<FloorPlan, "rooms" | "wideFrom"> | null): Floor {
  const rects: Rects = {}, sizes: Floor["sizes"] = {}, known = placed.filter((r) => r.at && names.includes(r.name));
  for (const { name, kind, at } of known) rects[name] = { ...at!, kind };
  let x = known.length ? Math.min(...known.map((r) => r.at!.x)) : 0;
  const back = known.length ? Math.min(...known.map((r) => r.at!.y)) : 0;
  for (const n of names) {
    if (!rects[n]) {
      const kind = placed.find((r) => r.name === n)?.kind ?? roomKind(n), side = Math.sqrt(SIZE[kind] * 16) * METRE, { w, d } = real[n] ?? { w: side, d: side };
      rects[n] = { x, y: back - d, w, h: d, kind };
      x += w;
    }
    sizes[n] = real[n] ?? { w: rects[n]!.w, d: rects[n]!.h, from: plan?.rooms[n] && plan.wideFrom === "printed" ? "scaled" : "usual" };
  }
  return { boxes: squared(rects), sizes, rects };
}

type Placed = Pick<Inspection, "layout" | "floorPlan" | "items" | "rooms" | "sizes">;
export const roomNames = (i: Pick<Inspection, "items" | "rooms">) => [...new Set([...i.rooms, ...i.items.map((x) => x.room)])].filter((n) => i.items.some((x) => x.room === n));
/** The floor a person put together or drew. Null means nobody has, and the map is an example. */
export function floorOf(i: Placed): Floor | null {
  if (i.layout?.flat().some((r) => r.at)) return floorOfPlaces(roomNames(i), i.layout.flat(), i.sizes, i.floorPlan);
  if (i.layout?.length) return floorOfRows(rowsOfFloor(roomNames(i), i.layout), i.sizes);
  return i.floorPlan && Object.keys(i.floorPlan.rooms).length ? floorOfPlan(roomNames(i), i.floorPlan, i.sizes) : null;
}
export const drawnOf = (i: Placed): Record<string, Box> | null => floorOf(i)?.boxes ?? null;
/** The size of a room as words, when it is known. A usual size is never passed off as a real one. */
export function saidSize(i: Placed & Pick<Inspection, "units">, room: string): string {
  const size = floorOf(i)?.sizes[room];
  return !size || size.from === "usual" ? "" : `${size.from === "scaled" ? "About " : ""}${sizeText(size, i.units ?? "m")}`;
}

// ------------------------------------------------------------------ moving and resizing. All in metres, and no room ever lies over another.

const HAIR = 1e-6, WAY_IN = 0.9; // rooms share at least this much wall, so a door fits
const LINES_UP = 0.35; // this close to a wall, a room lines up with it
export const LEAST = 1;
export type Side = "left" | "right" | "back" | "front";
/** A wall that lines up with another one. */
export interface Guide { x1: number; y1: number; x2: number; y2: number }

const clash = (a: Box, b: Box) => overlap(a.x, a.w, b.x, b.w) > HAIR && overlap(a.y, a.h, b.y, b.h) > HAIR;
/** How much wall two rooms share. */
const shared = (a: Box, b: Box) => {
  const x = overlap(a.x, a.w, b.x, b.w), y = overlap(a.y, a.h, b.y, b.h);
  return Math.abs(x) < HAIR ? Math.max(0, y) : Math.abs(y) < HAIR ? Math.max(0, x) : 0;
};
const others = (rects: Rects, name: string) => Object.entries(rects).filter(([n]) => n !== name).map(([, r]) => r);

/** The nearest place to `want` where a room touches another and covers none. It lines up with a wall when one is close. */
export function landing(rects: Rects, name: string, want: { x: number; y: number }): Box | null {
  const me = rects[name]!, rest = others(rects, name);
  const along = (at: "x" | "y", long: "w" | "h") => [...new Set([want[at], ...rest.flatMap((o) => [o[at], o[at] + o[long], o[at] - me[long], o[at] + o[long] - me[long]])])]
    .map((v) => ({ v, off: Math.abs(v - want[at]) + (v === want[at] ? LINES_UP : 0) }));
  const xs = along("x", "w"), ys = along("y", "h");
  let best: Box | null = null, least = Infinity;
  for (const x of xs) for (const y of ys) {
    const cost = Math.hypot(x.off, y.off);
    if (cost >= least) continue;
    const at = { ...me, x: x.v, y: y.v };
    if (rest.some((o) => clash(at, o)) || !rest.some((o) => shared(at, o) >= Math.min(WAY_IN, me.w, me.h, o.w, o.h) - HAIR)) continue;
    best = at; least = cost;
  }
  return best;
}

/** The walls of a room that run in one line with a wall of another room. */
export function guides(rects: Rects, name: string): Guide[] {
  const me = rects[name]!, out: Guide[] = [];
  for (const [at, long, other, across] of [["x", "w", "y", "h"], ["y", "h", "x", "w"]] as const) for (const edge of [me[at], me[at] + me[long]]) {
    const same = others(rects, name).filter((o) => Math.abs(o[at] - edge) < 1e-3 || Math.abs(o[at] + o[long] - edge) < 1e-3);
    if (!same.length) continue;
    const from = Math.min(...[me, ...same].map((r) => r[other])), to = Math.max(...[me, ...same].map((r) => r[other] + r[across]));
    out.push(at === "x" ? { x1: edge, x2: edge, y1: from, y2: to } : { y1: edge, y2: edge, x1: from, x2: to });
  }
  return out;
}

/** Two rooms trade places. Where both sizes are only estimates they trade those too, so the floor stays closed. Null when they can't. */
export function swap(rects: Rects, a: string, b: string, sizes: Floor["sizes"]): Rects | null {
  const A = rects[a]!, B = rects[b]!, put = (r: Box, kind: Box["kind"]): Box => ({ x: r.x, y: r.y, w: r.w, h: r.h, ...(kind && { kind }) });
  if (sizes[a]?.from === "usual" && sizes[b]?.from === "usual") return { ...rects, [a]: put(B, A.kind), [b]: put(A, B.kind) };
  const { [a]: _a, [b]: _b, ...rest } = rects;
  const first = landing({ ...rest, [a]: A }, a, B);
  const next = first && landing({ ...rest, [a]: first, [b]: B }, b, A);
  return next && { ...rects, [a]: first, [b]: next };
}

/** Moves one wall of a room out (or in, with less than nothing). Rooms in its way are pushed along and rooms on that wall come with it, all at their own size. */
export function resize(rects: Rects, name: string, side: Side, by: number): Rects {
  const [at, long] = side === "left" || side === "right" ? (["x", "w"] as const) : (["y", "h"] as const);
  // Every side is worked out as if it were the far one.
  const turned = (all: Rects): Rects => (side === "right" || side === "front" ? all : Object.fromEntries(Object.entries(all).map(([n, r]) => [n, { ...r, [at]: -r[at] - r[long] }])));
  const out = turned(Object.fromEntries(Object.entries(rects).map(([n, r]) => [n, { ...r }])));
  const me = out[name]!, end = me[at] + me[long], long_ = Math.min(LONGEST, Math.max(Math.min(LEAST, me[long]), me[long] + by)), moved = long_ - me[long];
  if (moved < 0) {
    const pulled = new Set<string>(), edge = [[me, end] as const];
    for (const [r, wall] of edge) for (const [n, o] of Object.entries(out)) if (n !== name && !pulled.has(n) && Math.abs(o[at] - wall) < HAIR && shared(r, o) > HAIR) { pulled.add(n); edge.push([o, o[at] + o[long]]); }
    const next: Rects = Object.fromEntries(Object.entries(out).map(([n, o]) => [n, n === name ? { ...o, [long]: long_ } : pulled.has(n) ? { ...o, [at]: o[at] + moved } : o]));
    const all = Object.values(next);
    return turned(all.some((a, i) => all.slice(i + 1).some((b) => clash(a, b))) ? { ...out, [name]: { ...me, [long]: long_ } } : next);
  }
  me[long] = long_;
  const queue = [name];
  for (const n of queue) for (const [m, o] of Object.entries(out)) if (m !== n && clash(out[n]!, o)) { o[at] = out[n]![at] + out[n]![long]; queue.push(m); }
  return turned(out);
}

/** How far a wall moves: to the line of another wall when that is close, or else to a round length. */
export function wallStep(rects: Rects, name: string, side: Side, by: number, grid: number): number {
  const me = rects[name]!, [at, long] = side === "left" || side === "right" ? (["x", "w"] as const) : (["y", "h"] as const);
  const far = side === "right" || side === "front", sign = far ? 1 : -1, edge = far ? me[at] + me[long] : me[at];
  const near = others(rects, name).flatMap((o) => [o[at], o[at] + o[long]]).map((v) => (v - edge) * sign).filter((d) => Math.abs(d - by) < LINES_UP / 2 && Math.abs(d) > HAIR).sort((a, b) => Math.abs(a - by) - Math.abs(b - by))[0];
  return near ?? Math.round((me[long] + by) / grid) * grid - me[long];
}

/** One step with a button: past the room on that side, or further out along the floor. Gives the same floor back when there is nowhere to go. */
export function nudge(rects: Rects, name: string, side: Side, sizes: Floor["sizes"]): Rects {
  const me = rects[name]!, far = side === "right" || side === "front", [at, long] = side === "left" || side === "right" ? (["x", "w"] as const) : (["y", "h"] as const);
  const beside = Object.entries(rects).filter(([n, o]) => n !== name && shared(me, o) > HAIR && Math.abs(far ? o[at] - me[at] - me[long] : o[at] + o[long] - me[at]) < HAIR).sort(([, a], [, b]) => shared(me, b) - shared(me, a))[0];
  if (beside) return swap(rects, name, beside[0], sizes) ?? rects;
  const to = landing(rects, name, { x: me.x, y: me.y, [at]: me[at] + (far ? 1 : -1) });
  return to && Math.hypot(to.x - me.x, to.y - me.y) > 0.01 ? { ...rects, [name]: to } : rects;
}

export const placesOf = (rects: Rects): Rows => Object.entries(rects).map(([name, { kind, x, y, w, h }]) => [{ name, kind: kind ?? roomKind(name), size: "m", at: { x, y, w, h } }]);
