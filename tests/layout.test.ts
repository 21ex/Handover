import { describe, expect, it } from "vitest";
import type { Inspection } from "../shared/types.ts";
import { boxesOf, change, drawnOf, MOST_IN_ROW, moveTo, rowsOfFloor, step, type Rows } from "../web/src/floor/layout.ts";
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
  it("keeps every room once and leaves no gap, however rooms are moved, sized and changed", () => {
    let rows = rowsOfFloor(NAMES);
    for (let n = 0; n < 200; n++) {
      const name = NAMES[(n * 5) % NAMES.length]!;
      rows = step(rows, name, (["left", "back", "right", "front"] as const)[n % 4]!);
      if (n % 7 === 0) rows = change(rows, name, { size: (["s", "m", "l"] as const)[n % 3]!, kind: n % 2 ? "office" : "bedroom" });
      expect(names(rows).flat().sort()).toEqual([...NAMES].sort());
      expect(Math.max(...rows.map((r) => r.length))).toBeLessThanOrEqual(MOST_IN_ROW);
      const { plan, rooms } = area(rows);
      expect(rooms).toBeCloseTo(plan.w * plan.h, 4);
    }
  });
  it("puts a dropped room before, after or between, and does nothing when nothing would change", () => {
    const rows = rowsOfFloor(["A", "B", "C"], [[["A"], ["B"]].flat(), ["C"]].map((row) => row.map((name) => ({ name, kind: "room" as const, size: "m" as const }))));
    expect(names(moveTo(rows, "C", { row: 0, at: 1 }))).toEqual([["A", "C", "B"]]);
    expect(names(moveTo(rows, "A", { row: 0, at: 2 }))).toEqual([["B", "A"], ["C"]]);
    expect(names(moveTo(rows, "B", { between: 0 }))).toEqual([["B"], ["A"], ["C"]]);
    for (const drop of [{ row: 0, at: 0 }, { row: 0, at: 1 }]) expect(moveTo(rows, "A", drop)).toBe(rows);
    expect(moveTo(rows, "C", { between: 2 })).toBe(rows);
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
