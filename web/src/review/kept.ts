import type { Item } from "../../../shared/types.ts";

/* Reasons someone has typed but not saved, and which labels were chosen here. Kept in this browser, so a reload loses neither. */

type Texts = Record<string, string>;
type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const memory = new Map<string, string>();
const inMemory: Box = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v), removeItem: (k) => void memory.delete(k) };

/** The browser's own storage, or this page's memory when the browser won't allow it. */
function storage(): Box {
  try {
    return globalThis.localStorage ?? inMemory;
  } catch {
    return inMemory;
  }
}

function read(box: Box, key: string): Texts {
  try {
    const value: unknown = JSON.parse(box.getItem(key) ?? "{}");
    return value && typeof value === "object" ? Object.fromEntries(Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string")) : {};
  } catch {
    return {};
  }
}

/** Reads first, so two tabs on the same inspection don't wipe each other's words. */
function change(box: Box, key: string, itemId: string, text: string | null) {
  const all = read(box, key);
  if (text === null) delete all[itemId];
  else all[itemId] = text;
  try {
    if (Object.keys(all).length) box.setItem(key, JSON.stringify(all));
    else box.removeItem(key);
  } catch {
    inMemory.setItem(key, JSON.stringify(all)); // the storage is full
  }
}

export function keep(inspectionId: string, box: Box = storage()) {
  const reasons = `handover-reasons:${inspectionId}`;
  const chosen = `handover-chosen:${inspectionId}`;
  return {
    /** Undefined when nothing is being written about this item. An empty text means someone emptied the box. */
    reason: (itemId: string): string | undefined => read(box, reasons)[itemId],
    write: (itemId: string, text: string | null) => change(box, reasons, itemId, text),
    /** The moment is the server's, so a label that someone else chose later isn't taken for this person's. */
    choseHere: (itemId: string, at: string | null) => change(box, chosen, itemId, at),
    isMine: (item: Item) => item.decision !== null && read(box, chosen)[item.id] === item.decision.at,
  };
}
export type Kept = ReturnType<typeof keep>;

/** The text in the reason box: what is being typed here first, and only then what the record says. */
export const reasonShown = (typed: string | undefined, saved: string | undefined) => typed ?? saved ?? "";
/** True when the box holds something the record doesn't have yet. */
export const isUnsaved = (typed: string | undefined, saved: string | undefined) => typed !== undefined && typed.trim() !== (saved ?? "").trim();
