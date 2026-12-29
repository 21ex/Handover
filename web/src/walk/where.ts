import { useSyncExternalStore } from "react";
import { beforeYouLeave } from "../../../shared/compare.ts";
import type { Inspection, Item } from "../../../shared/types.ts";
import { go } from "../router.ts";
import { saved, send } from "../store.ts";

/** Which screen of the walk is open. It lives in the address, so a reload or a crash comes back to the same item. */
const subscribe = (fn: () => void) => {
  addEventListener("popstate", fn);
  return () => removeEventListener("popstate", fn);
};
export function useWhere() {
  const q = new URLSearchParams(useSyncExternalStore(subscribe, () => location.search));
  return { view: q.get("view") ?? "", item: q.get("item") ?? "", fromLeave: q.get("from") === "leave" };
}

export const paths = {
  rooms: (id: string) => `/i/${id}/walk`,
  leave: (id: string) => `/i/${id}/walk?view=leave`,
  refused: (id: string) => `/i/${id}/walk?view=refused`,
  room: (id: string, room: string, view = "") => `/i/${id}/walk/${encodeURIComponent(room)}${view && `?view=${view}`}`,
  item: (id: string, item: Item, from = "") => `/i/${id}/walk/${encodeURIComponent(item.room)}?item=${item.id}${from && `&from=${from}`}`,
};

/** Leaves a screen only once everything on it is in this phone's storage. */
export async function moveOn(path: string, opts: { replace?: boolean } = {}) {
  await saved();
  send(0);
  go(path, opts);
}

export const isDone = (item: Item) => item.moveOut.status !== "todo";

export interface RoomInfo {
  name: string;
  items: Item[];
  done: number;
}
export function roomsOf(inspection: Inspection): RoomInfo[] {
  const names = [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])];
  return names
    .map((name) => {
      const items = inspection.items.filter((i) => i.room === name).sort((a, b) => a.number - b.number);
      return { name, items, done: items.filter(isDone).length };
    })
    .filter((r) => r.items.length > 0);
}

/** The next room with something left to do, walking on from this one and then round again. */
export function nextRoom(rooms: RoomInfo[], from = ""): RoomInfo | null {
  const at = rooms.findIndex((r) => r.name === from);
  return [...rooms.slice(at + 1), ...rooms.slice(0, Math.max(0, at))].find((r) => r.done < r.items.length) ?? null;
}

export interface Step {
  label: string;
  path: string;
}
/** Where "Next" goes, and what it says. */
export function stepAfter(inspection: Inspection, rooms: RoomInfo[], room: RoomInfo, index: number): Step {
  const following = room.items[index + 1];
  if (following) return { label: "Next", path: paths.item(inspection.id, following) };
  const left = room.items.filter((i, n) => n !== index && !isDone(i)).length;
  if (left > 0) return { label: `${left} left in this room`, path: paths.room(inspection.id, room.name, "list") };
  return stepAfterRoom(inspection, rooms, room.name);
}
export function stepAfterRoom(inspection: Inspection, rooms: RoomInfo[], room: string): Step {
  const next = nextRoom(rooms, room);
  if (next) return { label: `Next room: ${next.name}`, path: paths.room(inspection.id, next.name) };
  return { label: "Before you leave", path: paths.leave(inspection.id) };
}

export const leaveCount = (inspection: Inspection) => beforeYouLeave(inspection.items).length;
