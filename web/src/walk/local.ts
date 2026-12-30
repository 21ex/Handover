import type { Inspection, Photo, PhotoOrigin, When } from "../../../shared/types.ts";
import type { MoveInEdit, MoveOutEdit, NewItem } from "../store.ts";
import { db } from "./db.ts";
import {
  append, complete, discard, editToJoin, emptyQueue, idOfAdded, isStuck, markSending, markShrunk, nextToSend, overlay, photoOfAdded, realId, refuse, retry,
  settle, type Change, type Queue,
} from "./outbox.ts";
import { hasSignal, NoSignal, onSignal, Refused, request, setSignal } from "./request.ts";
import { shrinkPhoto } from "./shrink.ts";

/**
 * This phone's own copy of the work. A change shows on screen at once, is written to the phone's storage,
 * and is sent to the server when there is signal. It leaves the phone only after the server answers.
 */
interface Write {
  edit?: (queue: Queue) => Queue;
  inspection?: Inspection;
  keepPhoto?: { id: string; blob: Blob };
}

const inBrowser = typeof window !== "undefined";
export const PHOTO_CACHE = "handover-photos-v1";

const copies = new Map<string, Inspection>(); // the server's version, as last seen
const views = new Map<string, { copy: Inspection; queue: Queue; view: Inspection }>();
const blobs = new Map<string, Blob>();
const urls = new Map<string, string>();
const listeners = new Set<() => void>();

let stored: Queue = emptyQueue; // what is in the phone's storage
let writes: Write[] = []; // shown on screen, being written to storage
let current: Queue = emptyQueue; // both together
let durable = true;

/* Reading */

export interface SaveState {
  /** Not in this phone's storage yet. Lasts a few thousandths of a second. */
  saving: boolean;
  /** Safe on this phone, not on the server. */
  waiting: number;
  refused: Change[];
  signal: boolean;
  /** False when the browser won't let the page store anything. */
  durable: boolean;
}
let snapshot: SaveState = { saving: false, waiting: 0, refused: [], signal: true, durable: true };
export const saveState = () => snapshot;

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

function changed() {
  current = writes.reduce((q, w) => w.edit?.(q) ?? q, stored);
  const refused = current.changes.filter((c) => c.problem);
  const next: SaveState = { saving: writes.some((w) => w.edit), waiting: current.changes.length - refused.length, refused, signal: hasSignal(), durable };
  const same = refused.length === snapshot.refused.length && refused.every((c, i) => c === snapshot.refused[i]);
  if (!same || next.saving !== snapshot.saving || next.waiting !== snapshot.waiting || next.signal !== snapshot.signal || next.durable !== snapshot.durable) snapshot = next;
  answerWaiting();
  listeners.forEach((fn) => fn());
}

/** The inspection as this person should see it: the server's copy with this phone's changes on top. */
export function get(id: string): Inspection | null {
  const copy = copies.get(id);
  if (!copy) return null;
  const had = views.get(id);
  if (had?.copy === copy && had.queue === current) return had.view;
  const view = overlay(copy, current.changes.filter((c) => !cameSecond(c))); // the answer that was kept is the one to show
  views.set(id, { copy, queue: current, view });
  return view;
}

export const kept = () => [...copies.keys()].map((id) => get(id)!);
export const currentId = (id: string) => realId(current, id);
export const photoUrl = (photo: Photo) => urls.get(photo.id) ?? urls.get(photo.file) ?? `/photos/${photo.file}`;

/* Storing */

const photosIn = (queue: Queue) => queue.changes.flatMap((c) => (c.kind === "addPhoto" ? [c.photoId] : []));

let storing: Promise<void> | null = null;

/** Resolves once everything shown on screen is in this phone's storage. */
export function saved(): Promise<void> {
  storing ??= store();
  return storing;
}

async function store() {
  await loaded;
  while (writes.length) {
    const batch = writes.slice();
    try {
      // Read the bytes first: a storage transaction closes itself if anything else is awaited inside it.
      const photos = await Promise.all(batch.map(async (w) => w.keepPhoto && { id: w.keepPhoto.id, type: w.keepPhoto.blob.type, bytes: await w.keepPhoto.blob.arrayBuffer() }));
      const tx = (await db()).transaction(["queue", "photos", "inspections"], "readwrite", { durability: "strict" });
      let queue = (await tx.objectStore("queue").get("all")) ?? emptyQueue;
      const before = queue;
      for (const [i, w] of batch.entries()) {
        queue = w.edit?.(queue) ?? queue;
        const photo = photos[i];
        if (photo) tx.objectStore("photos").put({ bytes: photo.bytes, type: photo.type }, photo.id);
        if (w.inspection) tx.objectStore("inspections").put({ inspection: w.inspection, openedAt: new Date().toISOString() }, w.inspection.id);
      }
      // A photo's bytes stay until its change has left the list, and no longer.
      for (const id of photosIn(before)) if (!photosIn(queue).includes(id)) tx.objectStore("photos").delete(id);
      tx.objectStore("queue").put(queue, "all");
      await tx.done;
      stored = queue;
      durable = true;
    } catch {
      // Private browsing or a full phone. Keep going in memory and say so on screen.
      durable = false;
      stored = batch.reduce((q, w) => w.edit?.(q) ?? q, stored);
    }
    writes = writes.slice(batch.length);
    changed();
    channel?.postMessage("changed");
  }
  storing = null;
}

function write(w: Write) {
  writes = [...writes, w];
  if (w.inspection) copies.set(w.inspection.id, w.inspection);
  changed();
  return saved();
}

/** Takes in the server's copy, unless a newer one is already here. */
export function put(inspection: Inspection): Inspection {
  const had = copies.get(inspection.id);
  if (!had || had.updatedAt <= inspection.updatedAt) {
    write({ inspection });
    keepPhotosForLater();
  }
  return get(inspection.id)!;
}

/* Starting up, and sharing with other tabs on the same device */

const channel = inBrowser && "BroadcastChannel" in window ? new BroadcastChannel("handover") : null;

async function read() {
  const tx = (await db()).transaction(["queue", "inspections"]);
  const [queue, inspections] = await Promise.all([tx.objectStore("queue").get("all"), tx.objectStore("inspections").getAll()]);
  return { queue: queue ?? emptyQueue, inspections };
}

const loaded: Promise<void> = (async () => {
  try {
    const { queue, inspections } = await read();
    stored = queue;
    for (const { inspection } of inspections) if (!copies.has(inspection.id)) copies.set(inspection.id, inspection);
    if (inBrowser) {
      const d = await db();
      await Promise.all(queue.changes.map(async (c) => {
        if (c.kind !== "addPhoto" || urls.has(c.photoId)) return;
        const photo = await d.get("photos", c.photoId);
        if (photo) remember(c.photoId, new Blob([photo.bytes], { type: photo.type }));
      }));
    }
  } catch {
    durable = false;
  }
  changed();
  send(0);
  void shrinkWaiting();
  void tidy();
})();
export const start = () => loaded;

/** Keeps the ten inspections opened last, and any with changes still to send. */
async function tidy() {
  try {
    const { inspections } = await read();
    const old = inspections.sort((a, b) => b.openedAt.localeCompare(a.openedAt)).slice(10);
    for (const { inspection } of old) if (!current.changes.some((c) => c.inspectionId === inspection.id)) await (await db()).delete("inspections", inspection.id);
  } catch {
    // Nothing depends on this.
  }
}

if (channel) {
  channel.onmessage = async () => {
    if (storing) return; // the write in progress reads the newest copy itself
    const { queue, inspections } = await read().catch(() => ({ queue: null, inspections: [] }));
    if (storing || !queue) return;
    stored = queue;
    for (const { inspection } of inspections) {
      const had = copies.get(inspection.id);
      if (!had || had.updatedAt < inspection.updatedAt) copies.set(inspection.id, inspection);
    }
    changed();
  };
}

function remember(id: string, blob: Blob) {
  blobs.set(id, blob);
  if (!inBrowser) return;
  const old = urls.get(id);
  urls.set(id, URL.createObjectURL(blob));
  if (old) setTimeout(() => URL.revokeObjectURL(old), 10_000);
}

/* Making changes */

/** `ifEnteredAt` is the server's time of the answer this person was looking at. If there is a newer one, the server keeps that and says so. */
type Guarded = MoveOutEdit & { ifEnteredAt?: string | null };
/** Answers from this phone that may have reached the server with no reply, so they aren't taken for someone else's. */
type Sent = Change & { mine?: MoveOutEdit[] };

/** Refused, because someone had answered first. */
const cameSecond = (c: Change) => c.kind === "moveOut" && c.problem !== "" && (c.edit as Guarded).ifEnteredAt !== undefined;
/** This person has seen the answer that was kept, and enters something new. Of what was refused only the note goes along. */
const letGo = (queue: Queue, itemId: string): Queue => ({
  ...queue,
  changes: queue.changes.flatMap((c) => (c.kind !== "moveOut" || c.itemId !== itemId || !cameSecond(c) ? [c] : c.edit.note === undefined ? [] : [{ ...c, edit: { note: c.edit.note } }])),
});

type Entry =
  | { kind: "moveOut"; itemId: string; edit: MoveOutEdit }
  | { kind: "moveIn"; itemId: string; edit: MoveInEdit }
  | { kind: "addItem"; itemId: string; entry: NewItem }
  | { kind: "addPhoto"; itemId: string; photoId: string; when: When; width: number; height: number; raw: boolean; origin?: PhotoOrigin }
  | { kind: "removePhoto"; itemId: string; photoId: string };

/** crypto.randomUUID is missing on plain http pages, which is how a phone on the office Wi-Fi may open this. */
export const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

function add(inspectionId: string, entry: Entry, more: Omit<Write, "edit"> = {}): string {
  const change = { key: newId(), inspectionId, at: new Date().toISOString(), attempted: false, tries: 0, problem: "", ...entry } as Change;
  const fresh = (q: Queue) => (entry.kind === "moveOut" ? letGo(q, realId(q, entry.itemId)) : q);
  const joins = editToJoin(fresh(current), change) as Sent | undefined;
  if (joins?.kind === "moveOut") (change as Sent).mine = [...(joins.mine ?? []), ...(joins.attempted && joins.edit.status ? [joins.edit] : [])];
  if (joins) waiting.forEach((w) => w.key === joins.key && (w.key = change.key));
  void write({ ...more, edit: (q) => append(fresh(q), change) });
  // Typing pauses for a moment before it is sent, so half a word doesn't travel.
  send(entry.kind === "moveOut" || entry.kind === "moveIn" ? 1000 : 0);
  return change.key;
}

export const enter = {
  /**
   * `blind` is for "same as move-in" and Undo, which are entered without a look at the newest rating, so they never replace one.
   * A rating given on purpose does. It names an empty guard, or joining a waiting "same as move-in" would bring that one along.
   */
  moveOut: (id: string, itemId: string, edit: MoveOutEdit, { blind = false } = {}) => {
    const full: Guarded = complete(edit);
    // From the server's copy. The one on screen has this phone's own times in it.
    if (blind) full.ifEnteredAt = copies.get(id)?.items.find((i) => i.id === currentId(itemId))?.moveOut.enteredAt ?? null;
    else if (full.status) full.ifEnteredAt = undefined;
    return add(id, { kind: "moveOut", itemId, edit: full });
  },
  /** The move-in side of an apartment entered by hand. */
  moveIn: (id: string, itemId: string, edit: MoveInEdit) => add(id, { kind: "moveIn", itemId, edit }),
  item: (id: string, entry: NewItem) => {
    const itemId = `local-${newId()}`;
    return { itemId, key: add(id, { kind: "addItem", itemId, entry }) };
  },
  /** Leave the size out for a photo straight from the camera. It is kept now and shrunk in the background. */
  photo: (id: string, itemId: string, when: When, blob: Blob, size?: { width: number; height: number; origin?: PhotoOrigin }) => {
    const photoId = `local-${newId()}`;
    remember(photoId, blob);
    const key = add(id, { kind: "addPhoto", itemId, photoId, when, width: size?.width ?? 0, height: size?.height ?? 0, raw: !size, origin: size?.origin }, { keepPhoto: { id: photoId, blob } });
    if (!size) void shrinkWaiting();
    return key;
  },
  removePhoto: (id: string, itemId: string, photoId: string) => add(id, { kind: "removePhoto", itemId, photoId }),
};

export function tryAgain(key: string) {
  void write({ edit: (q) => retry(q, key) });
  void shrinkWaiting();
  send(0);
}
export const throwAway = (key: string) => write({ edit: (q) => discard(q, key) });

/** Forgets an inspection that was deleted on purpose. */
export async function forget(id: string) {
  copies.delete(id);
  await write({ edit: (q) => ({ ...q, changes: q.changes.filter((c) => c.inspectionId !== id) }) });
  await db().then((d) => d.delete("inspections", id)).catch(() => {});
}

/* Shrinking photos, one at a time, out of the person's way */

let shrinking = false;
async function shrinkWaiting() {
  if (shrinking || !inBrowser) return;
  shrinking = true;
  try {
    for (;;) {
      await saved();
      const next = current.changes.find((c) => c.kind === "addPhoto" && c.raw && !c.problem);
      if (next?.kind !== "addPhoto") return;
      const { key, photoId } = next;
      try {
        const small = await shrinkPhoto(await blobOf(photoId));
        remember(photoId, small.blob);
        await write({ keepPhoto: { id: photoId, blob: small.blob }, edit: (q) => markShrunk(q, key, small) });
      } catch (e) {
        await write({ edit: (q) => refuse(q, key, (e as Error).message) });
      }
      send(0);
    }
  } finally {
    shrinking = false;
  }
}

async function blobOf(photoId: string): Promise<Blob> {
  const had = blobs.get(photoId);
  if (had) return had;
  const photo = await (await db()).get("photos", photoId);
  if (!photo) throw new Error("This photo is no longer on this phone. Take it again.");
  return new Blob([photo.bytes], { type: photo.type });
}

/* Sending */

const timers: Partial<Record<Line, ReturnType<typeof setTimeout>>> = {};
type Line = "words" | "photos";
const busy = new Set<Line>();
const wait: Record<Line, number> = { words: 0, photos: 0 };
const MAX_TRIES = 5;

/** Sends what is waiting. Called again on its own after a failure, sooner when signal returns. */
export function send(afterMs = 0) {
  for (const line of ["words", "photos"] as const) schedule(line, line === "photos" ? 0 : afterMs);
}
function schedule(line: Line, ms: number) {
  clearTimeout(timers[line]);
  timers[line] = setTimeout(() => void run(line), ms);
}

async function run(line: Line) {
  if (busy.has(line)) return;
  busy.add(line);
  let again = 0;
  try {
    await saved();
    if (nextToSend(current, line)) {
      if (inBrowser && navigator.onLine === false) throw new NoSignal();
      // Two tabs on one device share this list. Only one of them sends at a time.
      const locks = inBrowser ? navigator.locks : undefined;
      if (!locks) await drain(line);
      else await locks.request(`handover-${line}`, { ifAvailable: true }, async (lock) => (lock ? drain(line) : void (again = 1500)));
    }
    wait[line] = 0;
  } catch {
    settleWaiting();
    again = wait[line] = Math.min(30_000, (wait[line] || 1000) * 2);
  } finally {
    busy.delete(line);
    changed();
    if (nextToSend(current, line)) schedule(line, again);
    if (!busy.size) afterSending.splice(0).forEach((fn) => fn());
  }
}

async function drain(line: Line) {
  for (;;) {
    const next = nextToSend(current, line);
    if (!next) return;
    await write({ edit: (q) => markSending(q, next.key) });
    try {
      await deliver(next);
      // A new id may be what the other line was waiting for.
      const other = line === "words" ? "photos" : "words";
      if (!wait[other] && nextToSend(current, other)) schedule(other, 0);
    } catch (e) {
      if (!(e instanceof Refused)) throw e;
      const tries = current.changes.find((c) => c.key === next.key)?.tries ?? 0;
      if (!e.final && tries < MAX_TRIES) throw e;
      await write({ edit: (q) => refuse(q, next.key, e.message) });
    }
  }
}

const sameAnswer = (edit: MoveOutEdit, out: Inspection["items"][number]["moveOut"]) =>
  edit.status === out.status && (edit.rating ?? null) === out.rating && (edit.notCheckedReason ?? "") === out.notCheckedReason;

/** If the newest answer on the server is this phone's own, sent earlier with no reply, then nobody else came in between. */
async function guarded(c: Change & { kind: "moveOut" }): Promise<Guarded> {
  const edit: Guarded = c.edit;
  const { mine = [] } = c as Sent;
  if (edit.ifEnteredAt === undefined || !mine.length) return edit;
  const now = (await request<Inspection>("GET", `/inspections/${c.inspectionId}`)).items.find((i) => i.id === c.itemId)?.moveOut;
  return now && mine.some((m) => sameAnswer(m, now)) ? { ...edit, ifEnteredAt: now.enteredAt } : edit;
}

async function deliver(c: Change) {
  const base = `/inspections/${c.inspectionId}/items`;
  const before = copies.get(c.inspectionId) ?? null;
  const taken = Object.values(current.ids);
  const done = async (after: Inspection | null, ids: Record<string, string> = {}) => {
    const had = copies.get(c.inspectionId);
    const newer = after && had && had.updatedAt <= after.updatedAt ? after : undefined;
    // One write: the change never leaves the list without the server's answer arriving beside it.
    await write({ inspection: newer, edit: (q) => settle(q, c.key, ids) });
    if (newer) keepPhotosForLater();
  };

  if (c.kind === "moveOut") {
    await done(await request<Inspection>("PATCH", `${base}/${c.itemId}/move-out`, await guarded(c), { changeId: c.key }));
  } else if (c.kind === "moveIn") {
    await done(await request<Inspection>("PATCH", `${base}/${c.itemId}/move-in`, c.edit, { changeId: c.key }));
  } else if (c.kind === "addItem") {
    const after = await request<Inspection>("POST", base, c.entry, { changeId: c.key });
    const id = idOfAdded(c.entry, before, after, taken);
    await done(after, id ? { [c.itemId]: id } : {});
  } else if (c.kind === "addPhoto") {
    const blob = await blobOf(c.photoId).catch((e: Error) => {
      throw new Refused(e.message, 0, true);
    });
    const form = new FormData();
    form.append("photo", blob, "photo.jpg");
    form.append("width", String(c.width));
    form.append("height", String(c.height));
    if (c.origin) form.append("origin", JSON.stringify(c.origin));
    const after = await request<Inspection>("POST", `${base}/${c.itemId}/photos/${c.when}`, form, { changeId: c.key, seconds: 90 });
    const photo = photoOfAdded(c, before, after, taken);
    if (photo) {
      // Keep showing the copy already on this phone, and keep it for later, rather than downloading it again.
      const url = urls.get(c.photoId);
      if (url) urls.set(photo.file, url);
      if (inBrowser && "caches" in window) await caches.open(PHOTO_CACHE).then((cache) => cache.put(`/photos/${photo.file}`, new Response(blob, { headers: { "content-type": blob.type } }))).catch(() => {});
    }
    await done(after, photo ? { [c.photoId]: photo.id } : {});
    blobs.delete(c.photoId);
  } else {
    const after = await request<Inspection>("DELETE", `${base}/${c.itemId}/photos/${c.photoId}`, undefined, { changeId: c.key }).catch((e) => {
      if (e instanceof Refused && e.status === 404) return null; // already gone, which is what was asked for
      throw e;
    });
    await done(after);
  }
}

/** True while a change is on its way, when a copy fetched from the server could show a photo twice. */
export const isSending = () => busy.size > 0;
const afterSending: (() => void)[] = [];
export const whenSent = (fn: () => void) => void afterSending.push(fn);

/* Desk screens wait for the server's answer. The phone never does. */

interface Waiter {
  key: string;
  id: string;
  /** The screen that asked explains a refusal itself, so the change doesn't stay in line. */
  owns: boolean;
  ok: (i: Inspection) => void;
  fail: (e: Error) => void;
}
const waiting: Waiter[] = [];

function whenAnswered(id: string, key: string, owns: boolean) {
  return new Promise<Inspection>((ok, fail) => {
    waiting.push({ id, key, owns, ok, fail });
    answerWaiting();
  });
}
function answerWaiting() {
  for (const w of waiting.slice()) {
    const change = current.changes.find((c) => c.key === w.key);
    if (change && !change.problem && !isStuck(current, change)) continue;
    waiting.splice(waiting.indexOf(w), 1);
    if (!change?.problem) w.ok(get(w.id)!);
    else {
      w.fail(new Error(change.problem));
      if (w.owns) queueMicrotask(() => void throwAway(w.key));
    }
  }
}
/** No signal: it is safe on this device and will be sent later, so the screen can carry on. */
function settleWaiting() {
  for (const w of waiting.splice(0)) w.ok(get(w.id)!);
}

export function answered(id: string, key: string): Promise<Inspection> {
  send(0);
  return whenAnswered(id, key, true);
}

/** Sends what is waiting for one inspection. Comes back when the server has it, or when there is no signal. */
export async function sendFirst(id: string, what: { photos: boolean } = { photos: false }) {
  await loaded;
  const pending = current.changes.filter((c) => c.inspectionId === id && !c.problem && (what.photos || c.kind !== "addPhoto"));
  if (!pending.length) return;
  send(0);
  await Promise.allSettled(pending.map((c) => whenAnswered(id, c.key, false)));
}

/* Keeping photos of open inspections on the phone, through the service worker */

let telling: ReturnType<typeof setTimeout> | undefined;
export function keepPhotosForLater() {
  if (!inBrowser || !navigator.serviceWorker) return;
  clearTimeout(telling);
  telling = setTimeout(() => {
    const photos = [...copies.values()].filter((i) => !i.finishedAt).flatMap((i) => i.items.flatMap((x) => [...x.moveIn.photos, ...x.moveOut.photos])).map((p) => `/photos/${p.file}`);
    navigator.serviceWorker.controller?.postMessage({ keepPhotos: photos });
  }, 800);
}

if (inBrowser) {
  onSignal(changed);
  addEventListener("online", () => {
    setSignal(true);
    wait.words = wait.photos = 0;
    send(0);
  });
  addEventListener("offline", () => setSignal(false));
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") send(0);
    else void saved();
  });
}
