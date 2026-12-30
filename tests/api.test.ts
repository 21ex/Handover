import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotoFiles } from "../server/photos.ts";
import { createApp, type Ai } from "../server/routes.ts";
import { Store } from "../server/store.ts";
import { fingerprint, questionFor, summarize } from "../shared/compare.ts";
import type { Inspection, Item, PhotoCheck, Suggestion, Trade } from "../shared/types.ts";

const sample = readFileSync(new URL("../sample/maple-court-210.xlsx", import.meta.url));

/** Stands in for the AI. Its answers are plain so the tests can see where they went. */
function pretendAi(over: Partial<Ai> = {}) {
  return {
    health: vi.fn<Ai["health"]>(over.health ?? (() => ({ ready: true, provider: "anthropic", model: "pretend", why: "" }))),
    suggest: vi.fn<Ai["suggest"]>(over.suggest ?? (async (item) => suggestion(item))),
    checkPhotos: vi.fn<Ai["checkPhotos"]>(over.checkPhotos ?? (async () => photoCheck())),
    draftRoom: vi.fn<Ai["draftRoom"]>(
      over.draftRoom ?? (async (room, items, transcript) => ({ room, transcript, entries: [], leftover: [transcript], notMentioned: items.map((i) => i.id) })),
    ),
    suggestTrades: vi.fn<Ai["suggestTrades"]>(over.suggestTrades ?? (async (items) => plumberFor(items))),
    readPlan: vi.fn<Ai["readPlan"]>(over.readPlan ?? (async (_, rooms) => ({ rooms: { [rooms[0]!]: { x: 0, y: 0, w: 0.5, h: 0.5 } }, sizes: { [rooms[0]!]: { w: 3, d: 2, from: "plan" } }, wide: 6, wideFrom: "printed", units: "m" }))),
  };
}
const suggestion = (item: Item, over: Partial<Suggestion> = {}): Suggestion => ({
  kind: questionFor(item)!, status: "ok", label: "wear", alternative: null, mark: questionFor(item) === "new_mark" ? "new" : null, reason: `About: ${item.moveOut.note}`,
  evidence: [], checkNext: "", checks: [], secondRead: null, model: "pretend", at: "", basedOn: fingerprint(item), ...over,
});
const plumberFor = (items: Item[]): Record<string, Trade> => Object.fromEntries(items.map((i) => [i.id, "plumber"]));
const photoCheck = (over: Partial<PhotoCheck> = {}): PhotoCheck => ({ status: "ok", sameView: "yes", differences: [], mismatch: "", checkNext: "", model: "pretend", at: "", basedOn: "", ...over });

let dataDir: string;
let ai: ReturnType<typeof pretendAi>;
let running: ReturnType<typeof createApp>;
let store: Store;

async function start(over: Partial<Ai> = {}, waitMs = 5) {
  ai = pretendAi(over);
  store = await Store.open(dataDir);
  running = createApp({ store, photos: await PhotoFiles.open(dataDir), ai, waitMs, sampleFile: path.join(import.meta.dirname, "../sample/maple-court-210.xlsx") });
}
beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "handover-test-"));
  await start();
});
afterEach(async () => {
  running.assistant.stop();
  await store.idle();
  await rm(dataDir, { recursive: true, force: true });
});

async function send(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const form = body instanceof FormData;
  const res = await running.app.request(url, {
    method,
    headers: body && !form ? { "content-type": "application/json", ...headers } : headers,
    body: form ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as any, headers: res.headers };
}
async function ok(method: string, url: string, body?: unknown, headers?: Record<string, string>): Promise<Inspection> {
  const res = await send(method, url, body, headers);
  expect(res.body.error).toBeUndefined();
  expect(res.status).toBe(200);
  return res.body;
}
const refused = async (status: number, message: string | RegExp, ...request: Parameters<typeof send>) => {
  const res = await send(...request);
  expect(res.body.error).toMatch(message);
  expect(res.status).toBe(status);
};
const importSample = (headers?: Record<string, string>) => {
  const form = new FormData();
  form.append("file", new File([new Uint8Array(sample)], "sample.xlsx"));
  return ok("POST", "/api/inspections/import", form, headers);
};
const numbered = (i: Inspection, n: number) => i.items.find((x) => x.number === n)!;
const at = (i: Inspection, n: number, rest: string) => `/api/inspections/${i.id}/items/${numbered(i, n).id}/${rest}`;
const current = (i: Inspection) => ok("GET", `/api/inspections/${i.id}`);
/** The inspection once nothing is waiting for the AI any more. */
const settled = async (i: Inspection) => {
  await running.assistant.idle();
  return current(i);
};

describe("loading and listing", () => {
  it("imports a file, lists it, and still has it after a restart", async () => {
    const made = await importSample();
    expect(made).toMatchObject({ unit: "Apartment 210", finishedAt: null });
    expect(await ok("GET", "/api/inspections")).toHaveLength(1);
    await start();
    expect(await current(made)).toEqual(made);
  });

  it("loads the sample apartment with only its move-in record", async () => {
    const [tried, loaded] = [await ok("POST", "/api/inspections/sample"), await importSample()];
    const plain = (i: Inspection) => i.items.map(({ id: _, updatedAt: __, ...rest }) => rest);
    expect(plain(tried)).toEqual(plain(loaded));
    for (const i of tried.items) expect(i).toMatchObject({ moveIn: { photos: [] }, moveOut: { status: "todo", rating: null, note: "", photos: [] }, decision: null, suggestion: null, trade: null });
  });

  it("still starts when one saved file is broken, and leaves that file alone", async () => {
    const made = await importSample();
    const broken = path.join(dataDir, "inspections", "broken.json");
    await writeFile(broken, "{ half a fi");
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    await start();
    expect(quiet).toHaveBeenCalledWith(expect.stringContaining("broken.json"));
    quiet.mockRestore();
    expect(store.list().map((i) => i.id)).toEqual([made.id]);
    expect(await readFile(broken, "utf8")).toBe("{ half a fi");
  });

  it("opens an inspection saved before the note about the move-out sheet was split in two", async () => {
    const made = await importSample();
    const file = path.join(dataDir, "inspections", `${made.id}.json`);
    const kept = JSON.parse(await readFile(file, "utf8"));
    const fuller = kept.inspection.recordOnlyNotes[0];
    kept.inspection.importNotes = ["The file has no item numbers.", fuller];
    delete kept.inspection.recordOnlyNotes;
    await writeFile(file, JSON.stringify(kept));
    await start();
    expect(await current(made)).toEqual({ ...made, importNotes: ["The file has no item numbers.", ...made.importNotes], recordOnlyNotes: [fuller] });
  });

  it("answers with a plain sentence when something is wrong", async () => {
    const form = new FormData();
    form.append("file", new File(["hello"], "notes.txt"));
    await refused(400, "isn’t an Excel file", "POST", "/api/inspections/import", form);
    await refused(400, "No file arrived", "POST", "/api/inspections/import", new FormData());
    await refused(404, "isn’t here any more", "GET", "/api/inspections/nope");
    await refused(404, "isn’t here any more", "GET", "/api/inspections/..%2F..%2Fpackage");
    await refused(404, "nothing at this address", "GET", "/api/nope");
  });

  it("deletes an inspection with its photos", async () => {
    const made = await importSample();
    await ok("POST", at(made, 1, "photos/moveIn"), photoForm());
    await ok("DELETE", `/api/inspections/${made.id}`);
    await refused(404, "isn’t here any more", "GET", `/api/inspections/${made.id}`);
    expect(await readdir(path.join(dataDir, "photos"))).toEqual([]);
    expect(await readdir(path.join(dataDir, "inspections"))).toEqual([]);
  });

  it("refuses changes from other websites", async () => {
    const made = await importSample();
    const edit = { rating: 3 };
    const host = { host: "localhost:4310" };
    await refused(403, "own pages", "PATCH", at(made, 1, "move-out"), edit, { ...host, origin: "https://example.com" });
    await refused(403, "own pages", "PATCH", at(made, 1, "move-out"), edit, { ...host, origin: "null" });
    await refused(403, "own pages", "DELETE", `/api/inspections/${made.id}`, undefined, { ...host, origin: "http://localhost:9999" });
    await refused(403, "own pages", "PATCH", at(made, 1, "move-out"), edit, { "sec-fetch-site": "cross-site" });
    await ok("PATCH", at(made, 1, "move-out"), edit, { ...host, origin: "http://localhost:4310" });
    await ok("PATCH", at(made, 1, "move-out"), edit, { ...host, origin: "http://localhost:4311" });
  });
});

describe("entering the move-out", () => {
  it("rates, undoes, and marks as not checked", async () => {
    const made = await importSample();
    let i = await ok("PATCH", at(made, 1, "move-out"), { rating: 3, note: "Scuffed", via: "tap" });
    expect(numbered(i, 1).moveOut).toMatchObject({ rating: 3, status: "rated", note: "Scuffed", via: "tap", enteredAt: i.updatedAt });
    i = await ok("PATCH", at(made, 1, "move-out"), { status: "not_checked", notCheckedReason: "Locked" });
    expect(numbered(i, 1).moveOut).toMatchObject({ rating: null, status: "not_checked", notCheckedReason: "Locked", note: "Scuffed" });
    i = await ok("PATCH", at(made, 1, "move-out"), { rating: 4 });
    expect(numbered(i, 1).moveOut).toMatchObject({ rating: 4, status: "rated", notCheckedReason: "" });
    i = await ok("PATCH", at(made, 1, "move-out"), { rating: null });
    expect(numbered(i, 1).moveOut).toMatchObject({ rating: null, status: "todo", enteredAt: null });
  });

  it.each([
    [{ rating: 0 }, "whole number from 1 to 5"],
    [{ rating: 3.5 }, "whole number from 1 to 5"],
    [{ rating: "3" }, "whole number from 1 to 5"],
    [{ status: "rated" }, "Pick a rating"],
    [{ status: "not_checked" }, "Say why"],
    [{ status: "not_checked", notCheckedReason: "  " }, "Say why"],
    [{ status: "not_checked", rating: 2, notCheckedReason: "x" }, "Choose one"],
    [{ note: "x".repeat(2001) }, "too long"],
    [{ note: 5 }, "has to be text"],
    [{}, "nothing to save"],
    [[], "couldn’t be read"],
  ])("refuses %j", async (edit, message) => {
    const made = await importSample();
    await refused(400, message, "PATCH", at(made, 1, "move-out"), edit);
    expect(await current(made)).toEqual(made);
  });

  it("never loses one of many saves at the same moment, and every version is later than the last", async () => {
    const made = await importSample();
    const saves = await Promise.all(made.items.map((item) => ok("PATCH", `/api/inspections/${made.id}/items/${item.id}/move-out`, { rating: 5, note: item.id })));
    const after = await current(made);
    expect(after.items.every((i) => i.moveOut.note === i.id && i.moveOut.rating === 5)).toBe(true);
    const versions = [made, ...saves].map((s) => s.updatedAt);
    expect(new Set(versions).size).toBe(27);
    expect([...versions].sort()).toEqual(versions);
    await settled(made);
    const onDisk = JSON.parse(await readFile(path.join(dataDir, "inspections", `${made.id}.json`), "utf8"));
    expect(onDisk.inspection.items.every((i: Item) => i.moveOut.rating === 5)).toBe(true);
    expect((await readdir(path.join(dataDir, "inspections"))).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("adds an item to a room, or to a new one", async () => {
    const made = await importSample();
    let i = await ok("POST", `/api/inspections/${made.id}/items`, { room: "kitchen", name: "Range hood", ageAtMoveIn: "3 years", rating: 4, note: "" });
    expect(i.items.at(-1)).toMatchObject({ number: 27, room: "Kitchen", name: "Range hood", addedLater: true, moveIn: { rating: 4 }, updatedAt: i.updatedAt });
    expect(i.rooms).toEqual(made.rooms);
    i = await ok("POST", `/api/inspections/${made.id}/items`, { room: "Den", name: "Shelf" });
    expect(i.rooms.at(-1)).toBe("Den");
    expect(i.items.at(-1)!.moveIn).toEqual({ rating: null, note: "", photos: [] });
    await refused(400, "What to check is missing", "POST", `/api/inspections/${made.id}/items`, { room: "Den", name: " " });
  });
});

describe("a phone that sends the same change twice", () => {
  const again = { "x-change-id": "phone-1" };

  it("adds an item, a photo or an inspection once", async () => {
    const made = await importSample({ "x-change-id": "import-1" });
    expect((await importSample({ "x-change-id": "import-1" })).id).toBe(made.id);

    const entry = { room: "Den", name: "Shelf" };
    const [first, second] = await Promise.all([1, 2].map(() => ok("POST", `/api/inspections/${made.id}/items`, entry, again)));
    expect(first!.items).toHaveLength(27);
    expect(second).toEqual(first);

    const photo = { "x-change-id": "phone-2" };
    await Promise.all([1, 2].map(() => ok("POST", at(made, 1, "photos/moveIn"), photoForm(), photo)));
    await start(); // remembered after a restart too
    const i = await ok("POST", at(made, 1, "photos/moveIn"), photoForm(), photo);
    expect(numbered(i, 1).moveIn.photos).toHaveLength(1);
    expect(await readdir(path.join(dataDir, "photos"))).toHaveLength(1);
  });

  it("doesn't let a late repeat undo a newer change", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 1, "move-out"), { rating: 3 }, again);
    const newer = await ok("PATCH", at(made, 1, "move-out"), { rating: 4 }, { "x-change-id": "phone-2" });
    expect(await ok("PATCH", at(made, 1, "move-out"), { rating: 3 }, again)).toEqual(newer);
  });
});

describe("two devices on one item", () => {
  const same = (i: Inspection, seen: string | null) => ({ rating: numbered(i, 1).moveIn.rating, status: "rated", notCheckedReason: "", via: "tap", ifEnteredAt: seen });

  it("never lets a late “same as move-in” replace a rating that phone hadn't seen", async () => {
    const made = await importSample();
    const unsafe = await ok("PATCH", at(made, 1, "move-out"), { rating: 1, note: "Bare wires" });
    await refused(409, "This item was rated 1 Unsafe in the meantime. That rating was kept.", "PATCH", at(made, 1, "move-out"), same(made, null), { "x-change-id": "late" });
    expect(await current(made)).toEqual(unsafe);

    await ok("PATCH", at(made, 1, "move-out"), { status: "not_checked", notCheckedReason: "Locked" });
    await refused(409, "This item was marked as not checked in the meantime (“Locked”). That was kept.", "PATCH", at(made, 1, "move-out"), same(made, null));
    await refused(409, "rated 5 Excellent in the meantime", "PATCH", at(await ok("PATCH", at(made, 1, "move-out"), { rating: 5 }), 1, "move-out"), { status: "todo", ifEnteredAt: numbered(unsafe, 1).moveOut.enteredAt }); // a late undo
    await ok("PATCH", at(made, 1, "move-out"), { status: "todo" });
    await refused(409, "This item’s answer was cleared in the meantime. Look at it again.", "PATCH", at(made, 1, "move-out"), same(made, numbered(unsafe, 1).moveOut.enteredAt));
  });

  it("takes it when nothing was entered since, whatever else changed on the item", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 1, "move-out"), { note: "Hinge squeaks" });
    await ok("POST", at(made, 1, "photos/moveIn"), photoForm());
    let i = await ok("PATCH", at(made, 1, "move-out"), same(made, null));
    expect(numbered(i, 1).moveOut).toMatchObject({ rating: numbered(made, 1).moveIn.rating, status: "rated", note: "Hinge squeaks" });
    expect(JSON.stringify(i)).not.toContain("ifEnteredAt");

    i = await ok("PATCH", at(made, 1, "move-out"), { rating: 2 });
    i = await ok("PATCH", at(made, 1, "move-out"), same(made, numbered(i, 1).moveOut.enteredAt)); // this person saw the 2
    expect(numbered(i, 1).moveOut.rating).toBe(numbered(made, 1).moveIn.rating);
  });

  it("doesn't refuse a phone its own answer when the reply was lost and a note was added", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 1, "move-out"), same(made, null), { "x-change-id": "first" });
    const i = await ok("PATCH", at(made, 1, "move-out"), { ...same(made, null), note: "Squeaks" }, { "x-change-id": "second" });
    expect(numbered(i, 1).moveOut).toMatchObject({ rating: numbered(made, 1).moveIn.rating, note: "Squeaks" });
    await refused(400, "nothing to save", "PATCH", at(made, 1, "move-out"), { ifEnteredAt: null });
  });

  it("leaves a phone that doesn't send it working as before", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 1, "move-out"), { rating: 1 });
    expect(numbered(await ok("PATCH", at(made, 1, "move-out"), { rating: 4 }), 1).moveOut.rating).toBe(4);
  });
});

describe("suggestions", () => {
  it("asks once after quick edits, saves the answer and tells the screens", async () => {
    await start({}, 40);
    const made = await importSample();
    const events = await running.app.request(`/api/inspections/${made.id}/events`);
    const heard = listen(events);
    for (const note of ["S", "Sc", "Scuffed"]) await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note });
    const i = await settled(made);
    expect(ai.suggest).toHaveBeenCalledTimes(1);
    expect(numbered(i, 2).suggestion).toMatchObject({ label: "wear", reason: "About: Scuffed", basedOn: fingerprint(numbered(i, 2)) });
    await vi.waitFor(() => expect(heard.versions.at(-1)).toBe(i.updatedAt));
    expect(heard.versions).toHaveLength(5); // hello, three edits, one answer
    await heard.stop();
  });

  it("never asks about items that can't be compared or have nothing to read", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 22, "move-out"), { rating: 1, note: "Dents" }); // no move-in rating
    await ok("PATCH", at(made, 26, "move-out"), { status: "not_checked", notCheckedReason: "Snow", note: "Snow" });
    await ok("PATCH", at(made, 12, "move-out"), { rating: 5 }); // better, no note
    await settled(made);
    expect(ai.suggest).not.toHaveBeenCalled();
  });

  it("drops an answer about words that have changed since", async () => {
    const answers: (() => void)[] = [];
    await start({ suggest: async (item) => (await new Promise<void>((go) => answers.push(go)), suggestion(item)) });
    const made = await importSample();
    await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note: "Old words" });
    await vi.waitFor(() => expect(answers).toHaveLength(1));
    await ok("PATCH", at(made, 2, "move-out"), { note: "New words" });
    await vi.waitFor(() => expect(answers).toHaveLength(2));
    answers[1]!();
    await vi.waitFor(async () => expect(numbered(await current(made), 2).suggestion?.reason).toBe("About: New words"));
    answers[0]!();
    expect(numbered(await settled(made), 2).suggestion?.reason).toBe("About: New words");
  });

  it("asks about at most four at once", async () => {
    let now = 0;
    let most = 0;
    await start({
      suggest: async (item) => {
        most = Math.max(most, ++now);
        await new Promise((r) => setTimeout(r, 60));
        now--;
        return suggestion(item);
      },
      suggestTrades: async () => ({}),
    });
    const made = await importSample();
    await Promise.all([2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ok("PATCH", at(made, n, "move-out"), { rating: 1 })));
    const i = await settled(made);
    expect(i.items.filter((x) => x.suggestion)).toHaveLength(9);
    expect(most).toBeLessThanOrEqual(4);
  });

  it("asks again after a restart for anything the last run didn't finish", async () => {
    await start({ suggest: () => new Promise(() => {}), checkPhotos: () => new Promise(() => {}) });
    const made = await importSample();
    await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note: "Scuffed" });
    for (const when of ["moveIn", "moveOut"]) await ok("POST", at(made, 2, `photos/${when}`), photoForm());
    await vi.waitFor(() => expect(ai.suggest).toHaveBeenCalled());
    running.assistant.stop();

    await start();
    await current(made);
    expect(numbered(await settled(made), 2)).toMatchObject({ suggestion: { status: "ok" }, photoCheck: { status: "ok" } });
    await settled(made);
    expect(ai.suggest).toHaveBeenCalledTimes(1);
  });

  it("works with AI off, and tries again once it is on", async () => {
    await start({
      health: () => ({ ready: false, provider: "none", model: "", why: "AI is off." }),
      suggest: async (item) => suggestion(item, { status: "failed", label: null, reason: "AI is off." }),
    });
    const made = await importSample();
    await ok("PATCH", at(made, 2, "move-out"), { rating: 2, note: "Hole" });
    await ok("PATCH", at(made, 5, "move-out"), { rating: 4, note: "Nail holes" });
    let i = await settled(made);
    expect(numbered(i, 2).suggestion).toMatchObject({ status: "failed", reason: "AI is off." });
    i = await ok("PUT", at(made, 5, "decision"), { label: "wear" });
    expect(numbered(i, 5).decision).toMatchObject({ label: "wear", suggested: null });
    expect(ai.suggestTrades).not.toHaveBeenCalled();

    await start();
    await current(made);
    i = await settled(made);
    expect(numbered(i, 2).suggestion!.status).toBe("ok");
    expect(numbered(i, 5)).toMatchObject({ suggestion: { status: "failed" }, decision: { label: "wear" } }); // already settled by a person
  });

  it("says so when the AI breaks, and keeps a good answer if a second try fails", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    await start({ suggest: async () => { throw new Error("secret detail"); } });
    const made = await importSample();
    let i = await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note: "Scuffed" });
    i = await settled(made);
    expect(numbered(i, 2).suggestion).toMatchObject({ status: "failed", label: null, reason: expect.stringContaining("couldn’t be made") });
    ai.suggest.mockImplementation(async (item) => suggestion(item));
    i = await ok("POST", at(made, 2, "suggest"));
    expect(numbered(i, 2).suggestion!.status).toBe("ok");
    ai.suggest.mockImplementation(async (item) => suggestion(item, { status: "failed", reason: "Claude is busy." }));
    await refused(503, "Claude is busy. The earlier suggestion is still here.", "POST", at(made, 2, "suggest"));
    expect(numbered(await current(made), 2).suggestion!.status).toBe("ok");
    await refused(409, "nothing to suggest", "POST", at(made, 1, "suggest"));
    quiet.mockRestore();
  });
});

describe("decisions", () => {
  it("keeps what the tool had suggested next to what the person chose", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note: "Scuffed" });
    await settled(made);
    const i = await ok("PUT", at(made, 2, "decision"), { label: "damage", note: "Crayon" });
    expect(numbered(i, 2).decision).toEqual({ label: "damage", suggested: "wear", note: "Crayon", at: i.updatedAt });
    expect(numbered(await ok("DELETE", at(made, 2, "decision")), 2).decision).toBeNull();
  });

  it("keeps a decision made before the AI answered, and drops the late answer", async () => {
    let answer = () => {};
    const slowly = new Promise<void>((go) => (answer = go));
    await start({ suggest: async (item) => (await slowly, suggestion(item, { label: null, mark: "already_there" })) });
    const made = await importSample();
    await ok("PATCH", at(made, 8, "move-out"), { rating: 3, note: "Deep cut" });
    await vi.waitFor(() => expect(ai.suggest).toHaveBeenCalled());
    await ok("PUT", at(made, 8, "decision"), { label: "damage" });
    answer();
    const i = await settled(made);
    expect(numbered(i, 8)).toMatchObject({ decision: { label: "damage", suggested: null }, suggestion: null });
    expect(summarize(i.items).byLabel.damage).toBe(1);
  });

  it("keeps a decision when a move-in photo turns up later", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note: "Scuffs" });
    await ok("PUT", at(made, 2, "decision"), { label: "damage" });
    const i = await ok("POST", at(made, 2, "photos/moveIn"), photoForm());
    expect(numbered(i, 2).decision).toMatchObject({ label: "damage" });
  });

  it("clears a decision when the facts under it change, and only then", async () => {
    const made = await importSample();
    const decided = async () => {
      await ok("PATCH", at(made, 2, "move-out"), { rating: 4, note: "Scuffed" });
      await settled(made);
      return ok("PUT", at(made, 2, "decision"), { label: "wear" });
    };
    await decided();
    let i = await ok("PATCH", at(made, 2, "move-out"), { note: "Scuffed ", via: "voice" }); // same words
    expect(numbered(i, 2)).toMatchObject({ decision: { label: "wear" }, suggestion: { label: "wear" } });
    i = await ok("POST", at(made, 2, "photos/moveOut"), photoForm());
    expect(numbered(i, 2).decision).not.toBeNull();
    for (const edit of [{ note: "Torn" }, { rating: 3 }, { status: "not_checked", notCheckedReason: "Locked" }]) {
      await decided();
      i = await ok("PATCH", at(made, 2, "move-out"), edit);
      expect(numbered(i, 2)).toMatchObject({ decision: null, suggestion: null });
    }
  });

  it("gives no label to an item that can't be compared, isn't walked or didn't change", async () => {
    const made = await importSample();
    await refused(409, "hasn’t been walked", "PUT", at(made, 1, "decision"), { label: "wear" });
    await ok("PATCH", at(made, 22, "move-out"), { rating: 3, note: "Dents" });
    await refused(409, "can’t be compared", "PUT", at(made, 22, "decision"), { label: "damage" });
    await ok("PATCH", at(made, 1, "move-out"), { rating: 5 });
    await refused(409, "Nothing is noted as changed", "PUT", at(made, 1, "decision"), { label: "wear" });
    await ok("PATCH", at(made, 2, "move-out"), { rating: 3 });
    await refused(400, "needs one of the three labels", "PUT", at(made, 2, "decision"), { label: null });
    await refused(400, "Normal wear, Damage or Maintenance", "PUT", at(made, 2, "decision"), { label: "tenant" });
  });
});

describe("trades", () => {
  it("suggests one for each repair and never replaces a person's choice", async () => {
    let answer = () => {};
    const slowly = new Promise<void>((go) => (answer = go));
    await start({ suggestTrades: async (items) => (await slowly, plumberFor(items)) });
    const made = await importSample();
    await ok("PATCH", at(made, 6, "move-out"), { rating: 2 });
    await vi.waitFor(() => expect(ai.suggestTrades).toHaveBeenCalledTimes(1));
    await ok("PUT", at(made, 6, "trade"), { trade: "windows" });
    await ok("PATCH", at(made, 11, "move-out"), { rating: 2 }); // a repair added while the first answer is on its way
    answer();
    const i = await settled(made);
    expect(ai.suggestTrades.mock.calls.map(([items]) => items.map((x) => x.number))).toEqual([[6], [11]]);
    expect([numbered(i, 6).trade, numbered(i, 11).trade, numbered(i, 1).trade]).toEqual(["windows", "plumber", null]);
    await refused(400, "one of the trades", "PUT", at(made, 6, "trade"), { trade: "wizard" });
  });
});

describe("photos", () => {
  it("saves a photo under a random name without its hidden details", async () => {
    const made = await importSample();
    const i = await ok("POST", at(made, 1, "photos/moveOut"), photoForm());
    const [photo] = numbered(i, 1).moveOut.photos;
    expect(photo).toMatchObject({ width: 40, height: 30, file: expect.stringMatching(/^[a-f0-9]{32}\.jpg$/) });
    const res = await running.app.request(`/photos/${photo!.file}`);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    const saved = Buffer.from(await res.arrayBuffer());
    expect(saved.toString("latin1")).not.toContain("SECRET");
    expect(saved.equals(jpeg(false))).toBe(true); // the picture itself is byte for byte the same
  });

  it("cleans PNG and WebP too", async () => {
    const made = await importSample();
    for (const data of [png(), webp()]) {
      const i = await ok("POST", at(made, 1, "photos/moveIn"), photoForm(data));
      const saved = await readFile(path.join(dataDir, "photos", numbered(i, 1).moveIn.photos.at(-1)!.file));
      expect(saved.toString("latin1")).not.toContain("SECRET");
      expect(saved.toString("latin1")).toContain("PICTURE");
    }
  });

  it("refuses what isn't a photo, is too big or points somewhere else", async () => {
    const made = await importSample();
    const url = at(made, 1, "photos/moveOut");
    await refused(400, "isn’t a photo", "POST", url, photoForm(Buffer.from("<svg onload=alert(1)>")));
    await refused(400, "damaged", "POST", url, photoForm(jpeg().subarray(0, 30)));
    await refused(413, "bigger than 12 MB", "POST", url, photoForm(Buffer.concat([jpeg(), Buffer.alloc(12 * 1024 * 1024)])));
    await refused(400, "size of the photo", "POST", url, photoForm(jpeg(), "0"));
    await refused(400, "either from move-in", "POST", at(made, 1, "photos/later"), photoForm());
    await refused(404, "isn’t here any more", "GET", `/photos/..%2Finspections%2F${made.id}.json`);
    expect(await readdir(path.join(dataDir, "photos"))).toEqual([]);
  });

  it("compares photos once there is one from each date, and again when they change", async () => {
    const made = await importSample();
    await ok("POST", at(made, 1, "photos/moveIn"), photoForm());
    await settled(made);
    expect(ai.checkPhotos).not.toHaveBeenCalled();
    await refused(409, "photo from both dates", "POST", at(made, 1, "check-photos"));

    await ok("POST", at(made, 1, "photos/moveOut"), photoForm());
    let i = await settled(made);
    expect(ai.checkPhotos).toHaveBeenCalledTimes(1);
    expect(numbered(i, 1).photoCheck).toMatchObject({ status: "ok" });
    expect((await ai.checkPhotos.mock.calls[0]![1](numbered(i, 1).moveIn.photos[0]!)).equals(jpeg(false))).toBe(true);

    i = await ok("POST", at(made, 1, "photos/moveOut"), photoForm());
    expect(numbered(i, 1).photoCheck).toBeNull();
    i = await settled(made);
    expect(ai.checkPhotos).toHaveBeenCalledTimes(2);

    for (const photo of numbered(i, 1).moveOut.photos) i = await ok("DELETE", at(made, 1, `photos/${photo.id}`));
    expect(numbered(i, 1)).toMatchObject({ photoCheck: null, moveOut: { photos: [] } });
    expect(await readdir(path.join(dataDir, "photos"))).toHaveLength(1);
    await refused(404, "already removed", "DELETE", at(made, 1, "photos/nope"));
  });
});

describe("notes for a whole room", () => {
  it("gives the draft to approve and saves nothing", async () => {
    const made = await importSample();
    const draft = await send("POST", `/api/inspections/${made.id}/draft-room`, { room: "balcony", transcript: "Railing is loose" });
    expect(draft.body).toMatchObject({ room: "Balcony", transcript: "Railing is loose", notMentioned: [numbered(made, 25).id, numbered(made, 26).id] });
    expect(await current(made)).toEqual(made);
  });

  it("passes on the reason when AI is off", async () => {
    await start({ draftRoom: async () => { throw Object.assign(new Error("AI isn’t set up."), { name: "AiUnavailable" }); } });
    const made = await importSample();
    await refused(503, "AI isn’t set up.", "POST", `/api/inspections/${made.id}/draft-room`, { room: "Balcony", transcript: "Loose" });
    await refused(404, "no room called", "POST", `/api/inspections/${made.id}/draft-room`, { room: "Attic", transcript: "Loose" });
  });
});

describe("finishing", () => {
  it("waits for every item and decision", async () => {
    const made = await importSample();
    const finished = `/api/inspections/${made.id}/finished`;
    await refused(409, "The report isn’t ready yet: 26 items not walked yet.", "PUT", finished, { finished: true });
    await refused(409, "isn’t ready", "GET", `/api/inspections/${made.id}/report.html`);

    for (const item of made.items) await ok("PATCH", `/api/inspections/${made.id}/items/${item.id}/move-out`, { rating: item.moveIn.rating ?? 3 });
    await ok("PATCH", at(made, 2, "move-out"), { rating: 1, note: "=Hole" });
    await refused(409, "1 change without a decision.", "PUT", finished, { finished: true });
    await ok("PUT", at(made, 2, "decision"), { label: "damage" });
    let i = await ok("PUT", finished, { finished: true });
    expect(i.finishedAt).toBe(i.updatedAt);

    const report = await running.app.request(`/api/inspections/${made.id}/report.html`);
    expect(report.headers.get("content-type")).toContain("text/html");
    expect(await report.text()).toContain("Apartment 210");
    const csv = await running.app.request(`/api/inspections/${made.id}/fix-list.csv`);
    expect(csv.headers.get("content-disposition")).toContain("attachment");
    expect(await csv.text()).toContain("Hole");
  });
});

describe("a finished report", () => {
  const LOCKED = "This report is finished. Reopen it to change something.";
  const finish = (i: Inspection, finished = true) => ok("PUT", `/api/inspections/${i.id}/finished`, { finished });
  /** Walked, one repair decided with a photo from each date, and finished. */
  async function finishedSample() {
    const made = await importSample();
    for (const item of made.items) await ok("PATCH", `/api/inspections/${made.id}/items/${item.id}/move-out`, { rating: item.moveIn.rating ?? 3 });
    await ok("PATCH", at(made, 2, "move-out"), { rating: 2, note: "Hole" });
    for (const when of ["moveIn", "moveOut"]) await ok("POST", at(made, 2, `photos/${when}`), photoForm());
    await ok("PUT", at(made, 2, "decision"), { label: "damage", note: "Fresh" });
    await settled(made);
    await finish(made);
    return settled(made);
  }

  it("refuses every change with one sentence, and stays exactly as it was", async () => {
    const done = await finishedSample();
    const photo = numbered(done, 2).moveOut.photos[0]!;
    const files = await readdir(path.join(dataDir, "photos"));
    vi.clearAllMocks();
    const attempts: [string, string, unknown?][] = [
      ["PATCH", at(done, 22, "move-out"), { rating: 1 }],
      ["PATCH", at(done, 2, "move-out"), { note: "Two holes" }],
      ["PATCH", at(done, 1, "move-out"), { status: "not_checked", notCheckedReason: "Locked" }],
      ["POST", at(done, 2, "photos/moveOut"), photoForm()],
      ["POST", at(done, 2, "photos/moveIn"), photoForm()],
      ["DELETE", at(done, 2, `photos/${photo.id}`)],
      ["PUT", at(done, 2, "decision"), { label: "wear" }],
      ["DELETE", at(done, 2, "decision")],
      ["PUT", at(done, 2, "trade"), { trade: "painter" }],
      ["POST", at(done, 2, "suggest")],
      ["POST", at(done, 2, "check-photos")],
      ["POST", `/api/inspections/${done.id}/draft-room`, { room: "Balcony", transcript: "Railing is loose" }],
    ];
    for (const [method, url, body] of attempts) {
      const res = await send(method, url, body);
      expect([method, url, res.status, res.body.error]).toEqual([method, url, 409, LOCKED]);
    }
    expect(await settled(done)).toEqual(done);
    expect(await readdir(path.join(dataDir, "photos"))).toEqual(files);
    for (const ask of [ai.suggest, ai.checkPhotos, ai.draftRoom, ai.suggestTrades]) expect(ask).not.toHaveBeenCalled();
  });

  it("takes a waiting phone's change once it is reopened, and doesn't refuse one it already has", async () => {
    const done = await finishedSample();
    const late = { "x-change-id": "late-1" };
    await refused(409, LOCKED, "PATCH", at(done, 2, "move-out"), { note: "Two holes" }, late);
    expect((await finish(done, false)).finishedAt).toBeNull();
    const i = await ok("PATCH", at(done, 2, "move-out"), { note: "Two holes" }, late);
    expect(numbered(i, 2).moveOut.note).toBe("Two holes");
    await ok("PUT", at(done, 2, "decision"), { label: "damage" });
    await finish(done);
    const again = await ok("PATCH", at(done, 2, "move-out"), { note: "Two holes" }, late); // the first answer never reached the phone
    expect(again.finishedAt).not.toBeNull();
  });

  it("has nothing against a change that changes nothing", async () => {
    const done = await finishedSample();
    expect(await ok("PATCH", at(done, 2, "move-out"), { rating: 2, note: "Hole" })).toEqual(done);
    await refused(404, "already removed", "DELETE", at(done, 2, "photos/nope")); // the phone takes this as done
  });

  it("reopens when an item is added, and the new item can be filled in", async () => {
    const done = await finishedSample();
    let i = await ok("POST", `/api/inspections/${done.id}/items`, { room: "Balcony", name: "Light" });
    expect(i.items).toHaveLength(27);
    expect(i.finishedAt).toBeNull();
    i = await ok("PATCH", at(i, 27, "move-out"), { rating: 3 });
    expect((await finish(i)).finishedAt).not.toBeNull();
  });

  it("isn't changed by an AI answer that arrives late, and asks again once reopened", async () => {
    let answer = () => {};
    const slowly = new Promise<void>((go) => (answer = go));
    await start({
      suggest: async (item) => (await slowly, suggestion(item)),
      checkPhotos: async () => (await slowly, photoCheck()),
      suggestTrades: async (items) => (await slowly, plumberFor(items)),
    });
    const made = await importSample();
    for (const item of made.items) await ok("PATCH", `/api/inspections/${made.id}/items/${item.id}/move-out`, { rating: item.moveIn.rating ?? 3 });
    await ok("PATCH", at(made, 2, "move-out"), { rating: 2, note: "Hole" });
    for (const when of ["moveIn", "moveOut"]) await ok("POST", at(made, 2, `photos/${when}`), photoForm());
    await vi.waitFor(() => { for (const ask of [ai.suggest, ai.checkPhotos, ai.suggestTrades]) expect(ask).toHaveBeenCalled(); });
    await ok("PUT", at(made, 2, "decision"), { label: "damage" });
    const done = await finish(made);
    answer();
    expect(await settled(made)).toEqual(done);

    await finish(made, false);
    expect(numbered(await settled(made), 2)).toMatchObject({ trade: "plumber", photoCheck: { status: "ok" }, decision: { label: "damage" } });
  });
});

describe("over slow Wi-Fi", () => {
  const gzip = { "accept-encoding": "gzip, deflate, br" };
  const get = (url: string, headers: Record<string, string> = {}) => running.app.request(url, { headers });

  it("squeezes text, and gives the same words to a browser that can't unpack it", async () => {
    const made = await importSample();
    for (const url of [`/api/inspections/${made.id}`, `/api/inspections/${made.id}/fix-list.csv`]) {
      const plain = await get(url);
      const small = await get(url, gzip);
      expect(plain.headers.get("content-encoding")).toBeNull();
      expect(small.headers.get("content-encoding")).toBe("gzip");
      expect(small.headers.get("content-type")).toBe(plain.headers.get("content-type"));
      expect(small.headers.get("content-disposition")).toBe(plain.headers.get("content-disposition"));
      const [all, packed] = [Buffer.from(await plain.arrayBuffer()), Buffer.from(await small.arrayBuffer())];
      expect(gunzipSync(packed).equals(all)).toBe(true);
    }
  });

  it("leaves photos and the live updates alone", async () => {
    const made = await importSample();
    const i = await ok("POST", at(made, 1, "photos/moveOut"), photoForm());
    const photo = await get(`/photos/${numbered(i, 1).moveOut.photos[0]!.file}`, gzip);
    expect(photo.headers.get("content-encoding")).toBeNull();
    expect(Buffer.from(await photo.arrayBuffer()).equals(jpeg(false))).toBe(true);

    const events = await get(`/api/inspections/${made.id}/events`, gzip);
    expect(events.headers.get("content-encoding")).toBeNull();
    const heard = listen(events);
    await vi.waitFor(() => expect(heard.versions).toEqual([i.updatedAt]));
    const next = await ok("PATCH", at(made, 1, "move-out"), { rating: 3 });
    await vi.waitFor(() => expect(heard.versions).toContain(next.updatedAt));
    await heard.stop();
  });
});

// ---- Small files made by hand ----

function photoForm(data: Buffer = jpeg(), width = "40") {
  const form = new FormData();
  form.append("photo", new File([new Uint8Array(data)], "../../evil.html", { type: "text/html" }));
  form.append("width", width);
  form.append("height", "30");
  return form;
}

/** A JPEG skeleton. With `hidden`, it carries every kind of private detail a phone might add. */
function jpeg(hidden = true): Buffer {
  const part = (marker: number, body: string) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, Buffer.from(body, "latin1")]);
  };
  const secret = (marker: number, body: string) => (hidden ? [part(marker, body)] : []);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    part(0xe0, "JFIF\0\x01\x01"),
    ...secret(0xe1, "Exif\0\0 GPS SECRET"),
    ...secret(0xe1, "http://ns.adobe.com/xap/1.0/\0 SECRET"),
    ...secret(0xed, "Photoshop 3.0\0 SECRET"),
    ...secret(0xfe, "SECRET comment"),
    part(0xe2, "ICC_PROFILE\0 colours"),
    ...secret(0xe2, "MPF\0 SECRET"),
    part(0xdb, "tables"),
    part(0xc2, "frame"),
    part(0xda, "scan"),
    Buffer.from([1, 2, 0xff, 0x00, 3, 0xff, 0xd0, 4]), // picture data, with two things in it that only look like markers
    part(0xc4, "more tables"),
    part(0xda, "scan"),
    Buffer.from([5, 6, 0xff, 0xd9]),
    ...(hidden ? [Buffer.from("SECRET second picture")] : []),
  ]);
}

function png(): Buffer {
  const chunk = (type: string, body: string) => {
    const size = Buffer.alloc(4);
    size.writeUInt32BE(body.length);
    return Buffer.concat([size, Buffer.from(`${type}${body}crc!`, "latin1")]);
  };
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", "head"), chunk("eXIf", "SECRET"), chunk("tEXt", "SECRET"), chunk("IDAT", "PICTURE"), chunk("IEND", "")]);
}

function webp(): Buffer {
  const chunk = (type: string, body: string) => {
    const size = Buffer.alloc(4);
    size.writeUInt32LE(body.length);
    return Buffer.concat([Buffer.from(type), size, Buffer.from(body + (body.length % 2 ? "\0" : ""), "latin1")]);
  };
  const body = Buffer.concat([Buffer.from("WEBP"), chunk("VP8X", "\x0c000000000"), chunk("VP8 ", "PICTURE"), chunk("EXIF", "SECRET"), chunk("XMP ", "SECRET!")]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from("RIFF"), size, body]);
}

/** Collects the versions a screen would hear about. */
function listen(res: Response) {
  const versions: string[] = [];
  const reader = res.body!.getReader();
  const reading = (async () => {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      for (const [, data] of new TextDecoder().decode(value).matchAll(/^data: (.*)$/gm)) versions.push(JSON.parse(data!).updatedAt);
    }
  })();
  return { versions, stop: () => reader.cancel().then(() => reading) };
}

describe("the room map", () => {
  it("keeps where a person put a mark, and goes back when they take it away", async () => {
    const made = await importSample();
    const i = await ok("PUT", at(made, 11, "spot"), { spot: { x: 0.25, y: 0.5 } });
    expect(numbered(i, 11).spot).toEqual({ x: 0.25, y: 0.5 });
    await refused(400, "outside the plan", "PUT", at(made, 11, "spot"), { spot: { x: 1.2, y: 0 } });
    expect(numbered(await ok("PUT", at(made, 11, "spot"), { spot: null }), 11).spot).toBeNull();
  });

  it("moving a mark never clears a decision", async () => {
    const made = await importSample();
    await ok("PATCH", at(made, 11, "move-out"), { rating: 2, note: "Slow drip" });
    await ok("PUT", at(made, 11, "decision"), { label: "maintenance" });
    expect(numbered(await ok("PUT", at(made, 11, "spot"), { spot: { x: 0, y: 0 } }), 11).decision!.label).toBe("maintenance");
  });

  it("saves a floor from ready-made rooms, and refuses a room it doesn't know or one that is there twice", async () => {
    const made = await importSample();
    const url = `/api/inspections/${made.id}/layout`, name = made.items[0]!.room;
    const layout = [[{ name, kind: "bedroom", size: "l" }]];
    expect((await ok("PUT", url, { layout })).layout).toEqual(layout);
    expect((await send("PUT", url, { layout: [[{ name: "Cellar", kind: "room", size: "m" }]] })).status).toBe(404);
    expect((await send("PUT", url, { layout: [layout[0], layout[0]] })).status).toBe(400);
    expect((await send("PUT", url, { layout: [[{ name, kind: "castle", size: "m" }]] })).status).toBe(400);
    expect((await ok("PUT", url, { layout: null })).layout).toBeNull();
  });
  it("keeps one floor plan, with rooms a person placed, and deletes the old picture", async () => {
    const made = await importSample();
    const url = `/api/inspections/${made.id}/floor-plan`;
    await refused(409, "Add a floor plan first", "PUT", `${url}/rooms`, { rooms: {} });
    await ok("POST", url, photoForm());
    await ok("PUT", `${url}/rooms`, { rooms: { Kitchen: { x: 0, y: 0, w: 0.4, h: 0.4 } } });
    expect((await current(made)).floorPlan!.rooms).toEqual({ Kitchen: { x: 0, y: 0, w: 0.4, h: 0.4 } });
    await refused(404, "no room called “Cellar”", "PUT", `${url}/rooms`, { rooms: { Cellar: { x: 0, y: 0, w: 0.4, h: 0.4 } } });
    await refused(400, "doesn’t fit", "PUT", `${url}/rooms`, { rooms: { Kitchen: { x: 0.8, y: 0, w: 0.4, h: 0.4 } } });
    expect((await ok("POST", url, photoForm())).floorPlan!.rooms).toEqual({}); // a new picture starts again
    expect(await readdir(path.join(dataDir, "photos"))).toHaveLength(1);
    expect((await ok("DELETE", url)).floorPlan).toBeNull();
    expect(await readdir(path.join(dataDir, "photos"))).toEqual([]);
  });

  it("shows what AI found on a plan and saves none of it", async () => {
    const made = await importSample();
    await ok("POST", `/api/inspections/${made.id}/floor-plan`, photoForm());
    const read = await send("POST", `/api/inspections/${made.id}/floor-plan/read`);
    expect(read.body.rooms).toEqual({ Entrance: { x: 0, y: 0, w: 0.5, h: 0.5 } });
    expect((await current(made)).floorPlan!.rooms).toEqual({});
  });
});

describe("what a photo's file said about itself", () => {
  const sendPhoto = async (origin: string) => {
    const made = await importSample();
    const form = photoForm();
    form.append("origin", origin);
    return numbered(await ok("POST", at(made, 2, "photos/moveOut"), form), 2).moveOut.photos[0]!;
  };
  it("is kept with the photo", async () => {
    expect((await sendPhoto('{"found":"ai","by":"ChatGPT"}')).origin).toEqual({ found: "ai", by: "ChatGPT" });
  });
  it("is left out when it makes no sense, and the photo is still saved", async () => {
    expect((await sendPhoto('{"found":"real"}')).origin).toBeUndefined();
    expect((await sendPhoto("half a")).origin).toBeUndefined();
  });
});

it("exports every item for a spreadsheet", async () => {
  const made = await importSample();
  await ok("PATCH", at(made, 11, "move-out"), { rating: 2, note: "=SUM(1)" });
  await ok("PUT", at(made, 11, "decision"), { label: "maintenance" });
  const res = await running.app.request(`/api/inspections/${made.id}/items.csv`);
  expect(res.headers.get("content-disposition")).toContain("all items");
  const rows = (await res.text()).trim().split("\r\n");
  expect(rows).toHaveLength(27);
  expect(rows[11]).toContain('"\'=SUM(1)"'); // never a formula
  expect(rows[11]).toContain('"Worse","Maintenance"');
  expect(rows[1]).toContain('"Not walked yet"');
});
