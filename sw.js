const scope = self.registration.scope;
const prefix = "sb-shell-" + scope + "-";
const cacheName = prefix + "1.0.0";
const urls = new Set(
  "180.png 192.png 32.png 512.png app.js app.webmanifest archive.js camera.js index.html insights.js intimacy.js model.js photo-copy.js reorder.js security.js storage.js style.css vault.js"
    .split(" ")
    .map((path) => new URL(path, scope).href),
);
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cacheName)
      .then((cache) =>
        cache.addAll(
          [...urls].map((url) => new Request(url, { cache: "reload" })),
        ),
      ),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  url.search = "";
  url.hash = "";
  const key = url.href === scope ? scope + "index.html" : url.href;
  if (urls.has(key))
    event.respondWith(
      caches
        .open(cacheName)
        .then(async (cache) => (await cache.match(key)) || fetch(key)),
    );
});
