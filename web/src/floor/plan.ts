import { roomKind, type RoomKind } from "../art/kind.ts";
import type { Box } from "../../../shared/types.ts";
import about from "./fixtures.json" with { type: "json" };

/* The floor of an apartment, worked out from the names of its rooms. No 3D in here, so it can be tested on its own.
   x runs right, y runs up the plan towards the back wall, z is height. A room drawn in Blender is 4 by 4. */

export type Point = { x: number; y: number; z: number };
export interface Rect { name: string; kind: RoomKind; x: number; y: number; w: number; h: number } // x and y are the front left corner
export interface Plan { rooms: Rect[]; w: number; h: number }

type Fixture = [cx: number, cy: number, hx: number, hy: number, top: number];
type Spot = [part: string, x: number, y: number, z: number];
export const FIXTURES = about as unknown as Record<RoomKind, { parts: Record<string, Fixture>; marks: Record<string, Spot> }>;

export const SIZE: Record<RoomKind, number> = { living: 1.45, bedroom: 1.3, kitchen: 1.2, dining: 1, office: 0.9, room: 0.9, bathroom: 0.85, entrance: 0.8, balcony: 0.8, laundry: 0.6 };
export const SHAPE = 1.06; // how wide the whole floor is for its depth: it has to suit a phone and a laptop

/**
 * Rows of rooms, from the front door back, in the order someone walks them. Every row is as wide as the floor, and the rows are
 * broken where the rooms come out closest to square. The result is an example of a layout, never the real one.
 */
export function planOf(names: readonly string[], drawn?: Record<string, Box> | null): Plan {
  if (drawn && names.length && names.every((n) => drawn[n])) return fromDrawing(names, drawn);
  const rooms = names.map((name) => ({ name, kind: roomKind(name) }));
  if (!rooms.length) return { rooms: [], w: 4, h: 4 };
  const area = rooms.map((r) => SIZE[r.kind] * 16);
  const total = area.reduce((a, b) => a + b, 0);
  const W = Math.sqrt(total * SHAPE);
  const cost = (from: number, to: number) => {
    const sum = area.slice(from, to).reduce((a, b) => a + b, 0), h = sum / W;
    return area.slice(from, to).reduce((c, a) => c + Math.log(a / h / h) ** 2, 0);
  };
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }];
  for (let to = 1; to <= rooms.length; to++) {
    best[to] = { cost: Infinity, from: 0 };
    for (let from = 0; from < to; from++) {
      const c = best[from]!.cost + cost(from, to);
      if (c < best[to]!.cost) best[to] = { cost: c, from };
    }
  }
  const breaks: [number, number][] = [];
  for (let to = rooms.length; to > 0; to = best[to]!.from) breaks.unshift([best[to]!.from, to]);
  const out: Rect[] = [];
  let y = 0;
  breaks.forEach(([from, to], n) => {
    const h = area.slice(from, to).reduce((a, b) => a + b, 0) / W;
    let x = 0;
    const row = rooms.slice(from, to).map((r, i) => ({ r, w: area[from + i]! / h }));
    // Every other row runs the other way, so the walk goes round the floor and not back across it.
    for (const { r, w } of n % 2 ? row.reverse() : row) { out.push({ ...r, x, y, w, h }); x += w; }
    y += h;
  });
  return { rooms: names.map((n) => out.find((r) => r.name === n)!), w: W, h: y };
}

/** Rooms where a person put them on their own floor plan. There y runs down, as it does on a picture. */
function fromDrawing(names: readonly string[], drawn: Record<string, Box>): Plan {
  const boxes = names.map((name) => ({ name, ...drawn[name]! }));
  const left = Math.min(...boxes.map((b) => b.x)), top = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.w)), foot = Math.max(...boxes.map((b) => b.y + b.h));
  const k = Math.sqrt((names.length * 16) / boxes.reduce((a, b) => a + b.w * b.h, 0));
  return {
    rooms: boxes.map((b) => ({ name: b.name, kind: b.kind ?? roomKind(b.name), x: (b.x - left) * k, y: (foot - b.y - b.h) * k, w: b.w * k, h: b.h * k })),
    w: (right - left) * k, h: (foot - top) * k,
  };
}

const EDGE = 0.1; // half a wall
export const scaleOf = (r: Rect) => Math.min(1.15, (Math.min(r.w, r.h) - EDGE) / 4);

/** Where a fixture stands in a room of another size: what stood against a wall still does. */
export function placePart(r: Rect, [cx, cy, hx, hy]: Fixture): { x: number; y: number } {
  const s = scaleOf(r);
  const slide = (c: number, half: number, size: number) => (half >= 2 ? 0 : Math.max(-1, Math.min(1, c / (2 - half)))) * Math.max(0, size / 2 - EDGE - half * s);
  return { x: r.x + r.w / 2 + slide(cx, hx, r.w), y: r.y + r.h / 2 + slide(cy, hy, r.h) };
}
function atMark(r: Rect, name: string): Point | null {
  const { parts, marks } = FIXTURES[r.kind];
  const m = marks[name], part = m && parts[m[0]];
  if (!m || !part) return null;
  const at = placePart(r, part), s = scaleOf(r);
  return { x: at.x + (m[1] - part[0]) * s, y: at.y + (m[2] - part[1]) * s, z: m[3] * s };
}

/* Which fixture an item's words are about. The first rule that has a place in this kind of room wins. */
const RULES: [RegExp, string | ((r: Rect) => Point)][] = [
  [/\b(smoke|carbon|co|alarm|detector|sprinkler)\b/, (r) => inRoom(r, 0.32, 0.6, 1.7)],
  [/\b(fan|vent|hood|exhaust|air con\w*)\b/, (r) => inRoom(r, 0.72, 0.55, 1.75)],
  [/\bceilings?\b/, (r) => inRoom(r, 0.5, 0.42, 1.8)],
  [/\b(railings?|balustrade|guard ?rail|banister)\b/, (r) => inRoom(r, 0.55, 0.02, 0.85)],
  [/\b(floor\w*|carpets?|laminate|vinyl|hardwood|parquet|deck\w*|rug)\b/, (r) => inRoom(r, 0.42, 0.2, 0.05)],
  [/\b(dish ?washers?)\b/, "dishwasher"],
  [/\b(fridges?|refrigerators?|freezers?)\b/, "fridge"],
  [/\b(stoves?|ovens?|ranges?|cookers?|hobs?|cooktops?|microwaves?)\b/, "stove"],
  [/\b(taps?|faucets?|mixer)\b/, "tap"],
  [/\b(sinks?|basins?|vanity|vanities)\b/, "sink"],
  [/\bmirrors?\b/, "mirror"],
  [/\b(towels?|rails?|hooks?)\b/, "towel"],
  [/\b(bath ?tubs?|tubs?|showers?|baths?)\b/, "tub"],
  [/\b(toilets?|wc)\b/, "toilet"],
  [/\b(tiles?|tiling|grout)\b/, "tiles"],
  [/\b(counter\w*|worktops?|benchtops?)\b/, "counter"],
  [/\b(cabinets?|cupboards?|drawers?|pantry)\b/, "cabinet"],
  [/\b(washers?|washing|laundry)\b/, "washer"],
  [/\bdryers?\b/, "dryer"],
  [/\b(closets?|wardrobes?|storage)\b/, "closet"],
  [/\b(heaters?|heating|radiators?|baseboards?|thermostat)\b/, "heater"],
  [/\b(windows?|blinds?|curtains?|sills?|screens?)\b/, "window"],
  [/\b(lights?|lamps?|lighting|fixtures?|bulbs?)\b/, "light"],
  [/\b(doors?|locks?|intercom|peephole)\b/, "door"],
  [/\b(hooks?|coat\w*)\b/, "hooks"],
  [/\b(walls?|paint\w*|plaster|drywall)\b/, (r) => inRoom(r, 0.86, 0.98, 0.75)],
];
/** A point in a room by share of its width and depth. */
export const inRoom = (r: Rect, fx: number, fy: number, z: number): Point => ({ x: r.x + r.w * fx, y: r.y + r.h * fy, z: z * scaleOf(r) });

/**
 * Where to draw an item's mark. A place a person chose always wins. Otherwise it is on the fixture its words name, and
 * `known` is false when no fixture fits: then the mark only says "somewhere in this room".
 */
export function spotOf(r: Rect, item: { name: string; spot?: { x: number; y: number } | null }): Point & { known: boolean } {
  if (item.spot) return { ...inRoom(r, item.spot.x, 1 - item.spot.y, 0.3), known: true };
  const words = item.name.toLowerCase();
  for (const [test, where] of RULES) {
    if (!test.test(words)) continue;
    const at = typeof where === "string" ? atMark(r, where) : where(r);
    if (at) return { ...at, known: true };
  }
  return { ...inRoom(r, 0.5, 0.3, 0.3), known: false };
}

// ------------------------------------------------------------------ walls

export interface Wall { room: string; x: number; y: number; w: number; h: number; tall: number }
const THICK = 0.14, OUTER = 1.12, INNER = 0.82, CURB = 0.2, DOOR = 1.05;
const near = (a: number, b: number) => Math.abs(a - b) < 0.12;

/** Each room has its back and left wall, and a low edge where nothing stands in front of it, so nothing hides behind a wall. */
export function wallsOf({ rooms }: Plan): Wall[] {
  const open = doorways(rooms);
  const out: Wall[] = [];
  const line = (r: Rect, along: "x" | "y", at: number, from: number, to: number, tall: number) => {
    const gap = open.find((d) => d.along === along && near(d.at, at) && d.mid > from && d.mid < to);
    const pieces = gap ? [[from, gap.mid - DOOR / 2], [gap.mid + DOOR / 2, to]] : [[from, to]];
    for (const [a, b] of pieces as [number, number][]) {
      if (b - a < 0.05) continue;
      out.push(along === "x" ? { room: r.name, x: a - THICK / 2, y: at - THICK / 2, w: b - a + THICK, h: THICK, tall } : { room: r.name, x: at - THICK / 2, y: a - THICK / 2, w: THICK, h: b - a + THICK, tall });
    }
  };
  for (const r of rooms) {
    const out4 = r.kind === "balcony";
    const above = rooms.filter((o) => near(o.y, r.y + r.h) && overlap(o.x, o.w, r.x, r.w) > 0.1);
    const before = rooms.filter((o) => near(o.x + o.w, r.x) && overlap(o.y, o.h, r.y, r.h) > 0.1);
    const below = rooms.some((o) => near(o.y + o.h, r.y) && overlap(o.x, o.w, r.x, r.w) > 0.1);
    const after = rooms.some((o) => near(o.x, r.x + r.w) && overlap(o.y, o.h, r.y, r.h) > 0.1);
    if (!(out4 && !above.length)) line(r, "x", r.y + r.h, r.x, r.x + r.w, above.length ? INNER : OUTER);
    if (!(out4 && !before.length)) line(r, "y", r.x, r.y, r.y + r.h, before.length ? INNER : OUTER);
    if (!below && !out4) line(r, "x", r.y, r.x, r.x + r.w, CURB);
    if (!after && !out4) line(r, "y", r.x + r.w, r.y, r.y + r.h, CURB);
  }
  return out;
}
export const overlap = (a: number, aw: number, b: number, bw: number) => Math.min(a + aw, b + bw) - Math.max(a, b);

/** The sides of a balcony with no room against them. A railing goes there. */
export function railsOf({ rooms }: Plan): { room: string; from: [number, number]; to: [number, number] }[] {
  return rooms.filter((r) => r.kind === "balcony").flatMap((r) => {
    const free = (test: (o: Rect) => boolean) => !rooms.some((o) => o !== r && test(o));
    const across = (o: Rect) => overlap(o.x, o.w, r.x, r.w) > 0.1, deep = (o: Rect) => overlap(o.y, o.h, r.y, r.h) > 0.1;
    const i = 0.08, [l, b, R, t] = [r.x + i, r.y + i, r.x + r.w - i, r.y + r.h - i];
    const sides: [boolean, [number, number], [number, number]][] = [
      [free((o) => near(o.y, r.y + r.h) && across(o)), [l, t], [R, t]], [free((o) => near(o.y + o.h, r.y) && across(o)), [l, b], [R, b]],
      [free((o) => near(o.x + o.w, r.x) && deep(o)), [l, b], [l, t]], [free((o) => near(o.x, r.x + r.w) && deep(o)), [R, b], [R, t]],
    ];
    return sides.filter(([yes]) => yes).map(([, from, to]) => ({ room: r.name, from, to }));
  });
}

type Doorway = { along: "x" | "y"; at: number; mid: number };
/** One way into every room, starting at the first one, where no furniture stands in it. */
function doorways(rooms: readonly Rect[]): Doorway[] {
  const doors: Doorway[] = [];
  const reached = new Set(rooms.slice(0, 1));
  for (let more = true; more; ) {
    more = false;
    for (const a of reached) for (const b of rooms) {
      if (reached.has(b)) continue;
      const door = between(a, b);
      if (!door) continue;
      doors.push(door); reached.add(b); more = true;
    }
  }
  return doors;
}
function between(a: Rect, b: Rect): Doorway | null {
  const along = near(a.y + a.h, b.y) || near(b.y + b.h, a.y) ? "x" : near(a.x + a.w, b.x) || near(b.x + b.w, a.x) ? "y" : null;
  if (!along) return null;
  const [p, w] = along === "x" ? (["x", "w"] as const) : (["y", "h"] as const);
  const from = Math.max(a[p], b[p]), to = Math.min(a[p] + a[w], b[p] + b[w]);
  if (to - from < DOOR + 0.3) return null;
  const at = along === "x" ? (near(a.y + a.h, b.y) ? b.y : a.y) : near(a.x + a.w, b.x) ? b.x : a.x;
  const blocked = (mid: number) => [a, b].reduce((sum, r) => sum + Object.values(FIXTURES[r.kind].parts).filter((f) => {
    if (f[4] < 0.1) return false;
    const c = placePart(r, f), s = scaleOf(r), reach = 0.55;
    const [u, v, hu, hv] = along === "x" ? [c.x, c.y, f[2] * s, f[3] * s] : [c.y, c.x, f[3] * s, f[2] * s];
    return Math.abs(u - mid) < hu + DOOR / 2 - 0.1 && Math.abs(v - at) < hv + reach;
  }).length, 0);
  let best = { mid: (from + to) / 2, cost: Infinity };
  for (let i = 0; i <= 12; i++) {
    const mid = from + DOOR / 2 + 0.12 + ((to - from - DOOR - 0.24) * i) / 12;
    const cost = blocked(mid) + Math.abs(mid - (from + to) / 2) * 0.01;
    if (cost < best.cost) best = { mid, cost };
  }
  return { along, at, mid: best.mid };
}

// ------------------------------------------------------------------ the camera, as plain sums, so marks are in place before any 3D has loaded

export interface View { turn: number; tilt: number } // both in degrees. tilt 90 looks straight down
/** From the front right. In a tall box it looks further down, so the floor fills more of it. */
export const frontOf = (width: number, height: number): View => ({ turn: width < height * 0.95 ? 21 : 27, tilt: Math.max(48, Math.min(62, 48 + (height / Math.max(1, width) - 0.75) * 32)) });
export const ABOVE: View = { turn: 0, tilt: 89.9 };
export interface Lens { at: (p: Point) => { x: number; y: number }; floor: (x: number, y: number) => { x: number; y: number }; scale: number; mid: { x: number; y: number }; turn: number; tilt: number; shift: { x: number; y: number } }

/** Fits the floor into `width` by `height` and says where each point of it lands, in pixels. */
export function lensOf(plan: Plan, view: View, width: number, height: number, pad = 14, room?: Rect | null): Lens {
  const a = (view.turn * Math.PI) / 180, e = (view.tilt * Math.PI) / 180;
  const mid = { x: plan.w / 2, y: plan.h / 2 };
  // The camera stands to the front and right. `right` and `up` are the directions of the picture.
  const raw = (p: Point) => {
    const x = p.x - mid.x, y = p.y - mid.y;
    return { x: x * Math.cos(a) + y * Math.sin(a), y: (-x * Math.sin(a) + y * Math.cos(a)) * Math.sin(e) + p.z * Math.cos(e) };
  };
  const box = room ?? { x: 0, y: 0, w: plan.w, h: plan.h };
  const corners = [0, 1].flatMap((i) => [0, 1].flatMap((j) => [-0.3, room ? 1.4 : 1.3].map((z) => raw({ x: box.x + box.w * i, y: box.y + box.h * j, z }))));
  const xs = corners.map((c) => c.x), ys = corners.map((c) => c.y);
  const [l, r, b, t] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.max(1, Math.min((width - pad * 2) / (r - l), (height - pad * 2) / (t - b)));
  const shift = { x: (l + r) / 2, y: (b + t) / 2 };
  return lensAt(plan, view, width, height, scale, shift);
}

/** The camera at a chosen size and place. `shift` is what stands in the middle of the picture. */
export function lensAt(plan: Plan, view: View, width: number, height: number, scale: number, shift: { x: number; y: number }): Lens {
  const a = (view.turn * Math.PI) / 180, e = (view.tilt * Math.PI) / 180;
  const mid = { x: plan.w / 2, y: plan.h / 2 };
  const raw = (p: Point) => {
    const x = p.x - mid.x, y = p.y - mid.y;
    return { x: x * Math.cos(a) + y * Math.sin(a), y: (-x * Math.sin(a) + y * Math.cos(a)) * Math.sin(e) + p.z * Math.cos(e) };
  };
  return {
    scale, mid, turn: a, tilt: e, shift,
    at: (p) => { const q = raw(p); return { x: width / 2 + (q.x - shift.x) * scale, y: height / 2 - (q.y - shift.y) * scale }; },
    floor: (px, py) => { // the other way: a place on the picture, on the floor
      const u = (px - width / 2) / scale + shift.x, v = (-(py - height / 2) / scale + shift.y) / Math.sin(e);
      return { x: u * Math.cos(a) - v * Math.sin(a) + mid.x, y: u * Math.sin(a) + v * Math.cos(a) + mid.y };
    },
  };
}

/** Where in its room a name can stand, by share of its width and depth, the best place first. */
export const NAME_SPOTS = [[0.5, 0.1], [0.3, 0.1], [0.7, 0.1], [0.5, 0.32], [0.25, 0.35], [0.75, 0.35], [0.5, 0.55], [0.25, 0.6], [0.75, 0.6], [0.5, 0.8]] as const;

/** The same, further into the room, so on paper a name never seems to belong to the next one. */
export const DEEP_SPOTS = [[0.5, 0.45], [0.3, 0.45], [0.7, 0.45], [0.5, 0.65], [0.5, 0.28], [0.2, 0.55], [0.8, 0.55], [0.3, 0.28], [0.7, 0.28]] as const;

/** Marks that would cover each other move apart a little, and no further than they have to. */
export function spread(points: { x: number; y: number }[], gap: number): { x: number; y: number }[] {
  const out = points.map((p, i) => ({ x: p.x + Math.cos(i * 2.4) * 0.01, y: p.y + Math.sin(i * 2.4) * 0.01 }));
  for (let turn = 0; turn < 40; turn++) {
    let moved = false;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const a = out[i]!, b = out[j]!, dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      if (d >= gap) continue;
      const push = (gap - d) / 2 / d;
      a.x -= dx * push; a.y -= dy * push; b.x += dx * push; b.y += dy * push; moved = true;
    }
    if (!moved) break;
  }
  return out;
}
