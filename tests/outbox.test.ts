import { IDBFactory } from "fake-indexeddb";
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Inspection, Item, Photo } from "../shared/types.ts";

/** A stand-in for the server that applies each x-change-id once, and can lose signal in the two ways a phone does. */
class Server {
  mode: "ok" | "down" | "reply lost" | "proxy error" = "ok";
  refuse: (path: string, body: any) => { status: number; error: string } | null = () => null;
  hold: Promise<void> | null = null;
  requests: { method: string; path: string; key: string; body: any }[] = [];
  applied = new Set<string>();
  clock = 1;
  inspection: Inspection;

  constructor() {
    const item = (id: string, number: number, room: string, name: string): Item => ({
      id, number, room, name, ageAtMoveIn: "3 years",
      moveIn: { rating: 4, note: "", photos: [] },
      moveOut: { rating: null, note: "", photos: [], status: "todo", notCheckedReason: "", via: null, enteredAt: null },
      addedLater: false, suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: "",
    });
    this.inspection = {
      id: "one", unit: "Unit 1", building: "Test House", moveInDate: "2024-01-01", moveOutDate: "2026-01-01", sourceFile: "", rooms: ["Hall", "Den"],
      items: [item("a", 1, "Hall", "Door"), item("b", 2, "Hall", "Walls"), item("c", 3, "Den", "Floor")],
      importNotes: [], createdAt: "", updatedAt: "0001", finishedAt: null,
    };
  }
  item = (id: string) => this.inspection.items.find((i) => i.id === id)!;

  fetch = async (url: string, init: any = {}) => {
    const path = url.replace("/api/inspections/one", "");
    const method = init.method ?? "GET";
    const key = init.headers?.["x-change-id"] ?? "";
    const body = init.body instanceof FormData ? Object.fromEntries(init.body) : init.body ? JSON.parse(init.body) : undefined;
    if (this.mode === "down") throw new TypeError("Failed to fetch");
    if (this.mode === "proxy error") return new Response("Bad gateway", { status: 502 });
    this.requests.push({ method, path, key, body });
    if (this.hold) await this.hold;
    const no = this.refuse(path, body);
    if (no) return Response.json({ error: no.error }, { status: no.status });
    if (method !== "GET" && !this.applied.has(key)) {
      this.applied.add(key);
      this.apply(method, path, body);
      this.inspection = { ...this.inspection, updatedAt: String(++this.clock).padStart(4, "0") };
    }
    if (this.mode === "reply lost") throw new TypeError("Failed to fetch");
    return Response.json(this.inspection);
  };

  apply(method: string, path: string, body: any) {
    const [, , itemId = "", what, last = ""] = path.split("/");
    const items = this.inspection.items;
    if (!itemId) {
      const added = { ...structuredClone(items[0]!), id: `server-${items.length}`, number: items.length + 1, room: body.room, name: body.name, addedLater: true };
      added.moveOut = { rating: null, note: "", photos: [], status: "todo", notCheckedReason: "", via: null, enteredAt: null };
      this.inspection.items = [...items, added];
    } else if (what === "move-out") {
      const target = this.item(itemId);
      target.moveOut = { ...target.moveOut, ...body, note: (body.note ?? target.moveOut.note).trim() };
    } else if (method === "POST") {
      const photo: Photo = { id: `photo-${this.clock}`, file: `photo-${this.clock}.jpg`, width: Number(body.width), height: Number(body.height), addedAt: "" };
      const side = this.item(itemId)[last as "moveOut"];
      side.photos = [...side.photos, photo];
    } else {
      const target = this.item(itemId);
      target.moveOut.photos = target.moveOut.photos.filter((p) => p.id !== last);
    }
  }
  writes = () => this.requests.filter((r) => r.method !== "GET");
}

let server: Server;
const turns = async () => {
  for (let i = 0; i < 80; i++) await new Promise((r) => setImmediate(r));
};
const pass = async (ms = 0) => {
  await turns();
  vi.advanceTimersByTime(ms);
  // One send can set off the next.
  for (let i = 0; i < 3; i++) {
    await turns();
    vi.advanceTimersByTime(1);
  }
  await turns();
};
/** Opens the app. Calling it again is a reload: only what is in the phone's storage comes back. */
async function open() {
  vi.clearAllTimers();
  vi.resetModules();
  const [store, local] = await Promise.all([import("../web/src/store.ts"), import("../web/src/walk/local.ts")]);
  await local.start();
  await turns();
  return { ...store, seen: () => local.get("one")!, state: local.saveState, load: async () => (local.put(structuredClone(server.inspection)), local.saved()) };
}
const photo = () => new Blob([new Uint8Array([1, 2, 3, 4])], { type: "image/jpeg" });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  globalThis.indexedDB = new IDBFactory();
  server = new Server();
  vi.stubGlobal("fetch", (url: string, init: any) => server.fetch(url, init));
});
afterEach(() => vi.useRealTimers());

describe("on the phone", () => {
  it("shows a change at once, and joins edits to one item into one request", async () => {
    const app = await open();
    await app.load();
    app.enter.moveOut("one", "a", { rating: 2, via: "tap" });
    expect(app.seen().items[0]!.moveOut).toMatchObject({ rating: 2, status: "rated" });
    for (const note of ["D", "De", "Dent"]) app.enter.moveOut("one", "a", { note });
    await pass(1000);
    expect(server.writes()).toHaveLength(1);
    expect(server.writes()[0]).toMatchObject({ method: "PATCH", body: { rating: 2, status: "rated", note: "Dent" } });
    expect(server.writes()[0]!.key).toBeTruthy();
    expect(app.state()).toMatchObject({ waiting: 0, saving: false });
  });

  it("says a change is saved on this phone before it says it is sent", async () => {
    server.mode = "down";
    const app = await open();
    await app.load();
    app.enter.moveOut("one", "a", { rating: 3 });
    expect(app.state().saving).toBe(true);
    await app.saved();
    expect(app.state()).toMatchObject({ saving: false, waiting: 1 });
  });

  it("keeps everything through a reload with no signal, then sends it in order, once", async () => {
    server.mode = "down";
    let app = await open();
    await app.load();
    app.enter.moveOut("one", "a", { rating: 1, note: "Loose" });
    app.enter.photo("one", "a", "moveOut", photo(), { width: 40, height: 30 });
    app.enter.moveOut("one", "b", { status: "not_checked", notCheckedReason: "Locked" });
    await app.saved();

    app = await open();
    expect(app.seen().items[0]!.moveOut).toMatchObject({ rating: 1, note: "Loose", photos: [{ width: 40 }] });
    expect(app.seen().items[1]!.moveOut).toMatchObject({ status: "not_checked", rating: null });
    expect(app.state().waiting).toBe(3);

    server.mode = "ok";
    await pass(60_000);
    expect(app.state().waiting).toBe(0);
    expect(server.writes()).toHaveLength(3);
    expect(server.item("a").moveOut).toMatchObject({ rating: 1, note: "Loose" });
    expect(server.item("a").moveOut.photos).toHaveLength(1);
    const sent = server.writes().find((r) => r.path.includes("photos"))!.body.photo as Blob;
    expect([...new Uint8Array(await sent.arrayBuffer())]).toEqual([1, 2, 3, 4]);
    expect(app.seen().items[0]!.moveOut.photos).toHaveLength(1);
  });

  it("applies a photo once when the server's answer was lost, even across a reload", async () => {
    let app = await open();
    await app.load();
    server.mode = "reply lost";
    app.enter.photo("one", "a", "moveOut", photo(), { width: 40, height: 30 });
    await pass(0);
    expect(server.item("a").moveOut.photos).toHaveLength(1);
    expect(app.state().waiting).toBe(1);

    app = await open();
    server.mode = "ok";
    await pass(60_000);
    expect(new Set(server.writes().map((r) => r.key)).size).toBe(1);
    expect(server.item("a").moveOut.photos).toHaveLength(1);
    expect(app.seen().items[0]!.moveOut.photos).toHaveLength(1);
    expect(app.state().waiting).toBe(0);
  });

  it("sends newer words under a new key when the answer to the older ones was lost", async () => {
    const app = await open();
    await app.load();
    server.mode = "reply lost";
    app.enter.moveOut("one", "a", { note: "Scratch" });
    await pass(1000);
    app.enter.moveOut("one", "a", { note: "Scratch by the hinge" });
    server.mode = "ok";
    await pass(60_000);
    expect(server.item("a").moveOut.note).toBe("Scratch by the hinge");
    expect(app.state().waiting).toBe(0);
  });

  it("doesn't lose words typed while the last ones are on their way", async () => {
    const app = await open();
    await app.load();
    let release = () => {};
    server.hold = new Promise((r) => (release = r));
    app.enter.moveOut("one", "a", { note: "Burn" });
    await pass(1000);
    expect(server.writes()).toHaveLength(1);
    app.enter.moveOut("one", "a", { note: "Burn mark" });
    server.hold = null;
    release();
    await pass(2000);
    expect(app.seen().items[0]!.moveOut.note).toBe("Burn mark");
    expect(server.item("a").moveOut.note).toBe("Burn mark");
  });

  it("gives an item added offline its real id, with its rating and photo", async () => {
    server.mode = "down";
    let app = await open();
    await app.load();
    const { itemId } = app.enter.item("one", { room: "Den", name: "Shelf", ageAtMoveIn: "", rating: 5, note: "" });
    app.enter.moveOut("one", itemId, { rating: 2, note: "Cracked" });
    app.enter.photo("one", itemId, "moveOut", photo(), { width: 40, height: 30 });
    await app.saved();
    app = await open();
    expect(app.seen().items.at(-1)).toMatchObject({ name: "Shelf", moveOut: { rating: 2 } });

    server.mode = "ok";
    await pass(60_000);
    const real = server.inspection.items.at(-1)!;
    expect(server.inspection.items).toHaveLength(4);
    expect(real.moveOut).toMatchObject({ rating: 2, note: "Cracked", photos: [{ width: 40 }] });
    expect(app.currentId(itemId)).toBe(real.id);
    // A screen still holding the old id keeps working.
    app.enter.moveOut("one", itemId, { note: "Cracked in two" });
    await pass(1000);
    expect(server.inspection.items.at(-1)!.moveOut.note).toBe("Cracked in two");
  });

  it("never sends a photo that was removed before it left", async () => {
    server.mode = "down";
    const app = await open();
    await app.load();
    app.enter.photo("one", "a", "moveOut", photo(), { width: 40, height: 30 });
    app.enter.removePhoto("one", "a", app.seen().items[0]!.moveOut.photos[0]!.id);
    // Removed before any attempt, so there is nothing left to send.
    expect(app.state().waiting).toBe(0);
    server.mode = "ok";
    await pass(60_000);
    expect(server.writes()).toHaveLength(0);
  });

  it("removes a photo that was taken away while it was being sent", async () => {
    const app = await open();
    await app.load();
    let release = () => {};
    server.hold = new Promise((r) => (release = r));
    app.enter.photo("one", "a", "moveOut", photo(), { width: 40, height: 30 });
    await pass(0);
    app.enter.removePhoto("one", "a", app.seen().items[0]!.moveOut.photos[0]!.id);
    expect(app.seen().items[0]!.moveOut.photos).toHaveLength(0);
    await pass(2000);
    server.hold = null;
    release();
    await pass(2000);
    expect(server.item("a").moveOut.photos).toHaveLength(0);
    expect(app.state().waiting).toBe(0);
  });

  it("keeps and explains a refused change, sends the rest, and can try again", async () => {
    const app = await open();
    await app.load();
    server.refuse = (path) => (path.includes("/a/") ? { status: 400, error: "That note is too long." } : null);
    app.enter.moveOut("one", "a", { rating: 3, note: "Long" });
    app.enter.moveOut("one", "b", { rating: 4 });
    await pass(1000);
    expect(server.item("b").moveOut.rating).toBe(4);
    expect(app.state()).toMatchObject({ waiting: 0, refused: [{ problem: "That note is too long." }] });
    expect(app.seen().items[0]!.moveOut.note).toBe("Long");

    server.refuse = () => null;
    app.tryAgain(app.state().refused[0]!.key);
    await pass(1000);
    expect(server.item("a").moveOut).toMatchObject({ rating: 3, note: "Long" });
    expect(app.state().refused).toHaveLength(0);
  });

  it("keeps what was waiting when the report was finished meanwhile, says why, and sends it once reopened", async () => {
    server.mode = "down";
    let app = await open();
    await app.load();
    app.enter.moveOut("one", "a", { rating: 1, note: "Loose" });
    app.enter.photo("one", "a", "moveOut", photo(), { width: 40, height: 30 });
    await app.saved();
    const why = "This report is finished. Reopen it to change something.";
    server.refuse = () => ({ status: 409, error: why });
    server.mode = "ok";
    await pass(60_000);
    expect(app.state()).toMatchObject({ waiting: 0, refused: [{ kind: "moveOut", problem: why }, { kind: "addPhoto", problem: why }] });

    app = await open(); // still there after a reload
    expect(app.state().refused).toHaveLength(2);
    server.refuse = () => null;
    for (const c of app.state().refused) app.tryAgain(c.key);
    await pass(60_000);
    expect(server.item("a").moveOut).toMatchObject({ rating: 1, note: "Loose", photos: [{ width: 40 }] });
    expect(app.state()).toMatchObject({ waiting: 0, refused: [] });
  });

  it("treats a proxy error page as no signal, not as a refusal", async () => {
    server.mode = "proxy error";
    const app = await open();
    await app.load();
    app.enter.moveOut("one", "a", { rating: 3 });
    for (let i = 0; i < 12; i++) await pass(30_000);
    expect(app.state()).toMatchObject({ waiting: 1, refused: [], signal: false });
    server.mode = "ok";
    await pass(30_000);
    expect(app.state()).toMatchObject({ waiting: 0, signal: true });
  });

  it("lets ratings through while a photo upload hangs", async () => {
    const app = await open();
    await app.load();
    const real = server.fetch;
    server.fetch = (url, init) => (url.includes("/photos/") ? new Promise(() => {}) : real(url, init));
    app.enter.photo("one", "a", "moveOut", photo(), { width: 40, height: 30 });
    app.enter.moveOut("one", "a", { rating: 2 });
    await pass(1000);
    expect(server.item("a").moveOut.rating).toBe(2);
    expect(app.state().waiting).toBe(1);
  });
});

describe("on the desk", () => {
  it("waits for the server's answer and hears a refusal", async () => {
    const app = await open();
    await app.load();
    const ok = app.actions.saveMoveOut("one", "a", { rating: 5 });
    await pass(0);
    expect((await ok).items[0]!.moveOut.rating).toBe(5);

    server.refuse = () => ({ status: 400, error: "Give the item a name." });
    const no = app.actions.addItem("one", { room: "Den", name: "", ageAtMoveIn: "", rating: null, note: "" }).catch((e: Error) => e.message);
    await pass(0);
    expect(await no).toBe("Give the item a name.");
    await turns();
    expect(app.seen().items).toHaveLength(3);
    expect(app.state().refused).toHaveLength(0);
  });

  it("carries on with no signal, and sends later", async () => {
    const app = await open();
    await app.load();
    server.mode = "down";
    const later = app.actions.saveMoveOut("one", "a", { rating: 5 });
    await pass(0);
    expect((await later).items[0]!.moveOut.rating).toBe(5);
    server.mode = "ok";
    await pass(60_000);
    expect(server.item("a").moveOut.rating).toBe(5);
  });
});
