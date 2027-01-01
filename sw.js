// Поднимайте версию, если меняете список файлов ниже.
var CACHE = "batumi-v1";
var TILES = "batumi-map";
var TILE_LIMIT = 1500;
var FILES = [
  "./", "index.html", "style.css", "routes.js", "app.js", "manifest.webmanifest",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png",
  "https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl.css",
  "https://unpkg.com/maplibre-gl@5.24.2/dist/maplibre-gl.js"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

// Удаляем только свои старые кеши (включая кеш прежнего сайта): на домене могут быть другие проекты.
self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) {
        return /^(bodr-|batumi-v)/.test(k) && k !== CACHE;
      }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function store(cacheName, req, res) {
  if (!res || !res.ok) return res;
  var copy = res.clone();
  caches.open(cacheName).then(function (c) {
    c.put(req, copy).then(function () {
      if (cacheName !== TILES) return;
      c.keys().then(function (keys) {
        keys.slice(0, Math.max(0, keys.length - TILE_LIMIT)).forEach(function (k) { c.delete(k); });
      });
    });
  });
  return res;
}

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  var isMap = url.hostname === "tiles.openfreemap.org";
  // Куски карты не меняются: берём из кеша, чтобы уже просмотренное работало без сети.
  if (isMap && /\.(pbf|png)$/.test(url.pathname)) {
    e.respondWith(caches.match(req).then(function (hit) {
      return hit || fetch(req).then(function (res) { return store(TILES, req, res); });
    }));
    return;
  }
  if (!isMap && url.origin !== location.origin && url.hostname !== "unpkg.com") return;
  // Остальное: сначала сеть, чтобы правки появлялись сразу; без сети — кеш.
  e.respondWith(
    fetch(req).then(function (res) { return store(isMap ? TILES : CACHE, req, res); })
      .catch(function () { return caches.match(req, { ignoreSearch: true }); })
  );
});
