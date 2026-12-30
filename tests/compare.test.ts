import { readFileSync } from "node:fs";
import ExcelJS from "exceljs";
import { beforeAll, describe, expect, it } from "vitest";
import { readInspectionFile } from "../server/import.ts";
import { beforeYouLeave, canFinish, changeOf, fingerprint, fixList, hiddenMark, needsDecision, nextStepForGap, questionFor, summarize, whyNotComparable, worthALook } from "../shared/compare.ts";
import type { Inspection, Item, Rating, Suggestion } from "../shared/types.ts";

function item(before: Rating | null, after: Rating | null | "todo", over: { inNote?: string; outNote?: string; reason?: string; number?: number } = {}): Item {
  return {
    id: `item${over.number ?? 1}`, number: over.number ?? 1, room: "Hall", name: "Thing", ageAtMoveIn: "",
    moveIn: { rating: before, note: over.inNote ?? "", photos: [] },
    moveOut: {
      rating: after === "todo" ? null : after, note: over.outNote ?? "", photos: [],
      status: after === "todo" ? "todo" : after === null ? "not_checked" : "rated",
      notCheckedReason: over.reason ?? "", via: "tap", enteredAt: null,
    },
    addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: "",
  };
}
const read = (i: Item, mark: Suggestion["mark"], status: Suggestion["status"] = "ok"): Item => ({
  ...i,
  suggestion: { kind: "new_mark", status, label: null, alternative: null, mark, reason: "", evidence: [], checkNext: "", checks: [], secondRead: null, model: "", at: "", basedOn: fingerprint(i) },
});

describe("one item", () => {
  it("compares only when both ratings are there", () => {
    expect(changeOf(item(5, 1))).toBe("worse");
    expect(changeOf(item(2, 5))).toBe("better");
    expect(changeOf(item(3, 3))).toBe("same");
    expect(changeOf(item(null, 3))).toBe("cannot_compare");
    expect(changeOf(item(4, null))).toBe("cannot_compare");
    expect(changeOf(item(null, "todo"))).toBe("to_do");
  });

  it("explains a gap in the words that were written down", () => {
    const noBefore = item(null, 3, { inNote: "Boxes in the way" });
    expect(whyNotComparable(noBefore)).toBe("No move-in rating (“Boxes in the way”).");
    expect(nextStepForGap(noBefore)).toContain("new starting point");
    const noAfter = item(4, null, { reason: "Under snow" });
    expect(whyNotComparable(noAfter)).toBe("No move-out rating (“Under snow”).");
    expect(nextStepForGap(noAfter)).toContain("Go back");
  });

  it("asks the AI only when there is something to read", () => {
    expect(questionFor(item(4, 3))).toBe("label");
    expect(questionFor(item(4, 4, { outNote: "Chip" }))).toBe("new_mark");
    expect(questionFor(item(2, 5, { outNote: "New one" }))).toBeNull(); // better is a change that needs no label
    expect(questionFor(item(4, 4, { outNote: "  " }))).toBeNull();
    expect(questionFor(item(2, 5))).toBeNull();
    expect(questionFor(item(null, 1, { outNote: "Broken" }))).toBeNull();
    expect(questionFor(item(5, null, { outNote: "Broken" }))).toBeNull();
  });

  it("asks for a closer look while someone is still there", () => {
    const noted = item(4, 4, { outNote: "Chip" });
    const asked = read(noted, "cannot_tell", "unsure");
    asked.suggestion!.checkNext = "Look at the front edge.";
    expect(worthALook(noted)).toBe(""); // nothing has read it yet
    expect(worthALook(asked)).toBe("Look at the front edge.");
    expect(beforeYouLeave([asked])).toContainEqual({ itemId: "item1", ask: "Take a closer look and a photo", look: "Look at the front edge." });
    const decided: Item = { ...asked, decision: { label: "damage", suggested: null, note: "", at: "" } };
    expect(worthALook(decided)).toBe("");
    const edited: Item = { ...asked, moveOut: { ...asked.moveOut, note: "Chip, 1 cm" } };
    expect(worthALook(edited)).toBe(""); // the answer was about other words
  });

  it("puts a mark the ratings miss in front of a person", () => {
    const noted = item(4, 4, { outNote: "Chip" });
    expect(needsDecision(noted)).toBe(true); // nothing has read it yet
    expect(needsDecision(read(noted, null, "failed"))).toBe(true);
    expect(hiddenMark(read(noted, "new"))).toBe(true);
    expect(hiddenMark(read(noted, "cannot_tell"))).toBe(true);
    expect(needsDecision(read(noted, "already_there"))).toBe(false);
    const changedSince = { ...read(noted, "already_there"), moveOut: { ...noted.moveOut, note: "Chip, and a crack" } };
    expect(needsDecision(changedSince)).toBe(true);
  });
});

describe("a whole inspection", () => {
  const labelled = (i: Item, label: "wear" | "damage" | "maintenance"): Item => ({ ...i, decision: { label, suggested: null, note: "", at: "" } });

  it("lists what to fix with unsafe first, whatever the label", () => {
    const maintenance = labelled(item(5, 4, { number: 4 }), "maintenance");
    const list = fixList([item(5, 2, { number: 1 }), item(2, 2, { number: 2 }), item(null, 1, { number: 3 }), maintenance, item(5, 3, { number: 5 }), item(1, null, { number: 6 })]);
    expect(list.map((i) => i.number)).toEqual([3, 1, 2, 4]);
  });

  it("puts repairs with the same rating in walking order, room by room", () => {
    const at = (room: string, i: Item): Item => ({ ...i, room });
    const items = [
      at("Hall", labelled(item(5, 1, { number: 8 }), "damage")),
      at("Hall", labelled(item(5, 2, { number: 2 }), "wear")),
      at("Den", item(5, 3, { number: 3 })),
      at("Porch", labelled(item(5, 1, { number: 4 }), "maintenance")),
      at("Porch", labelled(item(5, 2, { number: 5 }), "maintenance")),
      at("Den", item(5, 2, { number: 6 })), // added at the end, but the den comes before the porch
      at("Hall", item(5, 1, { number: 7 })),
    ];
    expect(fixList(items).map((i) => i.number)).toEqual([8, 7, 4, 2, 6, 5]);
    expect(items.map((i) => i.number)).toEqual([8, 2, 3, 4, 5, 6, 7]);
  });

  it("asks about gaps before leaving", () => {
    const asks = beforeYouLeave([item(5, "todo", { number: 1 }), item(5, 3, { number: 2 }), item(5, 2, { number: 3, outNote: "Hole" }), item(5, 5, { number: 4 })]);
    expect(asks.map((a) => a.itemId)).toEqual(["item1", "item2", "item3"]);
  });
});

describe("the sample, walked with its own move-out sheet", () => {
  let inspection: Inspection;
  beforeAll(async () => {
    const file = readFileSync(new URL("../sample/maple-court-210.xlsx", import.meta.url));
    inspection = { id: "x", createdAt: "", updatedAt: "", finishedAt: null, ...(await readInspectionFile(file, "sample.xlsx")) };
    // Stands in for the person on the phone. The tool itself never reads this sheet.
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(file as unknown as ArrayBuffer);
    book.getWorksheet("Move-out")!.eachRow((row, n) => {
      if (n === 1) return;
      const walked = inspection.items.find((i) => i.number === row.getCell(1).value)!;
      const rating = row.getCell(4).value as Rating | null;
      const note = row.getCell(5).text;
      Object.assign(walked.moveOut, rating ? { status: "rated", rating, note } : { status: "not_checked", notCheckedReason: note });
    });
  });

  it("counts every change", () => {
    expect(summarize(inspection.items)).toMatchObject({ total: 26, entered: 26, worse: 18, better: 1, same: 5, cannotCompare: 2, unsafe: 2 });
    expect(inspection.items.filter((i) => i.moveOut.rating !== null && i.moveOut.rating <= 2)).toHaveLength(13);
    expect(fixList(inspection.items)).toHaveLength(13);
    expect(fixList(inspection.items).slice(0, 2).every((i) => i.moveOut.rating === 1)).toBe(true);
  });

  it("isn't finished until a person has decided every change", () => {
    const { ok, missing } = canFinish(inspection);
    expect(ok).toBe(false);
    // 18 that got worse, and 2 with the same rating and a note that nobody has read yet.
    expect(missing).toEqual(["20 changes without a decision"]);
  });
});
