import type { Inspection, Item, Photo, PhotoOrigin, Rating, When } from "../../../shared/types.ts";
import { canEditMoveIn } from "../../../shared/byhand.ts";
import type { MoveInEdit, MoveOutEdit, NewItem } from "../store.ts";

/**
 * The ordered list of changes made on this phone that the server doesn't have yet.
 * Plain functions with no storage and no network, so each rule can be tested by itself.
 */
export type Change = {
  /** Sent as x-change-id. The server applies each key once, so a retry is always safe. */
  key: string;
  inspectionId: string;
  /** Starts with "local-" until the server has given an added item its real id. */
  itemId: string;
  at: string;
  /** True once it may have reached the server, even if no answer came back. */
  attempted: boolean;
  tries: number;
  /** Why the server refused it. Empty while it is waiting. */
  problem: string;
} & (
  | { kind: "moveOut"; edit: MoveOutEdit }
  /** Only on an apartment entered by hand, before the move-out starts. */
  | { kind: "moveIn"; edit: MoveInEdit }
  | { kind: "addItem"; entry: NewItem }
  /** "raw" is the camera's own file, kept until it has been shrunk. A raw photo is never sent. */
  | { kind: "addPhoto"; photoId: string; when: When; width: number; height: number; raw: boolean; origin?: PhotoOrigin }
  | { kind: "removePhoto"; photoId: string }
);

export interface Queue {
  changes: Change[];
  /** Ids made on this phone, and the server's ids that replaced them. */
  ids: Record<string, string>;
}
export const emptyQueue: Queue = { changes: [], ids: {} };

export const isLocal = (id: string) => id.startsWith("local-");
export const realId = (queue: Queue, id: string) => queue.ids[id] ?? id;

/** Makes an edit say everything it means, so the screen and the server can't read it differently. */
export function complete(edit: MoveOutEdit): MoveOutEdit {
  if (edit.status === "not_checked") return { ...edit, rating: null };
  if (edit.status === "todo") return { ...edit, rating: null, notCheckedReason: "" };
  if (edit.rating) return { ...edit, status: "rated", notCheckedReason: "" };
  if (edit.rating === null) return { ...edit, status: "todo", notCheckedReason: "" };
  return edit;
}

/** The waiting edit a new one can join, so typing a sentence sends one change and not forty. */
export function editToJoin(queue: Queue, next: Change): Change | undefined {
  if (next.kind !== "moveOut" && next.kind !== "moveIn") return undefined;
  const itemId = realId(queue, next.itemId);
  return queue.changes.find((c) => c.kind === next.kind && c.itemId === itemId && c.inspectionId === next.inspectionId);
}

export function append(queue: Queue, added: Change): Queue {
  const next = { ...added, itemId: realId(queue, added.itemId) } as Change;

  if (next.kind === "moveOut") {
    const earlier = editToJoin(queue, next);
    if (earlier?.kind === "moveOut") {
      // The joined edit takes the new key. The server may already have applied the old one, and would skip it as a repeat.
      const joined: Change = { ...next, at: earlier.at, edit: { ...earlier.edit, ...next.edit } };
      return { ...queue, changes: queue.changes.map((c) => (c === earlier ? joined : c)) };
    }
  }

  if (next.kind === "moveIn") {
    const earlier = editToJoin(queue, next);
    if (earlier?.kind === "moveIn") {
      const joined: Change = { ...next, at: earlier.at, edit: { ...earlier.edit, ...next.edit } };
      return { ...queue, changes: queue.changes.map((c) => (c === earlier ? joined : c)) };
    }
  }

  if (next.kind === "removePhoto") {
    const photoId = realId(queue, next.photoId);
    const upload = queue.changes.find((c) => c.kind === "addPhoto" && c.photoId === photoId);
    // Never sent, or refused: nothing to remove on the server.
    if (upload && (!upload.attempted || upload.problem)) return { ...queue, changes: queue.changes.filter((c) => c !== upload) };
    return { ...queue, changes: [...queue.changes, { ...next, photoId }] };
  }

  return { ...queue, changes: [...queue.changes, next] };
}

const patch = (queue: Queue, key: string, fields: Partial<Change>): Queue => ({
  ...queue,
  changes: queue.changes.map((c) => (c.key === key ? ({ ...c, ...fields } as Change) : c)),
});

export const markSending = (queue: Queue, key: string) => {
  const change = queue.changes.find((c) => c.key === key);
  return patch(queue, key, { attempted: true, tries: (change?.tries ?? 0) + 1 });
};

export const markShrunk = (queue: Queue, key: string, { width, height, origin }: { width: number; height: number; origin?: PhotoOrigin }) =>
  patch(queue, key, { width, height, origin, raw: false } as Partial<Change>);

/** The server has it. If the change was edited while it was on its way, its key moved on and the newer words stay in line. */
export function settle(queue: Queue, key: string, newIds: Record<string, string> = {}): Queue {
  const ids = { ...queue.ids, ...newIds };
  const changes = queue.changes
    .filter((c) => c.key !== key)
    .map((c) => {
      const moved = { ...c, itemId: ids[c.itemId] ?? c.itemId } as Change;
      if (moved.kind === "removePhoto") moved.photoId = ids[moved.photoId] ?? moved.photoId;
      return moved;
    });
  return { changes, ids };
}

export function refuse(queue: Queue, key: string, why: string): Queue {
  const change = queue.changes.find((c) => c.key === key);
  // A refused photo that the person already removed needs no explaining.
  if (change?.kind === "addPhoto") {
    const removal = queue.changes.find((c) => c.kind === "removePhoto" && c.photoId === change.photoId);
    if (removal) return { ...queue, changes: queue.changes.filter((c) => c !== change && c !== removal) };
  }
  return patch(queue, key, { problem: why });
}

export const retry = (queue: Queue, key: string) => patch(queue, key, { problem: "", tries: 0 });

/** Discarding an item that never saved also drops what was entered for it. */
export function discard(queue: Queue, key: string): Queue {
  const change = queue.changes.find((c) => c.key === key);
  if (!change) return queue;
  const gone = (c: Change) => c === change || (change.kind === "addItem" && c.itemId === change.itemId);
  return { ...queue, changes: queue.changes.filter((c) => !gone(c)) };
}

/**
 * Next in line, in the order entered. Photos have their own line, so a slow upload never holds up a rating.
 * Anything that depends on an id the server hasn't given yet waits for it, and a photo waits to be shrunk.
 */
export function nextToSend(queue: Queue, line: "words" | "photos"): Change | undefined {
  return queue.changes.find((c) => {
    if (c.problem || (c.kind === "addPhoto") !== (line === "photos")) return false;
    if (c.kind === "addItem") return true;
    if (isLocal(c.itemId)) return false;
    if (c.kind === "addPhoto") return !c.raw;
    return c.kind !== "removePhoto" || !isLocal(c.photoId);
  });
}

/** Entered for an added item that the server refused. It waits until that is sorted out. */
export const isStuck = (queue: Queue, c: Change) =>
  c.kind !== "addItem" && isLocal(c.itemId) && !queue.changes.some((x) => x.kind === "addItem" && x.itemId === c.itemId && !x.problem);

/** Finds the id the server gave an item this phone added. */
export function idOfAdded(entry: NewItem, before: Inspection | null, after: Inspection, taken: string[]): string | null {
  const same = (i: Item) => i.room.trim() === entry.room.trim() && i.name.trim() === entry.name.trim() && !taken.includes(i.id);
  const known = new Set(before?.items.map((i) => i.id));
  const fresh = after.items.filter((i) => !known.has(i.id));
  // If an earlier answer was lost, the item may already be in our copy, so fall back to the newest one with this name.
  return (fresh.filter(same).at(-1) ?? after.items.filter((i) => (i.addedLater || after.byHand) && same(i)).at(-1) ?? fresh.at(-1))?.id ?? null;
}

/** Finds the photo the server made from one this phone sent. */
export function photoOfAdded(change: Change & { kind: "addPhoto" }, before: Inspection | null, after: Inspection, taken: string[]): Photo | null {
  const photos = (i: Inspection | null) => i?.items.find((x) => x.id === change.itemId)?.[change.when].photos ?? [];
  const known = new Set(photos(before).map((p) => p.id));
  const free = photos(after).filter((p) => !taken.includes(p.id));
  return free.filter((p) => !known.has(p.id)).at(-1) ?? free.filter((p) => p.width === change.width && p.height === change.height).at(-1) ?? null;
}

function withChange(inspection: Inspection, c: Change): Inspection {
  if (c.kind === "addItem") {
    if (inspection.items.some((i) => i.id === c.itemId)) return inspection;
    const item: Item = {
      id: c.itemId,
      number: Math.max(0, ...inspection.items.map((i) => i.number)) + 1,
      room: c.entry.room,
      name: c.entry.name,
      ageAtMoveIn: c.entry.ageAtMoveIn,
      moveIn: { rating: c.entry.rating as Rating | null, note: c.entry.note, photos: [] },
      moveOut: { rating: null, note: "", photos: [], status: "todo", notCheckedReason: "", via: null, enteredAt: null },
      addedLater: !canEditMoveIn(inspection), suggestion: null, photoCheck: null, decision: null, trade: null, updatedAt: c.at,
    };
    const rooms = inspection.rooms.includes(item.room) ? inspection.rooms : [...inspection.rooms, item.room];
    return { ...inspection, rooms, items: [...inspection.items, item] };
  }
  const change = (item: Item): Item => {
    if (c.kind === "moveOut") return { ...item, moveOut: { ...item.moveOut, ...c.edit, enteredAt: c.at } };
    if (c.kind === "moveIn") {
      const { rating = item.moveIn.rating, note = item.moveIn.note, name = item.name, ageAtMoveIn = item.ageAtMoveIn } = c.edit;
      return { ...item, name, ageAtMoveIn, moveIn: { ...item.moveIn, rating, note } };
    }
    if (c.kind === "addPhoto") {
      const photo: Photo = { id: c.photoId, file: c.photoId, width: c.width, height: c.height, addedAt: c.at, origin: c.origin };
      return { ...item, [c.when]: { ...item[c.when], photos: [...item[c.when].photos, photo] } };
    }
    const without = <S extends { photos: Photo[] }>(side: S): S => ({ ...side, photos: side.photos.filter((p) => p.id !== c.photoId) });
    return { ...item, moveIn: without(item.moveIn), moveOut: without(item.moveOut) };
  };
  return { ...inspection, items: inspection.items.map((i) => (i.id === c.itemId ? change(i) : i)) };
}

/** What the person should see: the server's copy with everything entered on this phone on top. */
export function overlay(inspection: Inspection, changes: Change[]): Inspection {
  return changes.filter((c) => c.inspectionId === inspection.id).reduce(withChange, inspection);
}
