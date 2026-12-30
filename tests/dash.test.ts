import { describe, expect, it } from "vitest";
import { agreement, attention, byRating, byRoom, byTrade, filterItems, mostOften, NO_FILTER, photoItems, ratedTwice, sortItems, sortPhotos, stageOf, totals } from "../web/src/dash/data.ts";
import type { Inspection, Item, Label, Rating } from "../shared/types.ts";

const thing = (number: number, was: Rating | null, now: Rating | null, more: Partial<Item> = {}): Item => ({
  id: `i${number}`, number, room: "Kitchen", name: `Thing ${number}`, ageAtMoveIn: "", moveIn: { rating: was, note: "", photos: [] },
  moveOut: { rating: now, note: "", photos: [], status: now === null ? "todo" : "rated", notCheckedReason: "", via: null, enteredAt: null },
  addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: "", ...more,
});
const said = (label: Label | null, suggested: Label | null) => ({ decision: { label, suggested, note: "", at: "" } });
const place = (items: Item[], more: Partial<Inspection> = {}): Inspection => ({ id: "a", unit: "1", building: "", moveInDate: "", moveOutDate: "", sourceFile: "", rooms: ["Hall", "Kitchen"], items, importNotes: [], createdAt: "", updatedAt: "", finishedAt: null, ...more });
const pic = { id: "p", file: "p.jpg", width: 1, height: 1, addedAt: "" };

describe("the dashboard's numbers", () => {
  const items = [
    thing(1, 5, 1, said("damage", "damage")), thing(2, 5, 3, said("wear", "damage")), thing(3, 4, 2, { trade: "plumber" }),
    thing(4, null, 3), thing(5, 3, 3), thing(6, 4, null), thing(7, 5, 4, said("wear", null)),
  ];
  const all = [place(items), place([thing(1, 5, 1)], { id: "b", finishedAt: "2026" })];

  it("adds up the same as the summary of each apartment", () => {
    expect(totals(all)).toEqual({ apartments: 2, finished: 1, left: 2, unsafe: 2, jobs: 3, walked: 7, items: 8 });
  });
  it("keeps a room with nothing marked, and counts what can’t be compared apart from the labels", () => {
    expect(byRoom([place(items)]).map((b) => [b.name, b.total])).toEqual([["Hall", 0], ["Kitchen", 5]]);
    expect(byRoom([place(items)])[1]!.parts.map((p) => [p.key, p.n])).toEqual([["damage", 1], ["wear", 2], ["gap", 1], ["open", 1]]);
  });
  it("only counts items rated on both dates, the same ones each time", () => {
    const r = byRating(items), both = ratedTwice(items).length;
    expect(both).toBe(items.filter((i) => i.moveIn.rating !== null && i.moveOut.rating !== null).length);
    expect(both).toBeLessThan(items.length);
    expect(r.reduce((n, x) => n + x.moveIn, 0)).toBe(both);
    expect(r.reduce((n, x) => n + x.moveOut, 0)).toBe(both);
  });
  it("only judges AI where it suggested something and a person answered", () => {
    expect(agreement(all)).toMatchObject({ total: 2, kept: 1 });
    expect(agreement(all).byLabel).toEqual([{ name: "Damage", total: 2, parts: [{ key: "kept", name: "Kept", n: 1 }, { key: "changed", name: "Changed", n: 1 }] }]);
  });
  it("shows jobs nobody has yet, and what got worse most often", () => {
    expect(byTrade([place(items)]).map((b) => [b.name, b.total])).toEqual([["Plumbing", 1], ["Nobody yet", 1]]);
    expect(mostOften(all)[0]).toMatchObject({ name: "Thing 1", total: 2 });
  });
  it("puts unsafe things first and leaves finished apartments alone", () => {
    expect(attention(all).map((x) => [x.inspection.id, x.item.number, x.why])).toEqual([["a", 1, "unsafe"], ["a", 3, "decide"]]);
  });
  it("knows what an apartment is waiting for", () => {
    expect(stageOf(place(items))).toBe("walk");
    expect(stageOf(place([thing(1, 5, 2)]))).toBe("decide");
    expect(stageOf(place([thing(1, 5, 5)]))).toBe("report");
    expect(stageOf(place([thing(1, 5, 5)], { finishedAt: "2026" }))).toBe("finished");
    expect(stageOf(place([]))).toBe("walk");
  });
});

describe("the items table", () => {
  const items = [thing(1, 5, 2, { name: "Tap" }), thing(2, null, 3), thing(3, 3, 3, { room: "Hall", moveOut: { ...thing(3, 3, 3).moveOut, note: "Drips at night" } })];
  const numbers = (list: Item[]) => list.map((i) => i.number);
  it("keeps empty cells last, both ways", () => {
    expect(numbers(sortItems(items, [], { by: "moveIn", down: false }))).toEqual([3, 1, 2]);
    expect(numbers(sortItems(items, [], { by: "moveIn", down: true }))).toEqual([1, 3, 2]);
  });
  it("sorts rooms in walking order, not by letter", () => {
    expect(numbers(sortItems(items, ["Kitchen", "Hall"], { by: "room", down: false }))).toEqual([1, 2, 3]);
  });
  it("finds every word, in names and notes", () => {
    expect(numbers(filterItems(items, { ...NO_FILTER, text: "hall drips" }))).toEqual([3]);
    expect(numbers(filterItems(items, { ...NO_FILTER, change: "cannot_compare" }))).toEqual([2]);
    expect(numbers(filterItems(items, { ...NO_FILTER, tone: "open" }))).toEqual([1, 3]);
  });
  it("tells a missing photo from no photos", () => {
    const one = thing(9, 5, 5, { moveIn: { rating: 5, note: "", photos: [pic] } });
    expect(numbers(photoItems([...items, one], "missing"))).toEqual([9]);
    expect(photoItems([...items, one], "both")).toEqual([]);
    expect(numbers(photoItems([...items, one], "none"))).toEqual(numbers(items));
  });
});

describe("sorting photos by their names", () => {
  const items = [thing(2, 5, 3), thing(16, 4, 4), thing(7, 4, 4), thing(7, 4, 4, { id: "twin" })];
  const file = (name: string, type = "image/jpeg") => new File(["x"], name, { type });
  const sort = (...names: string[]) => sortPhotos(names.map((n) => file(n)), items);
  it("reads the item and the side", () => {
    expect(sort("item-16-move-in.jpg", "item-02-move-out.jpg", "ITEM-16-Move-Out.PNG").placed.map((p) => [p.itemId, p.when])).toEqual([["i16", "moveIn"], ["i2", "moveOut"], ["i16", "moveOut"]]);
  });
  it("takes more than one photo of the same side, by the number after it", () => {
    expect(sort("item-16-move-out-2.jpg", "item-16-move-out.jpg").placed.map((p) => p.file.name)).toEqual(["item-16-move-out.jpg", "item-16-move-out-2.jpg"]);
    expect(sort("item-16-move-out.jpg", "item-16-move-out-2.jpg", "item-02-move-in-10.jpg").placed.map((p) => [p.itemId, p.when])).toEqual([["i16", "moveOut"], ["i16", "moveOut"], ["i2", "moveIn"]]);
  });
  it("never guesses: anything else waits for a person", () => {
    const names = ["IMG_0016.jpg", "item-16.jpg", "item-16-move-in (1).jpg", "item-16-move-in-2-3.jpg", "item-16-move-in-copy.jpg", "my-item-16-move-in.jpg", "item-16-move-in.jpg.jpg", "item-16-movein.jpg", "item--move-in.jpg"];
    expect(sort(...names)).toMatchObject({ placed: [], other: [] });
    expect(sort(...names).loose.map((f) => f.name)).toEqual(names);
  });
  it("leaves a number no item has, or two items share, to a person", () => {
    const { placed, loose } = sort("item-99-move-in.jpg", "item-07-move-in.jpg");
    expect([placed.length, loose.length]).toEqual([0, 2]);
  });
  it("sets aside what isn’t a picture, and knows an iPhone photo with no type", () => {
    const { placed, other } = sortPhotos([file("item-16-move-in.pdf", "application/pdf"), file("item-16-move-in.heic", "")], items);
    expect(other.map((f) => f.name)).toEqual(["item-16-move-in.pdf"]);
    expect(placed.map((p) => p.file.name)).toEqual(["item-16-move-in.heic"]);
  });
});

describe("the walk asks for a photo", () => {
  const out = (now: Rating | null) => thing(1, 4, now);
  it("only when the rating fell and there is no move-out photo", async () => {
    const { wantsPhoto } = await import("../web/src/walk/where.ts");
    expect([2, 4, 5, null].map((r) => wantsPhoto(out(r as Rating | null)))).toEqual([true, false, false, false]);
    expect(wantsPhoto(thing(1, null, 2))).toBe(false);
    const taken = out(2);
    expect(wantsPhoto({ ...taken, moveOut: { ...taken.moveOut, photos: [pic] } })).toBe(false);
  });
});
