import { mkdtemp, readdir, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import ExcelJS from "exceljs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { blankFile } from "../server/blank.ts";
import { readInspectionFile } from "../server/import.ts";
import { PhotoFiles } from "../server/photos.ts";
import { renderReport } from "../server/report.ts";
import { createApp, type Ai } from "../server/routes.ts";
import { Store } from "../server/store.ts";
import { BY_HAND, canEditMoveIn, COMMON_ROOMS, commonItems, roomNames } from "../shared/byhand.ts";
import type { Inspection } from "../shared/types.ts";
import { nextUnrated } from "../web/src/pages/MoveIn.tsx";
import { nextStep, stepsOf } from "../web/src/steps.tsx";
import { append, emptyQueue, overlay, type Change } from "../web/src/walk/outbox.ts";

const sample = readFileSync(new URL("../sample/maple-court-210.xlsx", import.meta.url));
const jpeg = readFileSync(new URL("../sample/photos/item-02-move-in.jpg", import.meta.url));
const off = { health: () => ({ ready: false, provider: "none", model: "", why: "Off" }) } as unknown as Ai;

let dataDir: string, store: Store, running: ReturnType<typeof createApp>;
beforeEach(async () => {
  dataDir = await mkdtemp(path.join(tmpdir(), "handover-byhand-"));
  store = await Store.open(dataDir);
  running = createApp({ store, photos: await PhotoFiles.open(dataDir), ai: off, waitMs: 5, sampleFile: path.join(import.meta.dirname, "../sample/maple-court-210.xlsx") });
});
afterEach(async () => {
  running.assistant.stop();
  await store.idle();
  await rm(dataDir, { recursive: true, force: true });
});

async function send(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const form = body instanceof FormData;
  const res = await running.app.request(`/api/inspections${url}`, { method, headers: body && !form ? { "content-type": "application/json", ...headers } : headers, body: form ? body : body === undefined ? undefined : JSON.stringify(body) });
  return { status: res.status, body: (await res.json()) as any };
}
async function ok(...request: Parameters<typeof send>): Promise<Inspection> {
  const res = await send(...request);
  expect(res.body.error).toBeUndefined();
  return res.body;
}
async function refused(status: number, words: RegExp, ...request: Parameters<typeof send>) {
  const res = await send(...request);
  expect(res.body.error).toMatch(words);
  expect(res.status).toBe(status);
}
const details = { unit: "Apartment 4B", building: "Oak House", moveInDate: "2026-01-05", moveOutDate: "" };
const rooms = [{ name: "Entrance", items: ["Door", "Walls"] }, { name: "Bedroom 1", items: ["Window"] }, { name: "Bedroom 2", items: ["Window"] }];
const make = (more = {}, headers = {}) => ok("POST", "", { ...details, rooms, ...more }, headers);
const moveIn = (i: Inspection, n = 0) => `/${i.id}/items/${i.items[n]!.id}/move-in`;
const moveOut = (i: Inspection, n = 0) => `/${i.id}/items/${i.items[n]!.id}/move-out`;
const addPhoto = (i: Inspection) => {
  const form = new FormData();
  form.append("photo", new File([jpeg], "a.jpg", { type: "image/jpeg" }));
  form.append("width", "4");
  form.append("height", "3");
  return ok("POST", `/${i.id}/items/${i.items[0]!.id}/photos/moveIn`, form);
};

describe("creating an apartment by hand", () => {
  it("has every room and item in order, with nothing rated", async () => {
    const i = await make();
    expect(i).toMatchObject({ ...details, byHand: true, sourceFile: "", finishedAt: null, rooms: ["Entrance", "Bedroom 1", "Bedroom 2"] });
    expect(i.items.map((x) => [x.number, x.room, x.name])).toEqual([[1, "Entrance", "Door"], [2, "Entrance", "Walls"], [3, "Bedroom 1", "Window"], [4, "Bedroom 2", "Window"]]);
    expect(i.items.every((x) => x.moveIn.rating === null && x.moveOut.status === "todo" && !x.addedLater && !x.decision)).toBe(true);
    expect(canEditMoveIn(i)).toBe(true);
  });
  it("makes one apartment when the same request is sent twice", async () => {
    const headers = { "x-change-id": "once" };
    expect((await make({}, headers)).id).toBe((await make({}, headers)).id);
    expect(store.list()).toHaveLength(1);
  });
  it("says what is missing or wrong, and saves nothing", async () => {
    for (const [part, words] of [
      [{ unit: " " }, /apartment is missing/i], [{ building: "" }, /building is missing/i], [{ moveInDate: "" }, /move-in date is missing/i], [{ moveInDate: "2026-02-30" }, /real date/],
      [{ moveOutDate: "2025-01-01" }, /before the move-in date/], [{ rooms: [] }, /at least one room/], [{ rooms: [{ name: "Den", items: [] }] }, /at least one thing/],
      [{ rooms: [rooms[0], { ...rooms[1], name: "entrance" }] }, /same name/],
    ] as [object, RegExp][]) await refused(400, words, "POST", "", { ...details, rooms, ...part });
    expect(store.list()).toHaveLength(0);
  });
  it("starts each room with common items, and numbers rooms only when there is more than one", () => {
    expect(COMMON_ROOMS.map((r) => r.name)).toEqual(["Entrance", "Living room", "Kitchen", "Bathroom", "Bedroom", "Laundry", "Balcony"]);
    expect(commonItems("Bedroom 2")).toEqual(commonItems("Bedroom"));
    expect(commonItems("Den").length).toBeGreaterThan(0);
    expect(roomNames("Bedroom", 1)).toEqual(["Bedroom"]);
    expect(roomNames("Bedroom", 2)).toEqual(["Bedroom 1", "Bedroom 2"]);
  });
});

describe("filling in the move-in record", () => {
  it("rates, notes, renames and clears an item, one thing at a time", async () => {
    let i = await make();
    await ok("PATCH", moveIn(i), { rating: 4 });
    await ok("PATCH", moveIn(i), { note: "Small dent" });
    i = await ok("PATCH", moveIn(i), { name: "Front door", ageAtMoveIn: "3 years" });
    expect(i.items[0]).toMatchObject({ name: "Front door", ageAtMoveIn: "3 years", moveIn: { rating: 4, note: "Small dent" }, moveOut: { status: "todo" } });
    expect((await ok("PATCH", moveIn(i), { rating: null })).items[0]!.moveIn).toMatchObject({ rating: null, note: "Small dent" });
    await refused(400, /1 to 5/, "PATCH", moveIn(i), { rating: 6 });
    await refused(400, /missing/, "PATCH", moveIn(i), { name: " " });
  });
  it("adds an item as part of the record, and removes one with its photos and its empty room", async () => {
    let i = await make();
    i = await ok("POST", `/${i.id}/items`, { room: "Den", name: "Walls", rating: 5 });
    expect(i.items.at(-1)).toMatchObject({ room: "Den", addedLater: false, moveIn: { rating: 5 } });
    i = await ok("DELETE", `/${i.id}/items/${i.items.at(-1)!.id}`);
    expect(i.rooms).toEqual(["Entrance", "Bedroom 1", "Bedroom 2"]);
    i = await addPhoto(i);
    const files = async () => (await readdir(dataDir, { recursive: true })).filter((f) => /\.jpe?g$/.test(f)).length;
    expect(await files()).toBe(1);
    await ok("DELETE", `/${i.id}/items/${i.items[0]!.id}`);
    expect(await files()).toBe(0);
  });
  it("keeps the last item", async () => {
    const i = await make({ rooms: [{ name: "Den", items: ["Walls"] }] });
    await refused(409, /only item/, "DELETE", `/${i.id}/items/${i.items[0]!.id}`);
  });
  it("is the step to do until every item is rated, and never again once the walk has begun", async () => {
    let i = await make();
    expect(nextStep(i).key).toBe("record");
    await ok("PATCH", moveIn(i, 0), { rating: 5 });
    i = await ok("PATCH", moveIn(i, 2), { rating: 5 });
    expect(stepsOf(i)[0]).toMatchObject({ how: "2 of 4 rated", done: false });
    expect(nextUnrated(i)!.id).toBe(i.items[1]!.id);
    expect(nextUnrated(i, i.items[1])!.id).toBe(i.items[3]!.id);
    expect(nextUnrated(i, i.items[3])).toBeUndefined();
    expect(nextStep(await ok("PATCH", moveOut(i), { rating: 5 })).key).toBe("walk");
  });
});

describe("locking the move-in record", () => {
  it("locks at the first move-out rating, and stays locked when that is taken back", async () => {
    let i = await make();
    await ok("PATCH", moveIn(i), { rating: 4 });
    i = await ok("PATCH", moveOut(i), { rating: 3 });
    expect(i.moveInLockedAt).toBeTruthy();
    i = await ok("PATCH", moveOut(i), { status: "todo" });
    expect(canEditMoveIn(i)).toBe(false);
    await refused(409, /move-out has started/, "PATCH", moveIn(i), { rating: 5 });
    await refused(409, /move-out has started/, "PATCH", moveIn(i), { name: "Other" });
    await refused(409, /move-out has started/, "DELETE", `/${i.id}/items/${i.items[0]!.id}`);
    expect(store.get(i.id).items[0]!.moveIn.rating).toBe(4);
    expect((await ok("POST", `/${i.id}/items`, { room: "Entrance", name: "Shelf" })).items.at(-1)!.addedLater).toBe(true);
  });
  it("isn’t locked by a move-out note or something that couldn’t be checked", async () => {
    const i = await make();
    await ok("PATCH", moveOut(i), { note: "Look later" });
    await ok("PATCH", moveOut(i, 1), { status: "not_checked", notCheckedReason: "Locked" });
    expect((await ok("PATCH", moveIn(i), { rating: 5 })).items[0]!.moveIn.rating).toBe(5);
  });
  it("never changes a record that came from an Excel file", async () => {
    const i = await ok("POST", "/sample");
    await refused(409, /Excel file/, "PATCH", moveIn(i), { rating: 1 });
    await refused(409, /Excel file/, "DELETE", `/${i.id}/items/${i.items[0]!.id}`);
    expect(store.get(i.id).items).toEqual(i.items);
  });
});

describe("Edit details", () => {
  it("changes the apartment, the building and the dates, however it was added", async () => {
    for (const i of [await make(), await ok("POST", "/sample")]) {
      const saved = await ok("PUT", `/${i.id}/details`, { unit: " Apartment 9 ", building: "Elm Court", moveInDate: "2025-02-01", moveOutDate: "2026-02-01" });
      expect(saved).toMatchObject({ unit: "Apartment 9", building: "Elm Court", moveInDate: "2025-02-01", moveOutDate: "2026-02-01" });
      expect(saved.items).toEqual(i.items);
    }
  });
  it("refuses dates the wrong way round, no apartment, and a finished report", async () => {
    const i = await make({ rooms: [{ name: "Den", items: ["Walls"] }] });
    await refused(400, /before the move-in date/, "PUT", `/${i.id}/details`, { ...details, moveOutDate: "2020-01-01" });
    await refused(400, /missing/, "PUT", `/${i.id}/details`, { ...details, unit: "" });
    await ok("PATCH", moveIn(i), { rating: 4 });
    await ok("PATCH", moveOut(i), { rating: 4 });
    await ok("PUT", `/${i.id}/finished`, { finished: true });
    await refused(409, /finished/, "PUT", `/${i.id}/details`, details);
  });
});

describe("the report", () => {
  it("says so when the move-in record was entered by hand, and only then", async () => {
    const none = async () => Buffer.from("");
    expect(await renderReport(await make(), none)).toContain(BY_HAND);
    expect(await renderReport(await ok("POST", "/sample"), none)).not.toContain(BY_HAND);
  });
});

describe("the blank Excel file", () => {
  it("downloads, and loads back in as it is, with every common item and no rating", async () => {
    const res = await running.app.request("/api/blank.xlsx");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const i = await readInspectionFile(Buffer.from(await res.arrayBuffer()), "Move-in record.xlsx");
    expect(i.items.map((x) => [x.room, x.name])).toEqual(COMMON_ROOMS.flatMap((r) => r.items.map((name) => [r.name, name])));
    expect(i.items.every((x) => x.moveIn.rating === null)).toBe(true);
    expect(i).toMatchObject({ unit: "", building: "", moveInDate: "", moveOutDate: "" });
  });
  it.each([["Apartment 210", "Apartment 210"], ["210", "Apartment 210"], ["Unit 4B", "Unit 4B"]])("loads what was typed into it: %s", async (typed, unit) => {
    const book = new ExcelJS.Workbook();
    await book.xlsx.load((await blankFile()) as unknown as ArrayBuffer);
    const sheet = book.worksheets[0]!;
    [typed, "Oak House", new Date("2025-03-04T00:00:00Z"), new Date("2026-04-03T00:00:00Z")].forEach((v, n) => (sheet.getCell(n + 2, 2).value = v));
    const first = sheet.getColumn(3).values.indexOf("What to check") + 1;
    sheet.getCell(first, 5).value = 4;
    sheet.getCell(first, 6).value = "Small dent";
    const i = await readInspectionFile(Buffer.from(await book.xlsx.writeBuffer()), "filled.xlsx");
    expect(i).toMatchObject({ unit, building: "Oak House", moveInDate: "2025-03-04", moveOutDate: "2026-04-03", importNotes: [] });
    expect(i.items[0]).toMatchObject({ name: "Door and lock", moveIn: { rating: 4, note: "Small dent" } });
  });
});

describe("on the phone, before the server has it", () => {
  it("shows a move-in rating at once, and joins what is typed after it", async () => {
    const i = await make();
    const base = { inspectionId: i.id, itemId: i.items[0]!.id, at: "", attempted: false, tries: 0, problem: "", kind: "moveIn" as const };
    let q = append(emptyQueue, { ...base, key: "a", edit: { rating: 2 } } as Change);
    q = append(q, { ...base, key: "b", edit: { note: "Worn" } } as Change);
    expect(q.changes).toHaveLength(1);
    expect(overlay(i, q.changes).items[0]!.moveIn).toMatchObject({ rating: 2, note: "Worn" });
    expect(overlay(i, q.changes).items[0]!.moveOut).toEqual(i.items[0]!.moveOut);
  });
});
