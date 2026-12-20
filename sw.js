/* Service worker B-TECH IA : l'application s'ouvre hors connexion ; la génération IA exige Internet. */
const V = "btech-v1";
const SHELL = ["/", "/index.html", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/vendor/docx.iife.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.pathname.startsWith("/api/")) return;       // l'API n'est jamais mise en cache
  if (u.origin !== location.origin && !u.hostname.endsWith("cdnjs.cloudflare.com")) return;
  if (r.mode === "navigate") {                                              // page : réseau d'abord, cache en secours
    e.respondWith(fetch(r).then(x => { caches.open(V).then(c => c.put("/index.html", x.clone())); return x; }).catch(() => caches.match("/index.html")));
    return;
  }
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(x => { if (x.ok) caches.open(V).then(c => c.put(r, x.clone())); return x; })));
});
