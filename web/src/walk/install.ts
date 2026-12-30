import { keepPhotosForLater, start } from "./local.ts";

/** Runs once when the app opens: sends anything left from last time, and lets the app open with no signal. */
export function install() {
  void start();
  watchKeyboard();
  watchLetters();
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

/**
 * An iPhone lays its keyboard over the page without telling the page. This says how tall it is, so the buttons at the bottom move above it.
 * Other phones make the page shorter by themselves, and then this stays 0.
 */
function watchKeyboard() {
  const view = window.visualViewport;
  if (!view) return;
  const root = document.documentElement;
  let tallest = innerHeight, width = innerWidth;
  const look = () => {
    if (innerWidth !== width) [tallest, width] = [0, innerWidth];
    tallest = Math.max(tallest, innerHeight);
    const covered = view.scale > 1.05 ? 0 : innerHeight - view.height - view.offsetTop;
    root.style.setProperty("--keys", `${covered > 100 ? Math.round(covered) : 0}px`);
    // With a keyboard up, a small phone only has room for what is being typed and the way on.
    root.toggleAttribute("data-typing", covered > 100 || (tallest - innerHeight > 150 && Boolean(document.activeElement?.matches("textarea, input"))));
  };
  view.addEventListener("resize", look);
  view.addEventListener("scroll", look);
  addEventListener("focusin", look);
}

/** Marks the page when the person's phone makes letters so large that things no longer fit beside each other. */
function watchLetters() {
  const probe = Object.assign(document.createElement("span"), { textContent: "M", ariaHidden: "true" });
  probe.style.cssText = "position:absolute;visibility:hidden;font:1rem/1 sans-serif;pointer-events:none";
  document.body.append(probe);
  const look = () => document.documentElement.toggleAttribute("data-big", probe.offsetHeight > 21 && innerWidth / probe.offsetHeight < 19);
  new ResizeObserver(look).observe(probe);
  addEventListener("resize", look);
  look();
}

function tellInUse() {
  const files = performance.getEntriesByType("resource").map((r) => new URL(r.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith("/assets/"));
  navigator.serviceWorker.controller?.postMessage({ inUse: files.map((u) => u.pathname) });
}

function link(rel: string, href: string) {
  if (document.querySelector(`link[rel="${rel}"]`)) return;
  document.head.append(Object.assign(document.createElement("link"), { rel, href }));
}
