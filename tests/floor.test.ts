import { describe, expect, test } from "vitest";
import { countTones, legendOf, markOf, marksOf } from "../shared/map.ts";
import type { Item } from "../shared/types.ts";
import { FIXTURES, frontOf, lensOf, overlap, placePart, planOf, railsOf, scaleOf, spotOf, spread, wallsOf } from "../web/src/floor/plan.ts";

const item = (name: string, room: string, before: number | null, after: number | null, more: Partial<Item> = {}): Item => ({
  id: `${room}/${name}`, number: 1, room, name, ageAtMoveIn: "", addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: "",
  moveIn: { rating: before, note: "", photos: [] } as Item["moveIn"],
  moveOut: { rating: after, note: "", photos: [], status: after === null ? "not_checked" : "rated", notCheckedReason: after === null ? "Snow" : "", via: "tap", enteredAt: "x" } as Item["moveOut"],
  ...more,
});
const decided = (label: "wear" | "damage" | "maintenance" | null) => ({ decision: { label, suggested: null, note: "", at: "x" } });
const SEVEN = ["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry closet", "Balcony"];

describe("what gets a mark", () => {
  test("a person's label is the colour, and a suggestion never is", () => {
    expect(markOf(item("Tap", "Kitchen", 4, 2, decided("maintenance")))).toMatchObject({ tone: "maintenance", suggested: null });
    expect(markOf(item("Tap", "Kitchen", 4, 2))).toMatchObject({ tone: "open" });
  });
  test("nothing changed, better, or a mark that turned out to be old: no mark", () => {
    expect(markOf(item("Tap", "Kitchen", 4, 4))).toBeNull();
    expect(markOf(item("Tap", "Kitchen", 2, 5))).toBeNull();
    expect(markOf(item("Tap", "Kitchen", 4, 4, decided(null)))).toBeNull();
  });
  test("a missing rating is grey, and an unsafe one says so", () => {
    expect(markOf(item("Floor", "Balcony", 4, null))!.tone).toBe("gap");
    expect(markOf(item("Railing", "Balcony", 4, 1))).toMatchObject({ unsafe: true, says: "Railing, Balcony, To decide, unsafe" });
    expect(markOf(item("Stairs", "Balcony", 2, 2))!.tone).toBe("fix");
  });
  test("not walked yet is not a mark", () => {
    const todo = item("Tap", "Kitchen", 4, null);
    todo.moveOut.status = "todo";
    expect(marksOf([todo])).toEqual([]);
  });
  test("the counts add up", () => {
    const marks = marksOf([item("a", "x", 5, 2, decided("damage")), item("b", "x", 5, 2, decided("damage")), item("c", "x", null, 3)]);
    expect(legendOf([{ ...marks[0]!, tone: "open", suggested: "damage" }, { ...marks[0]!, tone: "open", suggested: null }, marks[0]!]).map((k) => [k.name, k.count])).toEqual([["Damage", 1], ["Damage?", 1], ["To decide", 1]]);
    expect(countTones(marks).map((t) => [t.tone, t.count])).toEqual([["damage", 2], ["gap", 1]]);
  });
});

describe("the layout", () => {
  for (const names of [["Studio"], ["Kitchen", "Bedroom"], SEVEN, [...SEVEN, "Office", "Dining room", "Bedroom 2", "Den", "Storage"], Array.from({ length: 30 }, (_, i) => `Room ${i}`)]) {
    test(`${names.length} rooms fill the floor and never lie over each other`, () => {
      const plan = planOf(names);
      expect(plan.rooms.map((r) => r.name)).toEqual(names);
      const area = plan.rooms.reduce((a, r) => a + r.w * r.h, 0);
      expect(area).toBeCloseTo(plan.w * plan.h, 3);
      for (const a of plan.rooms) for (const b of plan.rooms) if (a !== b) expect(overlap(a.x, a.w, b.x, b.w) > 0.001 && overlap(a.y, a.h, b.y, b.h) > 0.001).toBe(false);
      for (const r of plan.rooms) expect(Math.max(r.w / r.h, r.h / r.w)).toBeLessThan(2.4);
    });
  }
  test("furniture stays inside its room, whatever its size", () => {
    for (const r of planOf([...SEVEN, "Office", "Dining room", "Attic"]).rooms) for (const [name, part] of Object.entries(FIXTURES[r.kind].parts)) {
      const at = placePart(r, part), s = scaleOf(r);
      expect(at.x - part[2] * s, `${r.name} ${name}`).toBeGreaterThan(r.x - 0.05);
      expect(at.x + part[2] * s, `${r.name} ${name}`).toBeLessThan(r.x + r.w + 0.05);
      expect(at.y - part[3] * s, `${r.name} ${name}`).toBeGreaterThan(r.y - 0.05);
      expect(at.y + part[3] * s, `${r.name} ${name}`).toBeLessThan(r.y + r.h + 0.05);
    }
  });
  test("every room has a wall or a railing, and one floor plan of your own is used as drawn", () => {
    const plan = planOf(SEVEN);
    for (const r of SEVEN) expect([...wallsOf(plan), ...railsOf(plan)].some((w) => w.room === r)).toBe(true);
    const own = planOf(["Kitchen", "Hall"], { Kitchen: { x: 0, y: 0, w: 0.5, h: 0.5 }, Hall: { x: 0.5, y: 0.5, w: 0.5, h: 0.5 } });
    const [kitchen, hall] = own.rooms;
    expect(kitchen!.y).toBeGreaterThan(hall!.y); // the top of a picture is the back of the floor
    expect(planOf(["Kitchen", "Hall"], { Kitchen: { x: 0, y: 0, w: 1, h: 1 } }).rooms).toHaveLength(2); // half a drawing isn't used
  });
});

describe("where a mark goes", () => {
  const plan = planOf(SEVEN);
  const room = (name: string) => plan.rooms.find((r) => r.name === name)!;
  test("on the fixture the words name", () => {
    for (const [name, where] of [["Tap", "Kitchen"], ["Dishwasher", "Kitchen"], ["Fridge and stove", "Kitchen"], ["Bathtub and tiles", "Bathroom"], ["Sink and mirror", "Bathroom"], ["Towel bar", "Bathroom"], ["Baseboard heater", "Living room"], ["Window and blinds", "Living room"], ["Door", "Bedroom"], ["Closet", "Bedroom"], ["Washer and dryer", "Laundry closet"], ["Railing", "Balcony"], ["Ceiling", "Bathroom"], ["Smoke alarm", "Entrance"]] as const) {
      const r = room(where), at = spotOf(r, { name });
      expect(at.known, name).toBe(true);
      expect(at.x).toBeGreaterThan(r.x - 0.1); expect(at.x).toBeLessThan(r.x + r.w + 0.1);
      expect(at.y).toBeGreaterThan(r.y - 0.1); expect(at.y).toBeLessThan(r.y + r.h + 0.1);
    }
  });
  test("somewhere in the room when nothing fits, and where a person put it when they did", () => {
    expect(spotOf(room("Kitchen"), { name: "Doodad" }).known).toBe(false);
    const r = room("Kitchen"), at = spotOf(r, { name: "Tap", spot: { x: 0.25, y: 0 } });
    expect(at).toMatchObject({ known: true }); expect(at.x).toBeCloseTo(r.x + r.w / 4); expect(at.y).toBeCloseTo(r.y + r.h);
  });
  test("the camera fits the floor, and a place on the picture leads back to the floor", () => {
    for (const [w, h] of [[360, 420], [1200, 700], [220, 300]] as const) {
      const lens = lensOf(plan, frontOf(w, h), w, h);
      for (const x of [0, plan.w]) for (const y of [0, plan.h]) {
        const p = lens.at({ x, y, z: 0 });
        expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(w); expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(h);
        const back = lens.floor(p.x, p.y);
        expect(back.x).toBeCloseTo(x, 4); expect(back.y).toBeCloseTo(y, 4);
      }
    }
  });
  test("marks on one spot move apart", () => {
    const out = spread(Array.from({ length: 6 }, () => ({ x: 100, y: 100 })), 25);
    for (const a of out) for (const b of out) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
  });
});
