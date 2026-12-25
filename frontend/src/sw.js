/*
 * Offline support. The build fills in the file list, so every release gets a
 * new worker and a fresh cache.
 *
 * - App files come from the cache first: their names change with their content.
 * - Pages and data come from the network first, with the last copy as a fallback.
 * - Changes are never queued. Offline, they fail with a clear message.
 */
const FILES = self.__FILES__;
const SHELL = "fitplan-shell-__VERSION__";
const DATA = "fitplan-data";
const KEEP = /^\/api\/(me|catalog|week|activities|suggestions|progress|diary|entries\/\d+|coach)$/;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(["/", ...FILES])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) => Promise.all(names.filter((n) => n.startsWith("fitplan-shell-") && n !== SHELL).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

async function data(request) {
  const cache = await caches.open(DATA);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return (
      (await cache.match(request)) ??
      Response.json({ detail: "You're offline, and this page hasn't been saved on this device yet." }, { status: 503 })
    );
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/")) {
    if (KEEP.test(url.pathname)) event.respondWith(data(request));
  } else if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/")));
  } else {
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
  }
});
