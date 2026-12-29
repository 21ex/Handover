import { keepPhotosForLater, start } from "./local.ts";

/** Runs once when the app opens: sends anything left from last time, and lets the app open with no signal. */
export function install() {
  void start();
  link("manifest", "/manifest.webmanifest");
  link("icon", "/icon.svg");
  link("apple-touch-icon", "/apple-touch-icon.png");
  // While developing, a kept copy of the app would only get in the way. Plain http pages don't have this at all.
  if (!import.meta.env.PROD || !navigator.serviceWorker) return;

  addEventListener("load", async () => {
    await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => null);
    await navigator.serviceWorker.ready;
    keepPhotosForLater();
    setTimeout(tellInUse, 2000);
  });
  navigator.serviceWorker.addEventListener("message", (e) => {
    if (e.data !== "new version") return;
    // Everything entered is already in this phone's storage, so moving to the new version at the next screen loses nothing.
    addEventListener("popstate", () => location.reload(), { once: true });
  });
}

function tellInUse() {
  const files = performance.getEntriesByType("resource").map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith("/assets/"));
  navigator.serviceWorker.controller?.postMessage({ inUse: files.map((u) => u.pathname) });
}

function link(rel: string, href: string) {
  if (document.querySelector(`link[rel="${rel}"]`)) return;
  document.head.append(Object.assign(document.createElement("link"), { rel, href }));
}
