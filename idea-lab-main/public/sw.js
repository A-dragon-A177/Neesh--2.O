// Keeps an offline page and the built files on the device.
// Pages and account data always come from the network, so nobody sees old or private data from a cache.
const CACHE = "neesh-v1";
const OFFLINE = "/offline.html";
const MAX_FILES = 150;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll([OFFLINE, "/neesh-ai-icon.png"]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function builtFile(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  // A missing file is answered with index.html, which must never be saved as a script or style.
  const type = response.headers.get("content-type") || "";
  if (response.ok && !type.includes("text/html")) {
    await cache.put(request, response.clone());
    const files = (await cache.keys()).filter((r) => new URL(r.url).pathname.startsWith("/assets/"));
    await Promise.all(files.slice(0, Math.max(0, files.length - MAX_FILES)).map((r) => cache.delete(r)));
  }
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE)));
  } else if (url.pathname.startsWith("/assets/")) {
    // Built files have a hash in their name, so a saved copy is never out of date.
    event.respondWith(builtFile(request));
  } else if (url.pathname === "/neesh-ai-icon.png") {
    event.respondWith(fetch(request).catch(() => caches.match(request)));
  }
});
