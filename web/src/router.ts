import { useSyncExternalStore } from "react";

/** A small router. Paths: /  /i/:id  /i/:id/walk  /i/:id/walk/:room  /i/:id/review  /i/:id/fix  /i/:id/report  /accuracy */
const subscribe = (fn: () => void) => {
  addEventListener("popstate", fn);
  return () => removeEventListener("popstate", fn);
};

export function go(path: string, opts: { replace?: boolean } = {}) {
  if (opts.replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  dispatchEvent(new PopStateEvent("popstate"));
  scrollTo(0, 0);
}

export function usePath(): string[] {
  const path = useSyncExternalStore(subscribe, () => location.pathname);
  return path.split("/").filter(Boolean).map(decodeURIComponent);
}
