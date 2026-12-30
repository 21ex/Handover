/** The age at move-out, the fix list to copy, and the saved result on vague notes. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ageAtMoveOut, monthsBetween } from "../shared/age.ts";
import type { Inspection, Item } from "../shared/types.ts";
import { asText } from "../web/src/pages/fixText.ts";

describe("the age at move-out", () => {
  it("adds the time lived there, and says nothing when it can't", () => {
    expect(monthsBetween("2024-09-15", "2026-09-14")).toBe(23);
    expect(monthsBetween("2026-09-14", "2024-09-15")).toBeNull();
    expect(ageAtMoveOut("2 years", "2024-09-01", "2026-12-28")).toBe("About 4 years 3 months old");
    expect(ageAtMoveOut("New", "2024-09-01", "2026-12-28")).toBe("");
    expect(ageAtMoveOut("2 years", "", "2026-12-28")).toBe("");
  });
});

describe("the list to copy", () => {
  it("says which are unsafe, where each job is and who does it", () => {
    const job = (name: string, room: string, rating: number, note: string, trade: string | null) => ({ name, room, trade, moveOut: { rating, note, status: "rated" } }) as unknown as Item;
    const text = asText({ unit: "Apartment 5", building: "Oak House", sourceFile: "a.xlsx" } as Inspection, [job("Smoke alarm", "Hall", 1, "Missing", "electrician"), job("Tap", "Kitchen", 2, " ", null)]);
    expect(text.split("\n")).toEqual(["Fix before the next tenant: Apartment 5, Oak House", "- UNSAFE: Smoke alarm, Hall. Missing (Electrical)", "- Tap, Kitchen. No note was written"]);
  });
});

describe("the saved result on vague notes", () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../eval/${name}`, import.meta.url), "utf8"));
  it("covers every note and its counts add up", () => {
    const { cases } = read("unclear-cases.json"), saved = read("unclear-results.json");
    expect(saved.cases.map((c: { id: string }) => c.id)).toEqual(cases.map((c: { id: string }) => c.id));
    expect(saved.notPicked + saved.secondLabel + saved.noWarning).toBe(saved.total);
    expect(saved.total).toBe(cases.length);
  });
});
