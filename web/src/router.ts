import { useSyncExternalStore } from "react";

/** A small router. Paths: /  /insights  /i/:id  /i/:id/map/:item  /i/:id/photos  /i/:id/items/:item  /i/:id/record  /i/:id/walk  /i/:id/walk/:room  /i/:id/review  /i/:id/review/:item  /i/:id/fix  /i/:id/report  /accuracy */
const subscribe = (fn: () => void) => {
  addEventListener("popstate", fn);
  return () => removeEventListener("popstate", fn);
};

export function go(path: string, opts: { replace?: boolean; keepScroll?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  if (!opts.keepScroll) scrollTo(0, 0);
}

/** One item on What changed. The address names it, so a reload or a shared link opens the same one. */
export const reviewPath = (id: string, itemId = "") => `/i/${id}/review${itemId && `/${itemId}`}`;

/** A cut-off link can end in half a letter, such as %E2, which can't be read. That part stays as it was typed. */
const read = (part: string) => {
  try { return decodeURIComponent(part); } catch { return part; }
};
export const isBroken = (path: string) => path.split("/").some((part) => { try { decodeURIComponent(part); return false; } catch { return true; } });

export function usePath(): string[] {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  return path.split("/").filter(Boolean).map(read);
}
