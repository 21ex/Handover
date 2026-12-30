import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { readInspectionFile } from "../server/import.ts";

const sample = readFileSync(new URL("../sample/maple-court-210.xlsx", import.meta.url));

type Cells = unknown[][];
/** Makes a real Excel file from rows of cells, one entry for each sheet. */
async function excel(sheets: Record<string, Cells>, touch?: (book: ExcelJS.Workbook) => void): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) book.addWorksheet(name).addRows(rows);
  touch?.(book);
  return Buffer.from(await book.xlsx.writeBuffer());
}
const read = async (sheets: Record<string, Cells>, touch?: (book: ExcelJS.Workbook) => void) =>
  readInspectionFile(await excel(sheets, touch), "unit.xlsx");
const HEAD = ["Item", "Room", "What to check", "Age at move-in", "Rating (1 to 5)", "Note"];
const row = (n: unknown, over: Partial<Record<"room" | "name" | "age" | "rating" | "note", unknown>> = {}) => [
  n, "room" in over ? over.room : "Hall", "name" in over ? over.name : `Thing ${n}`, over.age ?? "1 year", "rating" in over ? over.rating : 4, over.note ?? null,
];

describe("the sample file", () => {
  it("loads every item, in order, with the apartment and dates", async () => {
    const r = await readInspectionFile(sample, "C:\\Users\\someone\\maple-court-210.xlsx");
    expect(r.rooms).toEqual(["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry closet", "Balcony"]);
    expect(r.items).toHaveLength(26);
    expect(r.items.map((i) => i.number)).toEqual(Array.from({ length: 26 }, (_, n) => n + 1));
    expect(r).toMatchObject({ unit: "Apartment 210", building: "Maple Court", moveInDate: "2024-09-01", moveOutDate: "2026-12-15", sourceFile: "maple-court-210.xlsx" });
    expect(r.items[7]).toMatchObject({ room: "Kitchen", name: "Countertop", ageAtMoveIn: "12 years", moveIn: { rating: 3, note: "Older, light scratches" } });
  });

  it("keeps a missing rating missing, with its note", async () => {
    const r = await readInspectionFile(sample, "a.xlsx");
    expect(r.items.filter((i) => i.moveIn.rating === null).map((i) => i.number)).toEqual([22]);
    expect(r.items[21]!.moveIn).toEqual({ rating: null, note: "Not checked, boxes in the way", photos: [] });
  });

  it("doesn't load the move-out sheet, and says so", async () => {
    const r = await readInspectionFile(sample, "a.xlsx");
    expect(r.items.every((i) => i.moveOut.status === "todo" && i.moveOut.rating === null && i.moveOut.note === "")).toBe(true);
    expect(r.importNotes).toEqual(["Move-out ratings and notes are entered during the walk, not taken from the file."]);
    expect(r.recordOnlyNotes).toEqual(["The file also has a move-out sheet. It wasn’t loaded, because the move-out is entered during the walk."]);
  });
});

describe("other files", () => {
  it("finds columns by heading, whatever their order or case", async () => {
    const r = await read({
      "MOVE IN": [
        ["Unit 4B inspection"],
        [],
        ["COMMENTS", "Inspector", "rating", "AREA", "No.", "what to check"],
        ["Chip in corner", "A.", 3, "Hall", 7, "Mirror"],
        [null, null, "5", "Porch", 9, "Step"],
      ],
    });
    expect(r.items).toMatchObject([
      { number: 7, room: "Hall", name: "Mirror", ageAtMoveIn: "", moveIn: { rating: 3, note: "Chip in corner" } },
      { number: 9, room: "Porch", name: "Step", moveIn: { rating: 5, note: "" } },
    ]);
    expect(r.rooms).toEqual(["Hall", "Porch"]);
    expect(r.unit).toBe("Unit 4B");
    expect(r.importNotes.join(" ")).toContain("no column for the age at move-in");
    expect(r.importNotes.join(" ")).toContain("“Inspector”");
  });

  it("reads Item as the name when it holds names", async () => {
    const r = await read({ Sheet1: [["Room", "Item", "Condition", "Remarks"], ["Den", "Lamp", 2, "Bent"], ["Den", "Rug", 4, null]] });
    expect(r.items).toMatchObject([{ number: 1, name: "Lamp", moveIn: { rating: 2, note: "Bent" } }, { number: 2, name: "Rug" }]);
    expect(r.importNotes.join(" ")).toContain("numbered in order");
  });

  it("takes only the move-in side when both are in one sheet", async () => {
    const r = await read({ Inspection: [["Item", "Room", "What to check", "Move-in rating", "Move-out rating", "Move-in note", "Move-out note"], [1, "Den", "Lamp", 5, 1, "Fine", "Smashed"]] });
    expect(r.items[0]).toMatchObject({ moveIn: { rating: 5, note: "Fine" }, moveOut: { rating: null, note: "", status: "todo" } });
    expect(JSON.stringify(r)).not.toContain("Smashed");
    expect(r.importNotes.join(" ")).toContain("Move-out ratings and notes are entered during the walk");
    expect(r.importNotes.join(" ")).not.toMatch(/loaded|“Move-out/);
    expect(r.recordOnlyNotes).toEqual(["The file also has move-out columns: “Move-out rating” and “Move-out note”. They weren’t loaded, because the move-out is entered during the walk."]);
  });

  it("finds the move-in sheet by its headings when no sheet has that name", async () => {
    const r = await read({ Cover: [["Hello"]], "Move-out": [HEAD, row(1, { rating: 1 })], Spring: [HEAD, row(1, { rating: 5 })] });
    expect(r.items[0]!.moveIn.rating).toBe(5);
    expect(r.importNotes[0]).toContain("“Spring”");
  });

  it("copes with formulas, links, styled text, merged rooms and empty rows", async () => {
    const r = await read(
      {
        "Move-in": [
          HEAD,
          row(1, { rating: { formula: "2+2", result: 4 }, note: { richText: [{ text: "Small " }, { text: "chip" }] } }),
          row(2, { room: null, name: { text: "Door", hyperlink: "https://example.com" } }),
          [],
          row(3, { room: "  hall " }),
        ],
      },
      (book) => book.getWorksheet("Move-in")!.mergeCells("B2:B3"),
    );
    expect(r.items.map((i) => [i.room, i.name, i.moveIn.rating, i.moveIn.note])).toEqual([["Hall", "Thing 1", 4, "Small chip"], ["Hall", "Door", 4, ""], ["Hall", "Thing 3", 4, ""]]);
    expect(r.rooms).toEqual(["Hall"]);
    expect(r.importNotes.filter((n) => n.includes("no room"))).toEqual([]);
  });

  it.each([
    [["Apartment", "12"], ["Building", "Oak House"], ["Move-in date", new Date("2025-02-03")], ["Move-out date", "March 4, 2026"]],
    [["Apt. 12, Oak House"], ["Moved in 3 February 2025. Moved out 4 March 2026."]],
    [["Apartment #12 at Oak House"], ["Move-in", "Move-out"], ["2025-02-03", "2026/03/04"]],
    [["Building: Oak House", "Apartment: 12"], ["13/02/2025", "is not said to be anything"], ["2025-02-03 moved in, 2026-03-04 moved out"]],
  ])("reads the apartment and dates written another way (%#)", async (...cover) => {
    const r = await read({ About: cover, "Move-in": [HEAD, row(1)] });
    expect(r).toMatchObject({ unit: "Apartment 12", building: "Oak House", moveInDate: "2025-02-03", moveOutDate: "2026-03-04", importNotes: [] });
  });

  it("leaves the apartment and dates blank when they aren't there, or can be read two ways", async () => {
    const none = await read({ "Move-in": [HEAD, row(1, { note: "Unit 9 at Elm Place moved in on 2020-01-01" })] });
    expect(none).toMatchObject({ unit: "", building: "", moveInDate: "", moveOutDate: "" });
    expect(none.importNotes.join(" ")).toContain("doesn’t clearly give the apartment");
    const unclear = await read({ About: [["Moved in 03/04/2025"]], "Move-in": [HEAD, row(1)] });
    expect(unclear.moveInDate).toBe("");
    expect(unclear.importNotes.join(" ")).toContain("“03/04/2025” could be read as two different dates");
  });
});

describe("odd values are said out loud", () => {
  it("leaves a rating blank if it isn't a whole number from 1 to 5", async () => {
    const odd = [0, 6, 4.5, "Good", "4/5", -1];
    const r = await read({ "Move-in": [HEAD, row(1), ...odd.map((rating, n) => row(n + 2, { rating }))] });
    expect(r.items.map((i) => i.moveIn.rating)).toEqual([4, null, null, null, null, null, null]);
    const note = r.importNotes.find((n) => n.includes("left blank"))!;
    for (const value of odd) expect(note).toContain(`“${value}”`);
  });

  it("gives a repeated or missing number a new one", async () => {
    const r = await read({ "Move-in": [HEAD, row(1), row(1, { name: "Second" }), row(null, { name: "Third" }), row(5)] });
    expect(r.items.map((i) => i.number)).toEqual([1, 6, 7, 5]);
    expect(r.importNotes.join(" ")).toContain("Two items are numbered 1: Thing 1 (Hall) and Second (Hall)");
    expect(r.importNotes.join(" ")).toContain("Third (Hall) is now item 7");
  });

  it("says which items had no room or name, and which rows were skipped", async () => {
    const r = await read({ "Move-in": [HEAD, row(1), row(2, { room: null }), row(3, { name: null }), ["Checked by the office"]] });
    const notes = r.importNotes.join(" ");
    expect(r.items).toHaveLength(3);
    expect(notes).toContain("Item 2 had no room, so it was put in the room above: Hall");
    expect(notes).toContain("Item 3 (Hall) didn’t say what to check");
    expect(notes).toContain("row 5 (“Checked by the office”)");
  });
});

describe("a file with more than one apartment", () => {
  const problem = async (sheets: Record<string, Cells>) => read(sheets).then(() => "", (e: Error) => `${e.name}: ${e.message}`);
  const UNITS = ["Unit", ...HEAD];

  it("is refused, saying how many apartments it holds and what to do", async () => {
    const rows = [210, 210, 211, "Apt 211", "305", null].map((unit, n) => [unit, ...row(n + 1)]);
    expect(await problem({ "Move-in": [UNITS, ...rows] })).toBe(
      "Problem: This file has 3 apartments: 210, 211 and 305. Load one at a time: make a copy of the file, keep only one apartment’s rows in it, and load the copy.",
    );
    const many = Array.from({ length: 40 }, (_, n) => [`${n + 101}`, ...row(n + 1)]);
    expect(await problem({ "Move-in": [["Apartment no.", ...HEAD], ...many] })).toContain("has 40 apartments: 101, 102, 103, 104, 105 and 35 more.");
  });

  it("is refused when the apartments are headings between the rows, or part of the room", async () => {
    expect(await problem({ "Move-in": [["Apartment 210"], HEAD, row(1), ["Apartment 211"], row(2)] })).toContain("has 2 apartments: 210 and 211.");
    expect(await problem({ "Move-in": [HEAD, row(1, { room: "Unit 4A Kitchen" }), row(2, { room: "Unit 4B Kitchen" })] })).toContain("has 2 apartments: 4A and 4B.");
  });

  it("is refused when the same unit number is in two buildings", async () => {
    expect(await problem({ "Move-in": [["Building", ...UNITS], ["Oak", "1", ...row(1)], ["Elm", "1", ...row(2)]] })).toContain("has 2 apartments: 1 (Oak) and 1 (Elm).");
  });

  it("isn't mistaken for one apartment that repeats its number, or for a unit of measure", async () => {
    const one = await read({ "Move-in": [["Building", ...UNITS], ["Oak", "210", ...row(1)], [null, "Unit 210", ...row(2)], [null, null, ...row(3)]] });
    expect(one.items).toHaveLength(3);
    expect((await read({ "Move-in": [UNITS, ["each", ...row(1)], ["sq ft", ...row(2)]] })).items).toHaveLength(2);
    expect((await read({ "Move-in": [["Apartment 210"], HEAD, ["Apartment 210"], row(1), row(2, { room: "Suite bathroom" }), ["Unit 305 was not visited"]] })).items).toHaveLength(2);
  });
});

describe("a file where 1 is the best rating", () => {
  const problem = async (sheets: Record<string, Cells>) => read(sheets).then(() => "", (e: Error) => `${e.name}: ${e.message}`);
  const table = (heading = "Rating") => [["Room", "What to check", heading, "Note"], ["Kitchen", "Countertop", 1, "Clean"], ["Kitchen", "Tap", 2, ""], ["Bath", "Fan", 4, "Loud"], ["Bath", "Lamp", null, ""]];
  const TURNED = "In this file 1 is excellent and 5 is unsafe. Here 5 is excellent and 1 is unsafe, so every move-in rating was turned around: a 1 in the file is a 5 here, and a 2 is a 4.";

  it.each([
    [[["Ratings: 1 is excellent, 2 is good, 3 is fair, 4 is poor, 5 is unsafe."]]],
    [[["Rating key"], [1, "Excellent"], [2, "Good"], [3, "Fair"], [4, "Poor"], [5, "Unsafe"]]],
    [[["Scale: Excellent = 1, Unsafe = 5"]]],
  ])("is turned around when it uses the same words as this tool (%#)", async (cover) => {
    const r = await read({ Cover: cover, "Move-in": table() });
    expect(r.items.map((i) => i.moveIn.rating)).toEqual([5, 4, 2, null]);
    expect(r.importNotes).toContain(TURNED);
  });

  it.each([
    [[], "Rating (1 = best, 5 = worst)", "“1 = best”"],
    [[["Scores go from 1 (excellent) to 6 (very poor)"]], "Score", "“1 (excellent)”"],
    [[["Condition: 1 excellent, 2 very good, 3 good, 4 poor, 5 dangerous"]], "Rating", "“1 excellent”"],
    [[["1 is the best rating"]], "Rating", "“1 is the best”"],
    [[["5 being the worst"]], "Rating", "“5 being the worst”"],
    [[["Rating 1-5 (best = 1)"]], "Rating", "“best = 1”"],
    [[["Rating 1 to 5: Excellent - 1, Good - 2, Fair - 3, Bad - 5"]], "Rating", "“Excellent - 1”"],
    [[["Scale"], [1, 2, 3], ["New", "Average", "Bad"]], "Rating", "“1 | New”"],
  ])("is refused when its scale can't be matched word for word (%#)", async (cover, heading, quote) => {
    const said = await problem({ Cover: cover as Cells, "Move-in": table(heading as string) });
    expect(said).toBe(`Problem: In this file a lower number is better: it says ${quote}. Here 5 is the best and 1 is unsafe. Change the ratings and that wording in Excel so that 5 is the best, and load the file again.`);
  });

  it("is refused when a second rating column in words shows it", async () => {
    const rows = [["Room", "What to check", "Rating", "Condition"], ["Den", "Lamp", 1, "Excellent"], ["Den", "Rug", 4, "Poor"]];
    expect(await problem({ "Move-in": rows })).toContain("it says “1” beside “Excellent”");
  });

  it("is refused when the file says both", async () => {
    expect(await problem({ Cover: [["Rating: 5 = excellent, 1 = unsafe"]], "Move-in": table("Rating (1 = best)") })).toContain("two different things about its ratings: “5 = excellent” and “1 = best”");
  });

  it.each([
    [[["Ratings: 5 is excellent, 4 is good, 3 is fair, 2 is poor, 1 is unsafe."]], "Rating (1 to 5)"],
    [[["Rating from worst (1) to best (5)"]], "Rating"],
    [[["Keys returned: 1 new, 2 good"], ["Bathrooms: 1 - good"]], "Rating"],
    [[["Rated 1 to 5. Best viewed on a computer."]], "Rating"],
    [[["Condition of the locks: 1 new lock"], ["Key: 1 new"]], "Rating"],
    [[["0 = unsafe, 5 = poor, 10 = excellent"]], "Rating"],
  ])("isn't seen where the file doesn't say so (%#)", async (cover, heading) => {
    const r = await read({ Cover: cover, "Move-in": table(heading) });
    expect(r.items.map((i) => i.moveIn.rating)).toEqual([1, 2, 4, null]);
    expect(r.importNotes.join(" ")).not.toContain("turned around");
  });

  it("isn't read into what someone wrote about an item", async () => {
    const r = await read({ "Move-in": [HEAD, row(1, { rating: 1, note: "Rated 1 = best on the old form" }), row(2, { note: "5 is the worst of them" })] });
    expect(r.items.map((i) => i.moveIn.rating)).toEqual([1, 4]);
  });
});

describe("files that can't be used", () => {
  const refused = async (data: Buffer | Promise<Buffer>, message: string | RegExp) => {
    const problem = await readInspectionFile(await data, "x.xlsx").then(() => null, (e: Error) => e);
    expect(problem?.name).toBe("Problem");
    expect(problem?.message).toMatch(message);
  };

  it("refuses files that aren't Excel files", async () => {
    await refused(Buffer.alloc(0), "empty");
    await refused(Buffer.from("Hi"), "isn’t an Excel file");
    await refused(Buffer.from("Room,Item,Rating\nHall,Door,4\n"), "isn’t an Excel file");
    await refused(Buffer.concat([Buffer.from("d0cf11e0a1b11ae1", "hex"), Buffer.alloc(600)]), "older Excel file");
    await refused(Buffer.from("PK\u0003\u0004 not really a zip"), "couldn’t be opened");
    await refused(sample.subarray(0, 4000), "couldn’t be opened");
  });

  it("names the missing heading", async () => {
    await refused(excel({ "Move-in": [["Item", "Room", "What to check", "Note"], [1, "Hall", "Door", ""]] }), /“Move-in” sheet has no column for the rating.*“Rating \(1 to 5\)”/);
    await refused(excel({ "Move-in": [["Item", "What to check", "Rating"], [1, "Door", 4]] }), "no column for the room");
    await refused(excel({ "Move-in": [["Nothing useful"]] }), "the room, what to check and the rating");
    await refused(excel({ Notes: [["Shopping list"], ["Milk"]] }), "No move-in record was found");
  });

  it("refuses rather than choosing between two answers", async () => {
    await refused(excel({ "Move-in": [HEAD, row(1)], "Move-in (old)": [HEAD, row(1)] }), "More than one sheet could be the move-in record");
    await refused(excel({ "Move-in": [["Room", "What to check", "Rating", "Rating"], ["Hall", "Door", 4, 2]] }), "more than one rating column");
  });

  it("refuses a record with nothing to compare", async () => {
    await refused(excel({ "Move-in": [HEAD] }), "no items under them");
    await refused(excel({ "Move-out": [HEAD, row(1)] }), "only has a move-out sheet");
    await refused(excel({ "Move-in": [HEAD, row(1, { rating: "Good" }), row(2, { rating: "Fair" })] }), "The first one says “Good”");
  });
});
