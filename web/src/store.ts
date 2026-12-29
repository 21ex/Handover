import { useEffect, useState } from "react";
import type { Health, Inspection, Item, Label, RoomDraft, Trade, When } from "../../shared/types.ts";

/**
 * Everything the screens need to read and change an inspection.
 * Screens call these functions and never use fetch themselves.
 */
async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(`/api${path}`, {
    method,
    headers: body && !isForm ? { "content-type": "application/json" } : undefined,
    body: isForm ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const problem = await res.json().catch(() => null);
    throw new Error(problem?.error ?? "Something went wrong. Try again.");
  }
  return res.json() as Promise<T>;
}

export type MoveOutEdit = Partial<Pick<Item["moveOut"], "rating" | "note" | "status" | "notCheckedReason" | "via">>;
export type NewItem = { room: string; name: string; ageAtMoveIn: string; rating: number | null; note: string };

const cache = new Map<string, Inspection>();
const listeners = new Set<() => void>();
function put(i: Inspection) {
  const had = cache.get(i.id);
  if (had && had.updatedAt > i.updatedAt) return i;
  cache.set(i.id, i);
  listeners.forEach((fn) => fn());
  return i;
}
const at = (id: string) => `/inspections/${id}`;
const item = (id: string, itemId: string) => `${at(id)}/items/${itemId}`;

export const actions = {
  health: () => call<Health>("GET", "/health"),
  list: () => call<Inspection[]>("GET", "/inspections"),
  importFile: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return put(await call<Inspection>("POST", "/inspections/import", form));
  },
  remove: (id: string) => call<{ ok: true }>("DELETE", at(id)),
  saveMoveOut: async (id: string, itemId: string, edit: MoveOutEdit) => put(await call<Inspection>("PATCH", `${item(id, itemId)}/move-out`, edit)),
  addItem: async (id: string, entry: NewItem) => put(await call<Inspection>("POST", `${at(id)}/items`, entry)),
  addPhoto: async (id: string, itemId: string, when: When, photo: { blob: Blob; width: number; height: number }) => {
    const form = new FormData();
    form.append("photo", photo.blob, "photo.jpg");
    form.append("width", String(photo.width));
    form.append("height", String(photo.height));
    return put(await call<Inspection>("POST", `${item(id, itemId)}/photos/${when}`, form));
  },
  removePhoto: async (id: string, itemId: string, photoId: string) => put(await call<Inspection>("DELETE", `${item(id, itemId)}/photos/${photoId}`)),
  /** Ask again. The server already asks by itself after each save. */
  suggest: async (id: string, itemId: string) => put(await call<Inspection>("POST", `${item(id, itemId)}/suggest`)),
  checkPhotos: async (id: string, itemId: string) => put(await call<Inspection>("POST", `${item(id, itemId)}/check-photos`)),
  /** Turn spoken or typed room notes into entries to approve. Saves nothing. */
  draftRoom: (id: string, room: string, transcript: string) => call<RoomDraft>("POST", `${at(id)}/draft-room`, { room, transcript }),
  decide: async (id: string, itemId: string, label: Label | null, note = "") => put(await call<Inspection>("PUT", `${item(id, itemId)}/decision`, { label, note })),
  undecide: async (id: string, itemId: string) => put(await call<Inspection>("DELETE", `${item(id, itemId)}/decision`)),
  setTrade: async (id: string, itemId: string, trade: Trade) => put(await call<Inspection>("PUT", `${item(id, itemId)}/trade`, { trade })),
  finish: async (id: string, finished: boolean) => put(await call<Inspection>("PUT", `${at(id)}/finished`, { finished })),
};

/** Live copy of one inspection. The desk sees what the phone enters, as it happens. */
export function useInspection(id: string): { inspection: Inspection | null; error: string } {
  const [, redraw] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    const fn = () => redraw((n) => n + 1);
    listeners.add(fn);
    const load = () => call<Inspection>("GET", at(id)).then(put).then(() => setError(""), (e: Error) => setError(e.message));
    load();
    const events = new EventSource(`/api${at(id)}/events`);
    events.onmessage = load;
    return () => {
      listeners.delete(fn);
      events.close();
    };
  }, [id]);
  return { inspection: cache.get(id) ?? null, error };
}

/** Shrinks a photo and redraws it, which also drops the hidden location and camera details. */
export async function shrinkPhoto(file: Blob, longest = 1600): Promise<{ blob: Blob; width: number; height: number }> {
  const image = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, longest / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((ok, fail) => canvas.toBlob((b) => (b ? ok(b) : fail(new Error("This photo couldn’t be read."))), "image/jpeg", 0.86));
  return { blob, width: canvas.width, height: canvas.height };
}
