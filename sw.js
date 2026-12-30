// Panel działa bez zasięgu: najpierw sieć (świeża wersja), po 2,5 s lub błędzie kopia z pamięci.
const CACHE = "zdrowie-v1";
const SHELL = ["./", "styles.css", "data.js", "sync.js", "app.js", "manifest.webmanifest", "zdrowie.md", "assets/icon-180.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("zdrowie-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  const page = request.mode === "navigate" && !url.pathname.endsWith(".md");
  const key = page ? new URL("./", self.registration.scope).href : request;
  const fromNetwork = fetch(request).then(async (response) => {
    if (response.ok) await (await caches.open(CACHE)).put(key, response.clone());
    return response;
  });
  event.waitUntil(fromNetwork.catch(() => {}));

  event.respondWith((async () => {
    const cached = await caches.match(key);
    if (!cached) return fromNetwork;
    // Zdjęcia się nie zmieniają, więc od razu z pamięci
    if (request.destination === "image") return cached;
    const timeout = new Promise((resolve) => setTimeout(resolve, 2500, cached));
    return Promise.race([fromNetwork.catch(() => cached), timeout]);
  })());
});
