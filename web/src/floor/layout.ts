import type { Box, Inspection, PlacedRoom, RoomSize } from "../../../shared/types.ts";
import { roomKind } from "../art/kind.ts";
import { planOf, SHAPE, SIZE } from "./plan.ts";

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

/** Where every room is, as on a square picture: x runs right and y runs down, from the back. */
export function boxesOf(rows: Rows): Record<string, Box> {
  const area = (r: PlacedRoom) => SIZE[r.kind] * SCALE[r.size] * 16;
  const sum = (row: PlacedRoom[]) => row.reduce((n, r) => n + area(r), 0);
  const W = Math.sqrt(rows.reduce((n, row) => n + sum(row), 0) * SHAPE) || 1;
  const deep = rows.map((row) => Math.max(LEAST_DEEP, sum(row) / W));
  const H = deep.reduce((a, b) => a + b, 0), most = Math.max(W, H);
  const out: Record<string, Box> = {};
  let y = H;
  rows.forEach((row, n) => {
    y -= deep[n]!;
    let x = 0;
    for (const r of row) {
      const w = (W * area(r)) / sum(row);
      out[r.name] = { x: x / most, y: y / most, w: w / most, h: deep[n]! / most, kind: r.kind };
      x += w;
    }
  });
  return out;
}

/** The rooms where a person put them: on this floor, or on their own drawing. Null means the example. */
export function drawnOf(i: Pick<Inspection, "layout" | "floorPlan" | "items" | "rooms">): Record<string, Box> | null {
  if (i.layout?.length) return boxesOf(rowsOfFloor([...new Set([...i.rooms, ...i.items.map((x) => x.room)])].filter((n) => i.items.some((x) => x.room === n)), i.layout));
  return i.floorPlan && Object.keys(i.floorPlan.rooms).length ? i.floorPlan.rooms : null;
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
