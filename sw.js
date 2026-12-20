/* VANTIQ 5.7 service worker: network-first app shell, cache-first versioned assets. */
const CACHE = "vantiq-5.7-shell-5.7.0";
const APP_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./market-engine.js"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(APP_SHELL);
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("vantiq-") && key !== CACHE).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Always try the network for navigation so deployed HTML updates are not trapped in cache.
  if (request.mode === "navigate" || url.pathname.endsWith("/index.html")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response && response.ok) await cache.put("./index.html", response.clone());
        return response;
      } catch (_) {
        return (await cache.match(request)) || (await cache.match("./index.html")) || Response.error();
      }
    })());
    return;
  }

  // Versioned local assets are cache-first with background refresh.
  const cachePromise = caches.open(CACHE);
  const networkPromise = cachePromise.then((cache) => fetch(request).then(async (response) => {
    if (response && response.ok) await cache.put(request, response.clone());
    return response;
  })).catch(() => null);
  event.waitUntil(networkPromise);
  event.respondWith((async () => {
    const cache = await cachePromise;
    const cached = await cache.match(request);
    return cached || (await networkPromise) || Response.error();
  })());
});
