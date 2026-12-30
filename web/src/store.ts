import { useEffect, useState, useSyncExternalStore } from "react";
import type { RoomPlan } from "../../shared/byhand.ts";
import type { Box, FloorPlan, Health, Inspection, PlacedRoom, PlanRead, Item, Label, PhotoOrigin, RoomDraft, Trade, When } from "../../shared/types.ts";
import * as local from "./walk/local.ts";
import { shrinkPhoto } from "./walk/shrink.ts";
import { hasSignal, NoSignal, onSignal, request as call } from "./walk/request.ts";

/**
 * Everything the screens need to read and change an inspection.
 * Screens call these functions and never use fetch themselves.
 *
 * Ratings, notes, photos and added items go through the list kept on this device (walk/local.ts), so they survive a
 * reload and a dead spot. On the desk the promise waits for the server's answer. With no signal it comes back at once.
 */
export type MoveOutEdit = Partial<Pick<Item["moveOut"], "rating" | "note" | "status" | "notCheckedReason" | "via">>;
/** Only for an apartment entered by hand, until the move-out starts. */
export type MoveInEdit = Partial<Pick<Item, "name" | "ageAtMoveIn"> & Pick<Item["moveIn"], "rating" | "note">>;
export type Details = Pick<Inspection, "unit" | "building" | "moveInDate" | "moveOutDate">;
export type NewItem = { room: string; name: string; ageAtMoveIn: string; rating: number | null; note: string };

export { shrinkPhoto } from "./walk/shrink.ts";
/** Several photos for one place. One that fails never stops the rest, and the error names each one and why. */
export async function addPhotos(id: string, itemId: string, when: When, files: Iterable<File>) {
  const all = [...files], failed: string[] = [];
  for (const file of all) {
    try { await actions.addPhoto(id, itemId, when, await shrinkPhoto(file)); } catch (e) { failed.push(`${file.name}: ${(e as Error).message}`); }
  }
  if (failed.length) throw new Error(all.length > 1 ? `${all.length - failed.length} of ${all.length} saved. Not saved: ${failed.join(" ")}` : failed[0]);
}
/** Where to load a photo from. Also works for one that is still waiting to be sent. */
export const photoUrl = local.photoUrl;

const at = (id: string) => `/inspections/${id}`;
const item = (id: string, itemId: string) => `${at(id)}/items/${local.currentId(itemId)}`;
const put = local.put;
/** AI answers can take a while. */
const SLOW = { seconds: 180 };

/** The real sizes of rooms, and what they are shown in. */
type Measures = Pick<Inspection, "sizes" | "units">;

export const actions = {
  health: () => call<Health>("GET", "/health"),
  /** With no signal this lists the inspections kept on this device. */
  list: () =>
    call<Inspection[]>("GET", "/inspections").catch(async (e: Error) => {
      await local.start();
      if (e instanceof NoSignal && local.kept().length) return local.kept();
      throw e;
    }),
  importFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return put(await call<Inspection>("POST", "/inspections/import", form, { seconds: 60 }));
  },
  loadSample: async () => put(await call<Inspection>("POST", "/inspections/sample", undefined, { seconds: 60 })),
  /** An apartment typed in here. `changeId` makes a second try safe when the first answer never came back. */
  create: async (apartment: Details & { rooms: RoomPlan[] }, changeId: string) => put(await call<Inspection>("POST", "/inspections", apartment, { changeId })),
  saveDetails: async (id: string, details: Details) => put(await call<Inspection>("PUT", `${at(id)}/details`, details)),
  removeItem: async (id: string, itemId: string) => {
    await local.sendFirst(id, { photos: true });
    return put(await call<Inspection>("DELETE", item(id, itemId)));
  },
  remove: async (id: string) => {
    const done = await call<{ ok: true }>("DELETE", at(id));
    await local.forget(id);
    return done;
  },
  saveMoveOut: (id: string, itemId: string, edit: MoveOutEdit) => local.answered(id, local.enter.moveOut(id, itemId, edit)),
  addItem: (id: string, entry: NewItem) => local.answered(id, local.enter.item(id, entry).key),
  addPhoto: (id: string, itemId: string, when: When, photo: { blob: Blob; width: number; height: number; origin?: PhotoOrigin }) =>
    local.answered(id, local.enter.photo(id, itemId, when, photo.blob, photo)),
  removePhoto: (id: string, itemId: string, photoId: string) => local.answered(id, local.enter.removePhoto(id, itemId, photoId)),
  /** Ask again. The server already asks by itself after each save. */
  suggest: async (id: string, itemId: string) => {
    await local.sendFirst(id);
    return put(await call<Inspection>("POST", `${item(id, itemId)}/suggest`, undefined, SLOW));
  },
  checkPhotos: async (id: string, itemId: string) => {
    await local.sendFirst(id, { photos: true });
    return put(await call<Inspection>("POST", `${item(id, itemId)}/check-photos`, undefined, SLOW));
  },
  /** Turn spoken or typed room notes into entries to approve. Saves nothing. */
  draftRoom: async (id: string, room: string, transcript: string) => {
    await local.sendFirst(id);
    return call<RoomDraft>("POST", `${at(id)}/draft-room`, { room, transcript }, SLOW);
  },
  decide: async (id: string, itemId: string, label: Label | null, note = "") => {
    await local.sendFirst(id);
    return put(await call<Inspection>("PUT", `${item(id, itemId)}/decision`, { label, note }));
  },
  undecide: async (id: string, itemId: string) => put(await call<Inspection>("DELETE", `${item(id, itemId)}/decision`)),
  setTrade: async (id: string, itemId: string, trade: Trade) => put(await call<Inspection>("PUT", `${item(id, itemId)}/trade`, { trade })),
  /** Where in its room the mark belongs. Null goes back to the item's own place. */
  setSpot: async (id: string, itemId: string, spot: { x: number; y: number } | null) => {
    await local.sendFirst(id);
    return put(await call<Inspection>("PUT", `${item(id, itemId)}/spot`, { spot }));
  },
  addFloorPlan: async (id: string, photo: { blob: Blob; width: number; height: number }) => {
    const form = new FormData();
    form.append("photo", photo.blob, "plan.jpg");
    form.append("width", String(photo.width));
    form.append("height", String(photo.height));
    return put(await call<Inspection>("POST", `${at(id)}/floor-plan`, form, { seconds: 60 }));
  },
  /** AI looks for the rooms. Saves nothing. */
  readFloorPlan: (id: string) => call<PlanRead>("POST", `${at(id)}/floor-plan/read`, undefined, SLOW),
  placeRooms: async (id: string, rooms: Record<string, Box>, more: Measures & Partial<Pick<FloorPlan, "wide" | "wideFrom">> = {}) => put(await call<Inspection>("PUT", `${at(id)}/floor-plan/rooms`, { rooms, ...more })),
  /** The floor from ready-made rooms. Null goes back to the drawing or the example. */
  arrange: async (id: string, layout: PlacedRoom[][] | null, more: Measures = {}) => put(await call<Inspection>("PUT", `${at(id)}/layout`, { layout, ...more })),
  removeFloorPlan: async (id: string) => put(await call<Inspection>("DELETE", `${at(id)}/floor-plan`)),
  finish: async (id: string, finished: boolean) => {
    await local.sendFirst(id, { photos: true });
    return put(await call<Inspection>("PUT", `${at(id)}/finished`, { finished }));
  },
};

/** The phone's way in: each call is on screen at once and never waits for the server. Refusals are kept and explained. */
export const { enter, saved, send, tryAgain, throwAway, currentId } = local;
export const useSaveState = () => useSyncExternalStore(local.subscribe, local.saveState);
export const useSignal = () => useSyncExternalStore(onSignal, hasSignal);

/** What this device already has of one inspection, without asking for it. */
export const useLoaded = (id: string) => useSyncExternalStore(local.subscribe, () => local.get(id));

/** Live copy of one inspection. The desk sees what the phone enters, as it happens. */
export function useInspection(id: string): { inspection: Inspection | null; error: string } {
  const inspection = useSyncExternalStore(local.subscribe, () => local.get(id));
  const [error, setError] = useState("");
  useEffect(() => {
    let open = true;
    let loading = false;
    let more = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let events: EventSource | null = null;

    const load = async () => {
      if (!open) return;
      if (loading) return void (more = true);
      loading = true;
      clearTimeout(timer);
      try {
        await local.start();
        const fresh = await call<Inspection>("GET", at(id));
        if (local.isSending()) local.whenSent(load);
        else if (open) put(fresh);
        setError("");
        listen();
      } catch (e) {
        const offline = e instanceof NoSignal;
        // With a copy on this device there is nothing wrong to report. The save status says there is no signal.
        setError(offline && local.get(id) ? "" : (e as Error).message);
        if (offline) timer = setTimeout(load, 5000);
      }
      loading = false;
      if (more) {
        more = false;
        void load();
      }
    };
    const listen = () => {
      if (!open || (events && events.readyState !== EventSource.CLOSED)) return;
      events?.close();
      let opened = false;
      events = new EventSource(`/api${at(id)}/events`);
      events.onmessage = () => void load();
      // It reconnects by itself, and anything that changed in between has to be fetched.
      events.onopen = () => {
        if (opened) void load();
        opened = true;
      };
      events.onerror = () => {
        if (events?.readyState === EventSource.CLOSED) timer = setTimeout(load, 5000);
      };
    };
    const back = () => {
      if (document.visibilityState === "visible" && navigator.onLine !== false) void load();
    };
    void load();
    addEventListener("online", back);
    document.addEventListener("visibilitychange", back);
    return () => {
      open = false;
      clearTimeout(timer);
      events?.close();
      removeEventListener("online", back);
      document.removeEventListener("visibilitychange", back);
    };
  }, [id]);
  return { inspection, error };
}
