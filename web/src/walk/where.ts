import { useSyncExternalStore } from "react";
import { beforeYouLeave, changeOf } from "../../../shared/compare.ts";
import type { Inspection, Item } from "../../../shared/types.ts";
import type { BuildingRoom } from "../art/index.tsx";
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
  home: (id: string) => `/i/${id}/walk`,
  leave: (id: string) => `/i/${id}/walk?view=leave`,
  refused: (id: string) => `/i/${id}/walk?view=refused`,
  changed: (id: string) => `/i/${id}/review`,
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
/** A note or a photo, but no answer yet. */
export const isStarted = (item: Item) => !isDone(item) && (item.moveOut.note.trim() !== "" || item.moveOut.photos.length > 0);

/** It got worse and nothing shows how yet, so the photo is the next thing to do. A person can still skip it. */
export const wantsPhoto = (item: Item) => changeOf(item) === "worse" && item.moveOut.photos.length === 0;

export interface RoomInfo {
  name: string;
  items: Item[];
  done: number;
}
export const isLit = (r: RoomInfo) => r.done === r.items.length;

export function roomsOf(inspection: Inspection): RoomInfo[] {
  const names = [...new Set([...inspection.rooms, ...inspection.items.map((i) => i.room)])];
  return names
    .map((name) => {
      const items = inspection.items.filter((i) => i.room === name).sort((a, b) => a.number - b.number);
      return { name, items, done: items.filter(isDone).length };
    })
    .filter((r) => r.items.length > 0);
}
export const forBuilding = (rooms: RoomInfo[]): BuildingRoom[] => rooms.map((r) => ({ name: r.name, lit: isLit(r), done: r.done, total: r.items.length }));

/** The next room with something left to do, walking on from this one and then round again. */
export function nextRoom(rooms: RoomInfo[], from = ""): RoomInfo | null {
  const at = rooms.findIndex((r) => r.name === from);
  return [...rooms.slice(at + 1), ...rooms.slice(0, Math.max(0, at))].find((r) => !isLit(r)) ?? null;
}

export interface Step {
  label: string;
  path: string;
}
/** Where "Next" goes: the next item without an answer, round again to any that were skipped, and then back to the building. */
export function stepAfter(id: string, room: RoomInfo, item: Item, answered = isDone(item)): Step {
  const at = room.items.indexOf(item);
  const next = [...room.items.slice(at + 1), ...room.items.slice(0, at)].find((i) => !isDone(i));
  if (next) return { label: "Next", path: paths.item(id, next) };
  return answered ? { label: "Done", path: paths.home(id) } : { label: "Next", path: paths.room(id, room.name) };
}

export const leaveCount = (inspection: Inspection) => beforeYouLeave(inspection.items).length;
