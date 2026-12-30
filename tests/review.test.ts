import { describe, expect, it, vi } from "vitest";
import { fingerprint } from "../shared/compare.ts";
import type { Inspection, Item, Rating, Suggestion } from "../shared/types.ts";
import { goFor, keyMeans, savedWords, tooSoon, type Now } from "../web/src/review/act.ts";
import { isUnsaved, keep, reasonShown } from "../web/src/review/kept.ts";
import { firstToOpen, foldedGroups, groupsOf, hold, needsLabelGroups, nextUndecided, orderOf, stepFrom } from "../web/src/review/order.ts";
import { arrange, EMPTY, GAP, MOST_CUT } from "../web/src/review/pictures.ts";
import { Saves, type Want } from "../web/src/review/saves.ts";
import { sayFor } from "../web/src/review/suggest.ts";
import {
  aiLine, aiOffLine, alsoLine, clearedBecause, endOf, heldBack, lowerFirst, progressOf, ratingsLine, readsLine, reasonOf, standing, twoAnswers,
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

  it("opens the first undecided item, or none, which is when the last screen shows", () => {
    const a = item(5, 2), b = item(5, 3);
    expect(firstToOpen([decided(a, "wear"), b])).toBe(b);
    const seen = item(4, 3, { outPhotos: 1 });
    expect(firstToOpen([a, seen])).toBe(seen); // one with a real photo comes first
    expect(firstToOpen([decided(a, "wear"), decided(b, "wear")])).toBeNull();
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
  it("counts decisions, or how far the walk is when there are none", () => {
    expect(progressOf([decided(item(5, 3), "wear"), item(5, 3)]).text).toBe("1 of 2 decided");
    expect(progressOf([item(5, "todo"), item(5, "todo")]).text).toBe("0 of 2 items walked");
    expect(progressOf([item(5, 5), item(5, "todo")]).text).toBe("1 of 2 items walked");
    expect(progressOf([decided(item(5, 3), "wear"), item(5, "todo")]).finished).toBe(false);
    expect(progressOf([decided(item(5, 3), "wear")]).finished).toBe(true);
  });
});

describe("the last screen", () => {
  const end = (items: Item[]) => endOf(inspection(items));
  const words = (items: Item[]) => { const e = end(items); return [e.title, ...e.lines].join(". "); };
  const locked = Array.from({ length: 20 }, () => item(4, null, { reason: "Tenant had changed the lock" }));

  it("says all done only when every item was looked at", () => {
    expect(words([decided(item(5, 2), "wear"), decided(item(4, 1), "damage"), item(4, 4)])).toBe("All done. 2 changes, 1 unsafe");
    expect(words([decided(item(5, 2), "wear"), item(4, null, { name: "Railing" })])).toBe("All decided. Not checked: Railing (Hall)");
    expect(words([decided(item(5, 2), "wear"), ...locked])).toBe("All decided. Not checked: 20 items");
    expect(end([decided(item(5, 2), "wear"), item(4, "todo")])).toMatchObject({ title: "1 left to walk", lines: ["1 change"], go: "walk" });
    expect(end([item(4, "todo"), item(4, "todo")])).toMatchObject({ title: "Nothing walked yet", go: "walk" });
  });

  it("never says nothing for something nobody looked at", () => {
    expect(words(locked)).toBe("0 of 20 checked. “Tenant had changed the lock”");
    expect(end(locked).go).toBe("walk");
    expect(end([item(4, 4), item(5, null)]).title).toBe("No label to choose");
    expect(words([item(4, 4), item(5, "todo")])).toBe("1 left to walk. No label to choose yet");
  });

  it("keeps an unsafe item in the count when nothing could be compared", () => {
    expect(words([item(null, 1), item(null, 4)])).toBe("Nothing to compare. 1 unsafe. No move-in ratings");
  });

  it("says nothing changed only when every item was compared", () => {
    expect(end([item(4, 4), item(5, 5)]).title).toBe("Nothing changed");
    expect(words([item(2, 5), item(3, 4)])).toBe("Nothing got worse. 2 got better");
    expect(end([item(4, 4), item(null, 5)]).title).toBe("All done");
  });

  it("doesn't count a mark that turned out to be old", () => {
    expect(words([decided(item(5, 2), "wear"), decided(item(4, 4, { outNote: "Chip" }), null)])).toBe("All done. 1 change");
  });
});

describe("who decided", () => {
  const worse = item(5, 2);
  const line = (l: ReturnType<typeof aiLine>) => l && [l.text, l.under].filter(Boolean).join(" ");

  it("words AI's pick as a suggestion, in gold, and nothing else in gold", () => {
    expect(aiLine(sayFor(said(worse, agreed("damage")), on), null, false)).toEqual({ text: "AI suggests damage", live: true });
    for (const [say, text] of [
      [{ state: "waiting" }, "AI is reading"], [{ state: "off" }, "AI is off"], [{ state: "failed", why: "" }, "AI didn’t answer"],
      [sayFor(said(worse, { status: "unsure" }), on), "AI isn’t sure"],
    ] as const) expect(aiLine(say, null, false)).toEqual({ text, live: false });
    expect(aiLine({ state: "waiting" }, null, true)!.text).toBe("AI hasn’t answered");
    expect(aiLine({ state: "none" }, null, false)).toBeNull();
  });

  it("keeps AI's word beside a different choice, and says who chose", () => {
    const mine = { label: "wear", suggested: "damage", at: "2026-12-29T15:00:00Z", mine: true } as const;
    const none = { state: "none" } as const;
    expect(line(aiLine(none, mine, false))).toBe("You chose normal wear. AI suggested damage.");
    expect(line(aiLine(none, { ...mine, suggested: "wear" }, false))).toBe("AI suggested normal wear");
    expect(line(aiLine(none, { ...mine, mine: false }, false))).toBe("A person chose normal wear. AI suggested damage.");
    expect(line(aiLine(none, mine, false, true))).toBe("A person chose normal wear. AI suggested damage.");
    expect(line(aiLine(none, { ...mine, label: null }, false))).toBe("You chose nothing new. AI suggested damage.");
    expect(aiLine(none, { ...mine, suggested: null }, false)).toBeNull();
    expect(line(aiLine(none, { ...mine, suggested: null, mine: false }, false))).toBe("A person chose normal wear");
  });

  it("says why an item takes no label, and the two ratings in words", () => {
    expect([item(null, 3), item(2, 5), item(4, 4), item(4, "todo"), worse].map(standing)).toEqual(["Can’t be compared", "Got better", "Same as at move-in", "Not walked yet", ""]);
    expect([item(5, 2), item(4, 4), item(null, 3), item(4, null), item(4, "todo"), item(null, null)].map(ratingsLine))
      .toEqual(["Excellent to Poor", "Still Good", "No move-in rating, now Fair", "Was Good", "Was Good", "Not rated"]);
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

  it("shows the saved reason and the exact words under the item, and says when the two reads disagree", () => {
    const evidence = [{ when: "moveOut", quote: "Swollen by the sink" }, { when: "moveOut", quote: "Swollen by the sink" }, { when: "moveIn", quote: "Fine" }] as Suggestion["evidence"];
    expect(reasonOf({ state: "agree", label: "damage", s: { ...base, reason: "It is swollen.", evidence } })).toEqual({ why: "It is swollen.", differ: "", quotes: [{ said: "Swollen by the sink", when: "move-out" }, { said: "Fine", when: "move-in" }] });
    const split = { ...base, evidence: [], secondRead: { label: "wear", mark: null, agrees: false } as const, reason: "Two separate reads of the notes disagree. The first says Damage: It is swollen. The second says Normal wear: It is old." };
    expect(reasonOf({ state: "unsure", s: split })).toEqual({ why: "", differ: "The two AI reads disagree. One says damage, the other says normal wear.", quotes: [] });
    expect(reasonOf({ state: "unsure", s: { ...split, reason: "They differ." } })!.differ).toBe("The two AI reads disagree.");
    expect([reasonOf({ state: "off" }), reasonOf({ state: "waiting" }), reasonOf({ state: "none" })]).toEqual([null, null, null]);
  });

  it("says which check kept a label from being picked, once", () => {
    const checks = [{ name: "a", passed: true, detail: "" }, { name: "b", passed: false, detail: "No move-in note." }];
    expect(heldBack({ ...base, checks })).toBe("No move-in note.");
    expect(heldBack({ ...base, checks, secondRead: { label: null, mark: null, agrees: false } })).toBe("");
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

describe("the way on", () => {
  const a = said(item(5, 2, { name: "Floor" }), agreed("damage")), b = item(4, 2, { name: "Heater", room: "Kitchen" });
  const now = (over: Partial<Now>): Now => ({ inspection: inspection([a, b]), order: [a, b], item: a, say: sayFor(a, on), chosen: false, failed: false, finished: false, aiReady: true, slow: false, ...over });

  it("agrees, then goes on, in the same place", () => {
    expect(goFor(now({}))).toMatchObject({ kind: "agree", title: "Agree: damage" });
    expect(goFor(now({ chosen: true }))).toMatchObject({ kind: "next", to: "item", title: "Next: Heater", short: "Next" });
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

  it("ends on the last screen, and says so when something is left to walk", () => {
    const done = decided(a, "damage"), walk = item(4, "todo");
    expect(goFor(now({ inspection: inspection([done]), order: [done], item: done, chosen: true }))).toMatchObject({ to: "end", title: "Done" });
    expect(goFor(now({ inspection: inspection([done, walk]), order: [done], item: done, chosen: true }))).toMatchObject({ to: "end", title: "What’s left" });
    // The label isn't on the server yet, so nothing is done.
    expect(goFor(now({ inspection: inspection([a]), order: [a], chosen: true })).kind).toBe("wait");
  });

  it("only looks around once the report is finished", () => {
    const x = decided(a, "damage"), y = decided(b, "wear");
    const over = { inspection: inspection([x, y], { finishedAt: "2026-12-29T00:00:00Z" }), order: [x, y], chosen: true, finished: true };
    expect(goFor(now({ ...over, item: x }))).toMatchObject({ kind: "next", title: "Next: Heater" });
    expect(goFor(now({ ...over, item: y }))).toMatchObject({ kind: "next", to: "end" });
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

describe("two photos in the space there is", () => {
  const flat = { width: 1200, height: 900 }, tall = { width: 900, height: 1200 }, strip = { width: 1600, height: 200 };

  it("stacks them on a tall phone and fills the width", () => {
    expect(arrange({ width: 374, height: 430 }, [flat, flat])).toEqual({ way: "stacked", heights: [212, 212], whole: [false, false] });
  });

  it("puts them beside each other when there is little height, never cutting off more than allowed", () => {
    const short = arrange({ width: 374, height: 280 }, [flat, flat]);
    expect([short.way, short.whole]).toEqual(["beside", [false, false]]);
    expect(1 - 184.5 / short.heights[0]! / (4 / 3)).toBeLessThanOrEqual(MOST_CUT + 0.01);
    expect(arrange({ width: 374, height: 430 }, [tall, tall]).way).toBe("beside");
  });

  it("shows the whole photo where filling would hide too much of it", () => {
    expect(arrange({ width: 374, height: 430 }, [flat, strip]).whole).toContain(true);
    expect(arrange({ width: 900, height: 380 }, [flat, tall], true)).toMatchObject({ way: "beside", whole: [false, true] });
  });

  it("gives a photo the room that a missing one doesn't need", () => {
    expect(arrange({ width: 374, height: 430 }, [null, flat]).heights).toEqual([EMPTY, 430 - GAP - EMPTY]);
    expect(arrange({ width: 304, height: 150 }, [null, flat])).toMatchObject({ way: "beside", whole: [false, false] }); // too little height for both
    expect(arrange({ width: 900, height: 380 }, [null, flat], true).way).toBe("beside");
  });
});
