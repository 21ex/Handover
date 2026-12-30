import { describe, expect, it } from "vitest";
import type { Inspection } from "../shared/types.ts";
import { boxesOf, drawnOf, floorOf, floorOfPlaces, floorOfRows, landing, LEAST, nudge, placesOf, resize, rowsOfFloor, swap, wallStep, type Rects, type Rows, type Side } from "../web/src/floor/layout.ts";
import { planOf } from "../web/src/floor/plan.ts";

const NAMES = ["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry closet", "Balcony"];
const names = (rows: Rows) => rows.map((row) => row.map((r) => r.name));
const area = (rows: Rows) => { const plan = planOf(rows.flat().map((r) => r.name), boxesOf(rows)); return { plan, rooms: plan.rooms.reduce((n, r) => n + r.w * r.h, 0) }; };

describe("a floor from ready-made rooms", () => {
  it("starts as the example, with every room once and no gaps", () => {
    const rows = rowsOfFloor(NAMES), { plan, rooms } = area(rows);
    expect(names(rows).flat().sort()).toEqual([...NAMES].sort());
    expect(rooms).toBeCloseTo(plan.w * plan.h, 5);
  });
  it("still fits when a room was added or is gone since it was saved", () => {
    const saved = rowsOfFloor(["Kitchen", "Den"]);
    expect(names(rowsOfFloor(["Kitchen", "Bedroom 2"], saved)).flat().sort()).toEqual(["Bedroom 2", "Kitchen"]);
  });
  it("wins over a drawing, and the ready-made room wins over the name", () => {
    const i = { rooms: ["Den"], items: [{ room: "Den" }], floorPlan: { photo: { width: 100, height: 100 }, rooms: { Den: { x: 0, y: 0, w: 0.1, h: 0.1 } } }, layout: [[{ name: "Den", kind: "bedroom", size: "m" }]] } as unknown as Inspection;
    expect(drawnOf(i)!.Den!.w).toBeGreaterThan(0.5);
    expect(planOf(["Den"], drawnOf(i)).rooms[0]!.kind).toBe("bedroom");
    expect(drawnOf({ ...i, layout: null, sizes: { Den: { w: 2, d: 4, from: "typed" } } })!.Den!.w).toBeCloseTo(0.5);
  });
});

describe("moving and resizing rooms", () => {
  const start = floorOfRows(rowsOfFloor(NAMES));
  const covers = (r: Rects) => { const all = Object.values(r); return all.some((a, i) => all.slice(i + 1).some((b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1e-6 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1e-6)); };
  const sides: Side[] = ["left", "back", "right", "front"];
  it("never puts one room over another, wherever rooms go and however big they get", () => {
    let rects = start.rects, sizes = start.sizes;
    for (let n = 0; n < 400; n++) {
      const name = NAMES[(n * 5) % NAMES.length]!, side = sides[(n * 3) % 4]!, was = rects;
      if (n % 3 === 0) { rects = resize(rects, name, side, ((n % 11) - 5) * 0.3); sizes = { ...sizes, [name]: { w: rects[name]!.w, d: rects[name]!.h, from: "typed" } }; }
      else if (n % 3 === 1) rects = nudge(rects, name, side, sizes);
      else { const at = landing(rects, name, { x: (n % 13) - 3, y: (n % 9) - 12 }); if (at) rects = { ...rects, [name]: at }; }
      expect(Object.keys(rects).sort()).toEqual([...NAMES].sort());
      expect(covers(rects)).toBe(false);
      // Only the room whose wall was moved changes its size, unless two estimates traded places.
      if (n % 3 !== 1) for (const o of NAMES) if (o !== name) expect([rects[o]!.w, rects[o]!.h]).toEqual([was[o]!.w, was[o]!.h]);
    }
  });
  it("lands beside another room and in line with it, so the floor doesn't have to be a square", () => {
    const rects: Rects = { A: { x: 0, y: 0, w: 4, h: 4 }, B: { x: 4, y: 0, w: 3, h: 3 } };
    expect(landing(rects, "B", { x: 4.2, y: 0.9 })).toMatchObject({ x: 4, y: 1 });
    expect(landing(rects, "B", { x: 0.2, y: 3.7 })).toMatchObject({ x: 0, y: 4 });
    expect(landing(rects, "B", { x: 30, y: 1 })!.x).toBe(4);
    expect(landing({ A: rects.A! }, "A", { x: 9, y: 9 })).toBeNull();
  });
  it("pushes the rooms in the way, brings the ones on the wall along, and keeps a least size", () => {
    const row: Rects = { A: { x: 0, y: 0, w: 4, h: 4 }, B: { x: 4, y: 0, w: 3, h: 4 }, C: { x: 7, y: 0, w: 2, h: 4 } };
    expect(resize(row, "A", "right", 1)).toMatchObject({ A: { w: 5 }, B: { x: 5, w: 3 }, C: { x: 8, w: 2 } });
    expect(resize(row, "A", "right", -1)).toMatchObject({ A: { w: 3 }, B: { x: 3 }, C: { x: 6 } });
    expect(resize(row, "C", "left", 1)).toMatchObject({ C: { x: 6, w: 3 }, B: { x: 3 }, A: { x: -1 } });
    expect(resize(row, "B", "right", -9).B!.w).toBe(LEAST);
    expect(wallStep({ ...row, D: { x: 0, y: 4, w: 4.52, h: 2 } }, "A", "right", 0.4, 0.1)).toBeCloseTo(0.52);
  });
  it("trades places: estimates trade sizes too, and a real size stays", () => {
    const [a, b] = ["Kitchen", "Bedroom"], S = start.sizes;
    expect(swap(start.rects, a!, b!, S)![a!]).toMatchObject({ x: start.rects[b!]!.x, w: start.rects[b!]!.w });
    const real = swap(start.rects, a!, b!, { ...S, [a!]: { w: 1, d: 1, from: "typed" } });
    if (real) { expect(real[a!]!.w).toBe(start.rects[a!]!.w); expect(covers(real)).toBe(false); }
  });
  it("comes back from a save the same, and a room added later stands beside the rest", () => {
    const i = { rooms: NAMES, items: NAMES.map((room) => ({ room })), layout: placesOf(start.rects) } as unknown as Inspection;
    for (const n of NAMES) for (const k of ["x", "y", "w", "h"] as const) expect(drawnOf(i)![n]![k]).toBeCloseTo(start.boxes[n]![k], 9);
    expect(floorOf(i)!.sizes.Kitchen!.from).toBe("usual");
    const more = floorOfPlaces([...NAMES, "Den"], placesOf(start.rects).flat());
    expect(more.rects.Den!.w).toBeGreaterThan(1);
    expect(covers(more.rects)).toBe(false);
  });
});
