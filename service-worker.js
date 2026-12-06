const CACHE_NAME = "finize-v118-r56";
const CACHE_PREFIX = "finize-";

const CRITICAL_SHELL = [
  "./index.html",
  "./manifest.json"
];

const OPTIONAL_SHELL = [
  "./dashboard-house.webp",
  "./finize-logo.webp",
  "./finize-mobile-brand.webp",
  "./fonts/InterVariable.woff2",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  ...["app", "auth", "firestore"].map(module => "https://www.gstatic.com/firebasejs/11.10.0/firebase-" + module + ".js")
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async cache => {
      await cache.addAll(CRITICAL_SHELL);
      for (const shell of ["./index.html"]) {
        const response = await cache.match(shell);
        if (!response?.ok || !isCurrentShellHtml(await response.text())) {
          await caches.delete(CACHE_NAME);
          throw new Error("Finize offline shell heeft een andere assetversie.");
        }
      }
      await Promise.allSettled(OPTIONAL_SHELL.map(asset => cache.add(asset)));
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map(key => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isCurrentShellHtml(html) {
  return html.includes('<meta name="finize-inline-release" content="118-r56">');
}

async function cacheNavigationShell(response) {
  if (!response.ok) return;
  const html = await response.clone().text();
  // A failed/incomplete next release must not replace the working offline shell.
  if (!isCurrentShellHtml(html)) return;
  const cache = await caches.open(CACHE_NAME);
  await cache.put("./index.html", response.clone());
}

self.addEventListener("fetch", event => {
  if (event.request.method !== "GET") return;

  if (event.request.mode === "navigate") {
    const network = fetch(event.request);
    event.waitUntil(network.then(cacheNavigationShell).catch(() => {}));
    event.respondWith(network.catch(() => caches.match("./index.html", {cacheName:CACHE_NAME})));
    return;
  }

  event.respondWith(
    caches.match(event.request, {cacheName:CACHE_NAME}).then(cached => {
      return cached || fetch(event.request);
    })
  );
});
