/*
 * Keeps the app itself, and the photos of open inspections, on this phone, so both open with no signal.
 * It never touches /api. Ratings and notes are looked after by the page, in its own storage.
 */
const SHELL = "handover-shell-v1";
const PHOTOS = "handover-photos-v1";
const PAGE = "/"; // every screen is the same page
const PATIENCE = 4000; // how long to wait for a weak signal before opening the copy on the phone

self.addEventListener("install", (event) => {
  event.waitUntil(
    fetch(PAGE, { cache: "no-store" })
      .then(keepPage)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith("handover-") && name !== SHELL && name !== PHOTOS) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;
  if (url.pathname.startsWith("/photos/")) return event.respondWith(keptOr(PHOTOS, request, false));
  if (url.pathname.startsWith("/assets/")) return event.respondWith(keptOr(SHELL, request, true));
  if (request.mode === "navigate") return openPage(event);
  if (/^\/(manifest\.webmanifest|icon[\w.-]*|apple-touch-icon\.png)$/.test(url.pathname)) event.respondWith(freshOr(request));
});

/** The server's page first, always. The copy is only for no signal, or a signal too weak to answer. */
function openPage(event) {
  const fresh = fetch(event.request);
  let usedCopy = false;
  event.respondWith(
    (async () => {
      const copy = await (await caches.open(SHELL)).match(PAGE);
      if (!copy) return fresh;
      const tooSlow = new Promise((done) => setTimeout(done, PATIENCE, null));
      const answer = await Promise.race([fresh.catch(() => null), tooSlow]);
      if (answer && answer.status < 500) return answer;
      usedCopy = true;
      return copy;
    })(),
  );
  const copyForLater = fresh.then((res) => res.clone());
  event.waitUntil(
    copyForLater
      .then(keepPage)
      .then((isNew) => {
        // The answer came after the copy was opened, and it is a newer version. Tell the page so it can switch.
        if (isNew && usedCopy) return self.clients.matchAll({ type: "window" }).then((all) => all.forEach((c) => c.postMessage("new version")));
      })
      .catch(() => {}),
  );
}

/** Stores the page only after everything it needs is stored, so the copy can never be half an update. */
async function keepPage(res) {
  if (!res.ok || !(res.headers.get("content-type") || "").includes("text/html")) return false;
  const html = await res.text();
  const needs = assetsIn(html);
  if (!html.includes('id="root"') || needs.length === 0) return false; // a Wi-Fi login page, not this app
  const cache = await caches.open(SHELL);
  const had = await (await cache.match(PAGE))?.text();
  if (had === html) return false;
  for (const path of needs) if (!(await cache.match(path))) await cache.add(path);
  await cache.put(PAGE, new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } }));
  return had !== undefined;
}
const assetsIn = (html) => [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);

/** For files whose name changes when their contents do, so a kept copy is never out of date. */
async function keptOr(name, request, keep) {
  const cache = await caches.open(name);
  const copy = await cache.match(request.url);
  if (copy) return copy;
  const res = await fetch(request);
  if (keep && res.ok) await cache.put(request.url, res.clone());
  return res;
}

async function freshOr(request) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(request.url, res.clone());
    return res;
  } catch {
    return (await cache.match(request.url)) || Response.error();
  }
}

self.addEventListener("message", (event) => {
  const { keepPhotos, inUse } = event.data || {};
  if (keepPhotos) event.waitUntil(keepOnly(PHOTOS, keepPhotos));
  if (inUse) event.waitUntil(tidyShell(inUse));
});

/** Fetches what is missing and drops what no open inspection uses. */
async function keepOnly(name, paths) {
  const cache = await caches.open(name);
  const wanted = new Set(paths);
  for (const request of await cache.keys()) if (!wanted.has(new URL(request.url).pathname)) await cache.delete(request);
  for (const path of wanted) if (!(await cache.match(path))) await cache.add(path).catch(() => {});
}

/** Keeps the files the open page is using, such as fonts, and drops the ones left from older versions. */
async function tidyShell(inUse) {
  const cache = await caches.open(SHELL);
  const page = await (await cache.match(PAGE))?.text();
  if (!page) return;
  const wanted = new Set([...assetsIn(page), ...inUse]);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith("/assets/") && !wanted.has(pathname)) await cache.delete(request);
  }
  for (const path of inUse) if (!(await cache.match(path))) await cache.add(path).catch(() => {});
}
