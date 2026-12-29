import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Inspection } from "../../../shared/types.ts";
import type { Queue } from "./outbox.ts";

/** What this phone keeps, so a crash, a reload or a dead spot loses nothing. */
export interface KeptInspection {
  inspection: Inspection;
  openedAt: string;
}
/** Bytes rather than a Blob: some phones lose Blobs kept this way. */
export interface KeptPhoto {
  bytes: ArrayBuffer;
  type: string;
}
interface Shape extends DBSchema {
  inspections: { key: string; value: KeptInspection };
  queue: { key: string; value: Queue };
  photos: { key: string; value: KeptPhoto };
  /** Half-finished work that isn't a change yet: spoken words, and the last "same as move-in" for undo. */
  extras: { key: string; value: unknown };
}

let opening: Promise<IDBPDatabase<Shape>> | null = null;
export function db() {
  opening ??= openDB<Shape>("handover", 1, {
    upgrade(d) {
      d.createObjectStore("inspections");
      d.createObjectStore("queue");
      d.createObjectStore("photos");
      d.createObjectStore("extras");
    },
  }).catch((e) => {
    opening = null;
    throw e;
  });
  return opening;
}

export const getExtra = async <T>(key: string) => (await db().then((d) => d.get("extras", key)).catch(() => undefined)) as T | undefined;
export const setExtra = async (key: string, value: unknown) => {
  const d = await db();
  await (value === null ? d.delete("extras", key) : d.put("extras", value, key));
};
export const extraKeys = async (prefix: string) => (await db().then((d) => d.getAllKeys("extras")).catch(() => [])).filter((k) => k.startsWith(prefix));
