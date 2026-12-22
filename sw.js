/* Service hors connexion : garde une copie du CODE. Ne touche jamais aux données (IndexedDB). */
importScripts("version.js");
const PREFIXE = "pp-mini-code-";
const CACHE = PREFIXE + self.PP_VERSION.app;
const FICHIERS = ["./", "index.html", "version.js", "metier.js", "stockage.js", "interface.js", "style.css", "manifest.webmanifest", "icone-192.png", "icone-512.png"];
self.addEventListener("install", e => e.waitUntil(
  caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: "reload" }))))));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(l => Promise.all(l.filter(n => n.startsWith(PREFIXE) && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "activer") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c =>
    (await c.match(e.request.mode === "navigate" ? "index.html" : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
