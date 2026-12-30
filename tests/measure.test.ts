import { describe, expect, it } from "vitest";
import { cleanBoxes, measured } from "../server/ai/plan.ts";
import { fits, lengthText, readLength } from "../shared/measure.ts";
import { floorOfPlaces, floorOfPlan, floorOfRows, placesOf, rowsOfFloor, type Floor, type Sizes } from "../web/src/floor/layout.ts";

const FT = 0.3048;
const photo = { id: "p", file: "p.png", width: 1000, height: 800 } as never;
/** No two rooms stand on the same place, and every room has some size. */
function tidy({ boxes }: Floor) {
  const all = Object.entries(boxes);
  for (const [a, p] of all) {
    expect(Math.min(p.w, p.h), a).toBeGreaterThan(0.01);
    for (const [b, q] of all) if (a < b) expect(Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x) > 1e-6 && Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y) > 1e-6, `${a} over ${b}`).toBe(false);
  }
}

describe("lengths", () => {
  it.each([["3.6", "m", 3.6], ["3,60 m", "m", 3.6], ["360 cm", "m", 3.6], ["3600mm", "ft", 3.6], ["12", "ft", 12 * FT], ["12'6\"", "m", 12.5 * FT], ["12′ 6″", "ft", 12.5 * FT], ["12 ft 6 in", "m", 12.5 * FT], ["12'-6 1/2\"", "ft", (12 + 6.5 / 12) * FT], ["11-10", "ft", (11 + 10 / 12) * FT], ["11.5'", "ft", 11.5 * FT]] as const)("reads %s in %s", (text, units, metres) => expect(readLength(text, units)).toBeCloseTo(metres, 6));
  it("doesn't guess at something else", () => { for (const t of ["", "wide", "3 x 4", "-2", "12''6'"]) expect(readLength(t, "m")).toBeNull(); });
  it("reads back what it writes, in both", () => {
    for (let m = 0.5; m <= 30; m += 0.137) { expect(readLength(lengthText(m, "m"), "m")).toBeCloseTo(m, 2); expect(Math.abs(readLength(lengthText(m, "ft"), "ft")! - m)).toBeLessThanOrEqual(0.0128); }
    expect(lengthText(12 * FT - 0.001, "ft")).toBe("12′0″");
    expect([0.4, 31, NaN, null].map(fits)).toEqual([false, false, false, false]);
  });
});

describe("sizes from a drawing", () => {
  const seen = { unit: "ft" as const, picture_metres: 0, scale_from: "printed" as const, rooms: [
    { name: "Bedroom", left: 0, top: 0, right: 50, bottom: 40, across: "16'0\"", down: "10'3\"" },
    { name: "Kitchen", left: 50, top: 0, right: 100, bottom: 40, across: "10'0\"", down: "16'0\"" }, // the wrong way round
    { name: "Hall", left: 0, top: 40, right: 100, bottom: 60, across: "", down: "" },
  ] };
  const read = measured(seen, ["Bedroom", "Kitchen", "Hall"], photo);
  it("puts the longer number on the longer side, and only gives sizes that are printed", () => {
    expect(read.sizes.Kitchen!.w).toBeCloseTo(16 * FT);
    expect(read.sizes.Hall).toBeUndefined();
    expect(read.units).toBe("ft");
  });
  it("measures the other rooms with the scale of the drawing", () => {
    expect(read.wide! / FT).toBeCloseTo(32, 0);
    const floor = floorOfPlan(["Bedroom", "Kitchen", "Hall"], { photo, ...read }, read.sizes);
    expect(floor.sizes.Hall!.from).toBe("scaled");
    expect(floor.sizes.Hall!.w / FT).toBeCloseTo(32, 0);
    tidy(floor);
  });
  it("calls a size an estimate when nothing is printed", () => {
    const bare = measured({ ...seen, unit: "none", picture_metres: 9, scale_from: "judged", rooms: seen.rooms.map((r) => ({ ...r, across: "", down: "" })) }, ["Bedroom", "Kitchen", "Hall"], photo);
    expect(floorOfPlan(["Bedroom"], { photo, ...bare }).sizes.Bedroom!.from).toBe("usual");
  });
});

describe("a floor that is true to size", () => {
  const drawn = cleanBoxes([["A", 0, 0, 40, 50], ["B", 40, 0, 70, 25], ["C", 41, 26, 70, 50], ["D", 70, 0, 100, 50], ["E", 0, 51, 60, 100], ["F", 59, 50, 100, 74], ["G", 60, 75, 100, 100]].map(([name, left, top, right, bottom]) => ({ name: name as string, left: left as number, top: top as number, right: right as number, bottom: bottom as number })), [..."ABCDEFG"]);
  const names = [..."ABCDEFGH"], plan = { photo, rooms: drawn, wide: 10, wideFrom: "printed" as const };
  it("follows the drawing, puts a missing room behind it, and never lays rooms over each other whatever is typed", () => {
    tidy(floorOfPlan(names, plan));
    for (let n = 1; n < 300; n++) {
      const r = (k: number) => 0.5 + ((n * 7919 * k) % 1000) / 1000 * 7;
      const sizes: Sizes = Object.fromEntries(names.filter((_, k) => (n >> k) & 1).map((name, k) => [name, { w: r(k + 1), d: r(k + 3), from: "typed" }]));
      const floor = floorOfPlan(names, plan, sizes);
      tidy(floor);
      const ratio = (a: string) => floor.boxes[a]!.w / floor.boxes[a]!.h;
      for (const [name, s] of Object.entries(sizes)) expect(ratio(name)).toBeCloseTo(s.w / s.d, 5);
      tidy(floorOfRows(rowsOfFloor(names), sizes));
    }
  });
  it("keeps every room where it is drawn once a person starts moving them by hand", () => {
    const floor = floorOfPlan(names, plan), after = floorOfPlaces(names, placesOf(floor.rects).flat(), {}, plan);
    for (const n of names) expect(after.boxes[n]!.x).toBeCloseTo(floor.boxes[n]!.x, 9);
    expect(after.sizes.A!.from).toBe("scaled");
  });
});
