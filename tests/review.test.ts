import { describe, expect, it, vi } from "vitest";
import { fingerprint } from "../shared/compare.ts";
import type { Inspection, Item, Rating, Suggestion } from "../shared/types.ts";
import { goFor, keyMeans, savedWords, tooSoon, type Now } from "../web/src/review/act.ts";
import { isUnsaved, keep, reasonShown } from "../web/src/review/kept.ts";
import { firstToOpen, foldedGroups, groupsOf, hold, needsLabelGroups, nextUndecided, orderOf, stepFrom } from "../web/src/review/order.ts";
import { Saves, type Want } from "../web/src/review/saves.ts";
import { sayFor } from "../web/src/review/suggest.ts";
import {
  aiOffLine, alsoLine, canFlip, clearedBecause, figuresOf, heldBack, lowerFirst, missingPhoto, moveInEvidence, photoLine, progressOf, quotesToMark, readsLine, restLine, spotOf,
  twoAnswers, wholeBoard,
} from "../web/src/review/words.ts";

let count = 0;
const photo = { id: "p", file: "p.jpg", width: 4, height: 3, addedAt: "" };
interface Over { name?: string; room?: string; inNote?: string; outNote?: string; reason?: string; inPhotos?: number; outPhotos?: number }
function item(before: Rating | null, after: Rating | null | "todo", over: Over = {}): Item {
  const number = ++count;
  return {
    id: `item${number}`, number, room: over.room ?? "Hall", name: over.name ?? `Thing ${number}`, ageAtMoveIn: "",
    moveIn: { rating: before, note: over.inNote ?? "", photos: Array(over.inPhotos ?? 0).fill(photo) },
    moveOut: {
      rating: after === "todo" ? null : after, note: over.outNote ?? "", photos: Array(over.outPhotos ?? 0).fill(photo),
      status: after === "todo" ? "todo" : after === null ? "not_checked" : "rated", notCheckedReason: over.reason ?? "", via: "tap", enteredAt: null,
    },
    addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: "",
  };
}
const inspection = (items: Item[], over: Partial<Inspection> = {}): Inspection => ({
  id: "i", unit: "Apartment 1", building: "", moveInDate: "2024-09-01", moveOutDate: "2026-12-15", sourceFile: "", rooms: [...new Set(items.map((i) => i.room))],
  items, importNotes: [], createdAt: "", updatedAt: "", finishedAt: null, ...over,
});
const said = (i: Item, s: Partial<Suggestion>): Item => ({
  ...i,
  suggestion: {
    kind: "label", status: "ok", label: null, alternative: null, mark: null, reason: "", evidence: [], checkNext: "", checks: [], secondRead: null, model: "", at: "", basedOn: fingerprint(i), ...s,
  },
});
const decided = (i: Item, label: "wear" | "damage" | "maintenance" | null, suggested: typeof label = null, at = "2026-12-29T10:00:00Z"): Item => ({ ...i, decision: { label, suggested, note: "", at } });
const agreed = (label: "wear" | "damage" | "maintenance") => ({ label, secondRead: { label, mark: null, agrees: true } });
const on = { ready: true, provider: "anthropic", model: "", why: "" } as const;
const off = { ready: false, provider: "none", model: "", why: "" } as const;
const names = (items: Item[]) => items.map((i) => i.name);

describe("the order of the list", () => {
  const all = [
    item(5, 3, { name: "Walls", room: "Hall" }),
    item(4, 1, { name: "Railing", room: "Balcony" }),
    said(item(4, 4, { name: "Sink", room: "Bath", outNote: "Chip" }), { kind: "new_mark", mark: "new" }),
    item(3, 3, { name: "Shelf", room: "Bath", outNote: "Dusty" }),
    item(null, 3, { name: "Ceiling", room: "Hall" }),
    item(2, 5, { name: "Oven", room: "Bath" }),
    item(4, 4, { name: "Door", room: "Hall" }),
    item(4, 2, { name: "Tap", room: "Bath" }),
    item(4, "todo", { name: "Window", room: "Balcony" }),
    item(null, 1, { name: "Outlet", room: "Bath" }),
  ];
  const i = inspection(all, { rooms: ["Hall", "Bath", "Balcony"] });

  it("puts unsafe first, then marks the ratings miss, then the rooms as they are walked", () => {
    expect(needsLabelGroups(groupsOf(i)).map((g) => [g.name, names(g.items)])).toEqual([
      ["Unsafe", ["Outlet", "Railing"]], ["New mark", ["Sink"]], ["Note to read", ["Shelf"]], ["Hall", ["Walls"]], ["Bath", ["Tap"]],
    ]);
    expect(foldedGroups(groupsOf(i)).map((g) => [g.name, names(g.items)])).toEqual([["Got better", ["Oven"]], ["Can’t be compared", ["Ceiling"]], ["Unchanged", ["Door"]]]);
  });

  it("lists every item once, and only steps through what somebody walked", () => {
    expect(groupsOf(i).flatMap((g) => g.items)).toHaveLength(all.length);
    expect(names(orderOf(groupsOf(i)))).not.toContain("Window");
  });

  it("keeps a room that isn't in the walking order", () => {
    const extra = inspection([item(5, 2, { room: "Loft", name: "Beam" })], { rooms: ["Hall"] });
    expect(groupsOf(extra)[0]!.name).toBe("Loft");
  });

  it("finds the next one without a label, round to the top, and never itself", () => {
    const order = orderOf(groupsOf(i));
    const at = (name: string) => order.find((x) => x.name === name)!.id;
    expect(nextUndecided(order, at("Railing"))!.name).toBe("Sink");
    expect(nextUndecided(order, at("Tap"))!.name).toBe("Railing"); // Outlet can't be compared, so it takes no label
    expect(nextUndecided(order, "")!.name).toBe("Railing");
    const one = [item(5, 2)];
    expect(nextUndecided(one, one[0]!.id)).toBeNull();
  });

  it("steps one at a time and stops at the ends", () => {
    const order = [item(5, 2), item(5, 2)];
    expect(stepFrom(order, order[0]!.id, 1)).toBe(order[1]);
    expect(stepFrom(order, order[1]!.id, 1)).toBeNull();
    expect(stepFrom(order, order[0]!.id, -1)).toBeNull();
    expect(stepFrom(order, "gone", 1)).toBe(order[0]);
  });

  it("opens the first undecided item, or the last one once all are decided, or none", () => {
    const a = item(5, 2), b = item(5, 3);
    expect(firstToOpen([decided(a, "wear"), b])).toBe(b);
    expect(firstToOpen([decided(a, "wear"), decided(b, "wear")])!.id).toBe(b.id);
    expect(firstToOpen([item(4, 4), item(null, 2)])).toBeNull();
  });
});

describe("rows stay put", () => {
  const mark = item(4, 4, { name: "Counter", outNote: "Scratches" });
  const other = item(5, 3);
  const first = hold(new Map(), [mark, other], other.id, true);
  const old = said(mark, { kind: "new_mark", mark: "already_there" });

  it("doesn't move a row when AI answers, until another item is opened", () => {
    expect(first.get(mark.id)!.place).toBe("read");
    expect(hold(first, [old, other], other.id, false).get(mark.id)!.place).toBe("read");
    expect(hold(first, [old, other], "elsewhere", true).get(mark.id)!.place).toBe("same");
  });

  it("never moves the open item, but does move one whose own rating changed", () => {
    expect(hold(first, [old, other], mark.id, true).get(mark.id)!.place).toBe("read");
    const worse: Item = { ...mark, moveOut: { ...mark.moveOut, rating: 1 } };
    expect(hold(first, [worse, other], other.id, false).get(mark.id)!.place).toBe("unsafe");
    expect(hold(first, [worse, other], mark.id, false).get(mark.id)!.place).toBe("read");
  });

  it("lets an item in as soon as it is walked", () => {
    const waiting = item(5, "todo");
    const before = hold(new Map(), [waiting], waiting.id, true);
    const walked: Item = { ...waiting, moveOut: { ...waiting.moveOut, status: "rated", rating: 2 } };
    expect(hold(before, [walked], waiting.id, false).get(waiting.id)!.place).toBe("room");
  });
});

describe("what the counts may say", () => {
  it("prints zeros only once every item was compared", () => {
    expect(figuresOf([item(5, 3), item(4, 4)]).map((f) => [f.value, f.name])).toEqual([[1, "got worse"], [0, "got better"], [1, "same rating"], [0, "can’t be compared"]]);
    expect(figuresOf([item(5, 3), item(4, "todo")]).map((f) => f.value)).toEqual([1]);
    expect(figuresOf([item(5, null), item(4, null)])).toEqual([{ key: "gaps", value: 2, name: "can’t be compared", under: "nobody saw them" }]);
    expect(figuresOf([item(5, 3)]).map((f) => f.value)).toEqual([1]);
  });

  it("splits the same ratings by what a person still has to check", () => {
    const mark = said(item(4, 4, { outNote: "Chip" }), { kind: "new_mark", mark: "new" });
    const under = (i: Item) => figuresOf([i, item(5, 3)]).find((f) => f.key === "same")!.under;
    expect(under(mark)).toBe("1 to check");
    expect(under(decided(mark, "damage"))).toBe("1 new mark");
    expect(under(decided(mark, null))).toBe("");
  });

  it("counts decisions, or how far the walk is when there are none", () => {
    expect(progressOf([decided(item(5, 3), "wear"), item(5, 3)]).text).toBe("1 of 2 decided");
    expect(progressOf([item(5, "todo"), item(5, "todo")]).text).toBe("0 of 2 items walked");
    expect(progressOf([item(5, 5), item(5, "todo")]).text).toBe("1 of 2 items walked");
    expect(progressOf([decided(item(5, 3), "wear"), item(5, "todo")]).finished).toBe(false);
    expect(progressOf([decided(item(5, 3), "wear")]).finished).toBe(true);
  });

  it("says what needs no label, without the zeros", () => {
    expect(restLine([item(4, 4), item(2, 5), item(null, 3), item(4, null)])).toBe("1 unchanged, 1 got better, 2 can’t be compared");
  });
});

describe("the board when no item needs a person", () => {
  const words = (items: Item[]) => { const w = wholeBoard(inspection(items)); return [w.title, ...w.lines].join(" "); };

  it("never says nothing was found when nobody looked", () => {
    const locked = Array.from({ length: 20 }, () => item(4, null, { reason: "Tenant had changed the lock" }));
    expect(words(locked)).toMatch(/^Nobody could check any of the 20 items The reason given: “Tenant had changed the lock”/);
    expect(words(locked)).not.toMatch(/nothing/i);
    expect(wholeBoard(inspection(locked)).go).toBe("walk");
  });

  it("names an unsafe item even when it can't be compared", () => {
    const text = words([item(null, 1, { name: "Outlet", room: "Kitchen" }), item(null, 4)]);
    expect(text).toContain("Unsafe: Outlet (Kitchen). Get this fixed today.");
    expect(text).toContain("2 items have no move-in rating");
    expect(text).not.toMatch(/nothing/i);
  });

  it("says nothing changed only when every item was compared", () => {
    expect(wholeBoard(inspection([item(4, 4), item(5, 5)])).title).toBe("Nothing changed");
    expect(wholeBoard(inspection([item(4, 4), item(5, null)])).title).toBe("No label to choose");
    expect(words([item(4, 4), item(5, null)])).toContain("Nobody checked 1 item.");
    expect(words([item(4, 4), item(5, "todo")])).toContain("1 of 2 items hasn’t been walked");
  });

  it("sends a person to the notes on items that got better", () => {
    expect(words([item(2, 5, { outNote: "Repainted, but there is a new hole" }), item(3, 4)])).toBe("Nothing got worse 2 items got better. 1 of them has a note, so read it too.");
  });
});

describe("who decided", () => {
  const worse = item(5, 2);
  const line = (s: ReturnType<typeof spotOf>) => s.who.map((w) => w.text).join(" ");

  it("shows AI's word as a suggestion and never as a choice", () => {
    const i = said(worse, agreed("damage"));
    const s = spotOf(i, sayFor(i, on), null);
    expect([s.state, s.word, line(s)]).toEqual(["suggested", "Damage", "Suggested by AI. Not decided yet."]);
  });

  it("leaves a blank when AI is waiting, off, failed or unsure", () => {
    expect(line(spotOf(worse, sayFor(worse, on), null))).toBe("Not decided yet.");
    for (const i of [said(worse, { status: "failed" }), said(worse, { status: "unsure", secondRead: { label: null, mark: null, agrees: false } })]) {
      const s = spotOf(i, sayFor(i, on), null);
      expect([s.state, s.word, line(s)]).toEqual(["empty", "", "Not picked. You choose."]);
    }
    expect(line(spotOf(worse, sayFor(worse, off), null))).toBe("Not picked. You choose.");
  });

  it("keeps AI's word beside a different choice, and says who chose", () => {
    const mine = { label: "wear", suggested: "damage", at: "2026-12-29T15:00:00Z", mine: true } as const;
    const s = spotOf(worse, { state: "none" }, mine);
    expect([s.word, s.struck, line(s)]).toEqual(["Normal wear", "Damage", "Chosen by you. AI suggested Damage."]);
    expect(line(spotOf(worse, { state: "none" }, { ...mine, suggested: "wear" }))).toBe("Chosen by you. AI suggested the same.");
    expect(line(spotOf(worse, { state: "none" }, { ...mine, unsaved: true }))).toBe("Chosen by you. Not saved yet. AI suggested Damage.");
    expect(line(spotOf(worse, { state: "none" }, { ...mine, mine: false }))).toBe("Chosen by a person, Dec 29, 2026. AI suggested Damage.");
    expect(line(spotOf(worse, { state: "none" }, { ...mine, label: null, suggested: null }))).toBe("Chosen by you. It gets no label in the report.");
  });

  it("offers no label where none belongs", () => {
    expect(spotOf(item(null, 3), { state: "none" }, null).word).toBe("No label needed");
  });
});

describe("what AI said, from what was saved", () => {
  const base = said(item(4, 2), {}).suggestion!;
  const read = (label: Suggestion["label"], mark: Suggestion["mark"], agrees = true) => readsLine({ ...base, secondRead: { label, mark, agrees } });

  it("words the two reads from the two reads", () => {
    expect(read("damage", null)).toBe("Read twice. Both said Damage.");
    expect(read(null, null)).toBe("Read twice. Neither chose a label.");
    expect(read(null, "new")).toBe("Read twice. Both said the mark is new.");
    expect(read("damage", "new")).toBe("Read twice. Both said new, and Damage.");
    expect(read(null, "cannot_tell")).toBe("Read twice. Neither could tell if it’s new.");
    expect(read("wear", null, false)).toBe("Read twice. The answers differed.");
    expect(readsLine(base)).toBe("");
    expect(readsLine({ ...base, checks: [{ name: "Second read agrees", passed: false, detail: "The second read didn’t finish." }] })).toBe("Read once. The second read didn’t finish.");
  });

  it("shows the second label that fits", () => {
    expect(alsoLine({ ...base, label: "maintenance", alternative: "damage" })).toBe("Could also be Damage.");
    expect(alsoLine(base)).toBe("");
  });

  it("gives both answers the same space when they differ, and falls back to the sentence", () => {
    const secondRead = { label: "wear", mark: null, agrees: false } as const;
    expect(twoAnswers({ ...base, secondRead, reason: "Two separate reads of the notes disagree. The first says Damage: It is swollen. Nobody saw it. The second says Normal wear: It is old." }))
      .toEqual([{ said: "Damage", why: "It is swollen. Nobody saw it." }, { said: "Normal wear", why: "It is old." }]);
    expect(twoAnswers({ ...base, secondRead, reason: "Two separate reads of the notes disagree. The first says a new mark: A chip. The second says nothing new." })![1]).toEqual({ said: "nothing new", why: "" });
    expect(twoAnswers({ ...base, secondRead, reason: "They differ." })).toBeNull();
    expect(twoAnswers({ ...base, reason: "One reason." })).toBeNull();
  });

  it("says which check kept a label from being picked, once", () => {
    const checks = [{ name: "a", passed: true, detail: "" }, { name: "b", passed: false, detail: "No move-in note." }];
    expect(heldBack({ ...base, checks })).toBe("No move-in note.");
    expect(heldBack({ ...base, checks, secondRead: { label: null, mark: null, agrees: false } })).toBe("");
  });

  it("marks quoted words only when they are part of a note", () => {
    const s = { ...base, evidence: [{ when: "moveOut" as const, quote: "burn" }] };
    expect(quotesToMark("Deep burn mark in the middle", s, "moveOut")).toEqual(["burn"]);
    expect(quotesToMark("burn", s, "moveOut")).toEqual([]);
    expect(quotesToMark("Deep burn mark in the middle", s, "moveIn")).toEqual([]);
  });

  it("never proposes a label from an old, failed or split answer", () => {
    const i = said(item(5, 2), agreed("damage"));
    expect(sayFor(i, on).state).toBe("agree");
    expect(sayFor(i, off).state).toBe("agree"); // saved suggestions still show with AI off
    expect(sayFor({ ...i, suggestion: { ...i.suggestion!, basedOn: "older" } }, on).state).toBe("waiting");
    expect(sayFor({ ...i, suggestion: { ...i.suggestion!, secondRead: { label: "wear", mark: null, agrees: false } } }, on).state).toBe("unsure");
    expect(sayFor(decided(item(5, 2), "wear"), on).state).toBe("none"); // nobody is asked after a decision, so nothing is on its way
    expect(sayFor(item(2, 5), on).state).toBe("none");
  });

  it("doesn't deny suggestions that are on the screen", () => {
    expect(aiOffLine([said(item(5, 2), agreed("damage"))])).toContain("still here");
    expect(aiOffLine([item(5, 2)])).toContain("choose each label yourself");
  });

  it("lowers only a first letter that isn't an initial", () => {
    expect(lowerFirst("Look closely")).toBe("look closely");
    expect(lowerFirst("TV mount")).toBe("TV mount");
    expect(lowerFirst("")).toBe("");
  });
});

describe("photos and move-in evidence", () => {
  it("says in one line what there is from move-in", () => {
    expect(moveInEvidence(item(4, 2))).toBe("From move-in: only a rating.");
    expect(moveInEvidence(item(4, 2, { inNote: "Faded" }))).toBe("From move-in: a rating and a note.");
    expect(moveInEvidence(item(4, 2, { inNote: "Faded", inPhotos: 2 }))).toBe("From move-in: a rating, a note and 2 photos.");
    expect(moveInEvidence(item(null, 2, { inNote: "Boxes in the way" }))).toBe("From move-in: a note, but no rating.");
    expect(moveInEvidence(item(null, 2))).toBe("There is no rating, note or photo from move-in.");
  });

  it("offers Flip only for two photos of the same view", () => {
    const both = item(4, 2, { inPhotos: 1, outPhotos: 1 });
    const seen = (sameView: "yes" | "partly") => ({ ...both, photoCheck: { status: "ok" as const, sameView, differences: [], mismatch: "", checkNext: "", model: "", at: "", basedOn: "" } });
    expect([canFlip(both), canFlip(seen("partly")), canFlip(seen("yes"))]).toEqual([false, false, true]);
    expect(photoLine(seen("yes"), false)).toBe("AI compared the photos: no clear difference");
    expect(photoLine(both, false)).toBe("AI is comparing the photos");
    expect(photoLine(both, true)).toBe("");
    expect(photoLine(item(4, 2, { outPhotos: 1 }), false)).toBe("");
    expect(missingPhoto(item(4, 2, { outPhotos: 1 }), "moveIn")).toContain("can’t show if this is new");
  });
});

describe("the fourth cell", () => {
  const a = said(item(5, 2, { name: "Floor" }), agreed("damage")), b = item(4, 2, { name: "Heater", room: "Kitchen" });
  const now = (over: Partial<Now>): Now => ({ inspection: inspection([a, b]), order: [a, b], item: a, say: sayFor(a, on), chosen: false, failed: false, finished: false, aiReady: true, slow: false, ...over });

  it("agrees, then goes on, in the same place", () => {
    expect(goFor(now({}))).toMatchObject({ kind: "agree", title: "Agree: damage" });
    expect(goFor(now({ chosen: true }))).toMatchObject({ kind: "next", to: "item", title: "Next: Heater", under: "Kitchen, 4 to 2" });
  });

  it("never agrees when nothing is picked", () => {
    expect(goFor(now({ item: b, say: { state: "waiting" } })).kind).toBe("wait");
    expect(goFor(now({ item: b, say: { state: "waiting" }, slow: true })).kind).toBe("ask-again");
    expect(goFor(now({ item: b, say: { state: "failed", why: "" } })).kind).toBe("ask-again");
    expect(goFor(now({ item: b, say: { state: "off" }, aiReady: false })).kind).toBe("wait");
    const mark = said(item(4, 4, { outNote: "Chip" }), { kind: "new_mark", status: "unsure", mark: "new" });
    expect(goFor(now({ item: mark, say: sayFor(mark, on) })).kind).toBe("nothing");
  });

  it("offers another try before anything else", () => {
    expect(goFor(now({ chosen: true, failed: true })).kind).toBe("save-again");
  });

  it("goes to the report, or back to the walk, after the last label", () => {
    const done = decided(a, "damage"), walk = item(4, "todo");
    expect(goFor(now({ inspection: inspection([done]), order: [done], item: done, chosen: true }))).toMatchObject({ to: "report", under: "1 of 1 decided" });
    expect(goFor(now({ inspection: inspection([done, walk]), order: [done], item: done, chosen: true }))).toMatchObject({ to: "walk", under: "1 item not walked yet" });
    // The label isn't on the server yet, so the report would still be locked.
    expect(goFor(now({ inspection: inspection([a]), order: [a], chosen: true })).kind).toBe("wait");
  });

  it("only looks around once the report is finished", () => {
    const x = decided(a, "damage"), y = decided(b, "wear");
    const over = { inspection: inspection([x, y], { finishedAt: "2026-12-29T00:00:00Z" }), order: [x, y], chosen: true, finished: true };
    expect(goFor(now({ ...over, item: x }))).toMatchObject({ kind: "next", title: "Next: Heater" });
    expect(goFor(now({ ...over, item: y }))).toMatchObject({ kind: "next", to: "report" });
  });
});

describe("guards", () => {
  it("ignores a press for half a second after something changed", () => {
    expect([tooSoon(1000, 1000), tooSoon(1000, 1499), tooSoon(1000, 1500)]).toEqual([true, true, false]);
  });

  it("saves a label by key only from inside the open item", () => {
    expect(keyMeans("2", "item")).toEqual({ label: "damage" });
    for (const where of ["typing", "dialog", "control", "list", "elsewhere"] as const) for (const key of ["1", "2", "3", "0", "Enter"]) expect(keyMeans(key, where)).toBeNull();
    expect(keyMeans("2", "item", true)).toBeNull(); // a key held down
    expect(keyMeans("Enter", "item")).toEqual({ go: true });
    expect(keyMeans("4", "item")).toBeNull();
  });

  it("moves through the list from anywhere but a field or a dialog, with Caps Lock on too", () => {
    expect([keyMeans("j", "elsewhere"), keyMeans("K", "control"), keyMeans("ArrowDown", "list"), keyMeans("j", "list", true)]).toEqual([{ step: 1 }, { step: -1 }, { step: 1 }, { step: 1 }]);
    expect([keyMeans("j", "typing"), keyMeans("j", "dialog"), keyMeans("ArrowDown", "item")]).toEqual([null, null, null]);
  });
});

describe("saving", () => {
  const wear: Want = { label: "wear", note: "" }, damage: Want = { label: "damage", note: "" };
  const say = (e: unknown) => (e as Error).message;

  it("lets the last choice win, and sends one at a time", async () => {
    const sent: Want[] = [];
    let release = () => {};
    const saves = new Saves((_, want) => { sent.push(want); return new Promise<void>((r) => { release = r; }); }, say);
    const first = saves.ask("a", wear);
    void saves.ask("a", { label: "maintenance", note: "" });
    const last = saves.ask("a", damage);
    expect(sent).toEqual([wear]);
    release();
    await vi.waitFor(() => expect(sent).toEqual([wear, damage]));
    release();
    expect(await Promise.all([first, last])).toEqual([true, true]);
    expect(saves.all().size).toBe(0);
  });

  it("keeps a choice that failed, on its own item, until it is tried again", async () => {
    let down = true;
    const saves = new Saves(async (id) => { if (down && id === "a") throw new Error("No signal."); }, say);
    expect(await saves.ask("a", damage)).toBe(false);
    expect(await saves.ask("b", wear)).toBe(true);
    expect(saves.get("a")).toEqual({ want: damage, state: "failed", problem: "No signal." });
    down = false;
    expect(await saves.retry("a")).toBe(true);
    expect(saves.get("a")).toBeUndefined();
    expect(await saves.retry("a")).toBe(false);
  });

  it("tells the screen about each change with a new map", async () => {
    const saves = new Saves(async () => {}, say);
    const seen = new Set<unknown>([saves.all()]);
    saves.subscribe(() => seen.add(saves.all()));
    await saves.ask("a", wear);
    expect(seen.size).toBe(3);
  });

  it("reads out what was saved and how many are left", () => {
    const x = item(5, 2, { name: "Floor" });
    expect(savedWords(x, "wear", inspection([decided(x, "wear"), item(5, 2)]))).toBe("Floor: Normal wear. Saved. 1 left to decide.");
    expect(savedWords(x, null, inspection([decided(x, null)]))).toBe("Floor: nothing new here. Saved. Every change has a decision.");
    expect(savedWords(x, undefined, inspection([x]))).toBe("Floor: label cleared. Saved. 1 left to decide.");
  });
});

describe("a typed reason", () => {
  const box = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m }; };

  it("is still there after a reload, on its own item", () => {
    const b = box();
    keep("i", b).write("a", "Ask unit 310 first");
    const again = keep("i", b);
    expect([again.reason("a"), again.reason("b"), keep("other", b).reason("a")]).toEqual(["Ask unit 310 first", undefined, undefined]);
    again.write("a", null);
    expect(b.m.size).toBe(0);
  });

  it("survives a broken or missing store", () => {
    const b = box();
    b.setItem("handover-reasons:i", "{not json");
    expect(keep("i", b).reason("a")).toBeUndefined();
    b.setItem("handover-reasons:i", '{"a":5,"b":"kept"}');
    expect([keep("i", b).reason("a"), keep("i", b).reason("b")]).toEqual([undefined, "kept"]);
  });

  it("is shown before what another device saved, and an emptied box stays empty", () => {
    expect([reasonShown("mine", "theirs"), reasonShown("", "theirs"), reasonShown(undefined, "theirs"), reasonShown(undefined, undefined)]).toEqual(["mine", "", "theirs", ""]);
    expect([isUnsaved("a ", "a"), isUnsaved("b", "a"), isUnsaved("", "a"), isUnsaved(undefined, "a")]).toEqual([false, true, true, false]);
  });

  it("knows which labels were chosen here", () => {
    const k = keep("i", box()), x = decided(item(5, 2), "wear");
    expect(k.isMine(x)).toBe(false);
    k.choseHere(x.id, x.decision!.at);
    expect(k.isMine(x)).toBe(true);
    expect(k.isMine(decided(x, "damage", null, "2026-12-30T09:00:00Z"))).toBe(false); // someone else, later
  });

  it("explains a label that another device cleared", () => {
    const x = decided(item(5, 2), "wear");
    const before = { item: x, decision: x.decision! };
    expect(clearedBecause(before, { ...x, decision: null, moveOut: { ...x.moveOut, rating: 3 } })).toBe("The rating changed, so this needs a new decision. It was Normal wear.");
    expect(clearedBecause(before, { ...x, decision: null, moveOut: { ...x.moveOut, note: "Now worse" } })).toContain("The note changed");
    expect(clearedBecause(before, { ...x, decision: null })).toBe("The label was cleared on another screen. It was Normal wear.");
    expect(clearedBecause(before, x)).toBe("");
  });
});
