import { describe, expect, it } from "vitest";
import { KINDS, roomKind, rowsOf } from "../web/src/art/kind.ts";
import fs from "node:fs";

describe("which picture stands for a room", () => {
  const cases: Record<string, string[]> = {
    entrance: ["Entrance", "Hallway", "Front hall", "Foyer", "LOBBY", "Entry"],
    living: ["Living room", "Family room", "Lounge", "Den with sofa", "Living / dining", "Living and dining room"],
    kitchen: ["Kitchen", "Kitchenette", "Kitchen and dining", "Kitchen 2"],
    bathroom: ["Bathroom", "Ensuite", "En-suite", "Bedroom ensuite", "Washroom", "Powder room", "WC", "Hall bath", "Bath2"],
    bedroom: ["Bedroom", "Primary bedroom", "Bedroom 2", "Bedroom2", "Master Bed", "Bedroom (with balcony)", "Bedroom closet"],
    laundry: ["Laundry", "Laundry closet", "Utility room"],
    balcony: ["Balcony", "Patio", "Terrace", "Back deck", "Bedroom balcony"],
    dining: ["Dining room", "Breakfast nook"],
    office: ["Office", "Study", "Den", "Home office"],
    room: ["", "Storage", "Garage", "Room 7", "Unit 4B", "Bedrock", "Deckchair store", "倉庫"],
  };
  for (const [kind, names] of Object.entries(cases)) it(kind, () => { for (const name of names) expect([name, roomKind(name)]).toEqual([name, kind]); });
  it("has all four pictures of every kind", () => {
    for (const kind of KINDS) for (const end of ["on", "off", "on-s", "off-s"]) expect(fs.existsSync(`web/src/art/rooms/${kind}-${end}.webp`)).toBe(true);
  });
});

describe("how rooms are stacked", () => {
  const shape = (n: number) => rowsOf(Array.from({ length: n }, (_, i) => i)).map((r) => r.length);
  it("goes 1, 2, 1, 2 and never leaves a gap in a row of two", () => {
    expect(shape(0)).toEqual([]);
    expect(shape(1)).toEqual([1]);
    expect(shape(2)).toEqual([2]);
    expect(shape(3)).toEqual([1, 2]);
    expect(shape(5)).toEqual([2, 1, 2]);
    expect(shape(7)).toEqual([1, 2, 1, 2, 1]);
    expect(shape(12)).toEqual([1, 2, 1, 2, 1, 2, 1, 2]);
  });
  it("keeps every room, in order", () => { for (let n = 0; n < 40; n++) expect(rowsOf([...Array(n).keys()]).flat()).toEqual([...Array(n).keys()]); });
});
