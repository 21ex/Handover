import { describe, expect, it } from "vitest";
import { checkedWords, nextStep, stepsOf } from "../web/src/steps.tsx";
import type { Inspection, Item, Label, Rating } from "../shared/types.ts";

const thing = (n: number, was: Rating | null, now: Rating | null | "missed", label?: Label): Item => ({
  id: `i${n}`, number: n, room: "Kitchen", name: `Thing ${n}`, ageAtMoveIn: "", moveIn: { rating: was, note: "", photos: [] },
  moveOut: { rating: now === "missed" ? null : now, note: "", photos: [], status: now === "missed" ? "not_checked" : now === null ? "todo" : "rated", notCheckedReason: now === "missed" ? "Locked" : "", via: null, enteredAt: null },
  addedLater: false, suggestion: null, photoCheck: null, decision: label ? { label, suggested: null, note: "", at: "" } : null, trade: null, updatedAt: "",
});
const place = (items: Item[], finishedAt: string | null = null): Inspection => ({ id: "a", unit: "1", building: "", moveInDate: "", moveOutDate: "", sourceFile: "", rooms: ["Kitchen"], items, importNotes: [], createdAt: "", updatedAt: "", finishedAt });
const now = (items: Item[], finishedAt?: string) => nextStep(place(items, finishedAt)).key;

describe("the four steps", () => {
  it("always has the same four, each with its own page", () => {
    expect(stepsOf(place([thing(1, 5, null)])).map((s) => [s.name, s.to])).toEqual([["Move-in record", "/i/a/record"], ["Walk the apartment", "/i/a/walk"], ["Decide what changed", "/i/a/review"], ["Report", "/i/a/report"]]);
  });
  it("goes from the walk to the decisions to the report", () => {
    expect(now([thing(1, 5, null), thing(2, 5, 3)])).toBe("walk");
    expect(now([thing(1, 5, 5), thing(2, 5, 3)])).toBe("review");
    expect(now([thing(1, 5, 5), thing(2, 5, 3, "wear")])).toBe("report");
    expect(now([thing(1, 5, 5)], "2026-01-01")).toBe("report");
  });
  it("has one current step, whatever is left", () => {
    for (const items of [[thing(1, 5, null)], [thing(1, 5, 2)], [thing(1, null, 2)], [thing(1, 5, "missed")]]) expect(stepsOf(place(items)).filter((s) => s.current)).toHaveLength(1);
  });
  it("never counts what couldn’t be checked as checked", () => {
    expect(checkedWords([thing(1, 5, 5), thing(2, 5, null)])).toBe("1 of 2 checked");
    expect(checkedWords([thing(1, 5, 5), thing(2, 5, "missed")])).toBe("1 checked, 1 couldn’t be checked");
    expect(checkedWords([thing(1, 5, "missed"), thing(2, 5, null)])).toBe("0 of 2 checked, 1 couldn’t be checked");
  });
});
