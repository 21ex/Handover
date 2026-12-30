import { useSyncExternalStore } from "react";

/** A small router. Paths: /  /i/:id  /i/:id/walk  /i/:id/walk/:room  /i/:id/review  /i/:id/fix  /i/:id/report  /accuracy */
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

export function usePath(): string[] {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  return path.split("/").filter(Boolean).map(decodeURIComponent);
}
