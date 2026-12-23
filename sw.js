/* Service hors connexion : garde une copie du CODE. Ne touche jamais aux données (IndexedDB).
   Chaque fichier est vérifié : une publication incomplète ou mélangée n'est pas installée. */
importScripts("version.js");
const PREFIXE = "pp-mini-code-", CACHE = PREFIXE + self.PP_VERSION.app + "-" + self.PP_VERSION.code;
async function installer() {
  const c = await caches.open(CACHE);
  try {
    await Promise.all(Object.entries(self.PP_VERSION.fichiers).map(async ([f, attendu]) => {
      const r = await fetch(new Request(f, { cache: "reload" })); if (!r.ok) throw new Error("Fichier absent : " + f);
      const b = await crypto.subtle.digest("SHA-256", await r.clone().arrayBuffer()), h = [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
      if (h !== attendu) throw new Error("Fichier d'une autre version : " + f); await c.put(f, r);
    }));
    const v = await fetch(new Request("version.js", { cache: "reload" })), t = await v.clone().text(); if (!v.ok || !t.includes('code: "' + self.PP_VERSION.code + '"')) throw new Error("version.js"); await c.put("version.js", v);
  } catch (e) { await caches.delete(CACHE); throw e; }
}
self.addEventListener("install", e => e.waitUntil(installer()));
self.addEventListener("activate", e => e.waitUntil(
  caches.keys().then(l => Promise.all(l.filter(n => n.startsWith(PREFIXE) && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim())));
self.addEventListener("message", e => { if (e.data === "activer") self.skipWaiting(); });
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c =>
    (await c.match(e.request.mode === "navigate" ? "index.html" : e.request, { ignoreSearch: true })) || fetch(e.request)));
});
