// Service worker: la app funciona sin conexión con los últimos precios descargados.
const CACHE = "panoja-v60";
const APP = ["./", "index.html", "styles.css", "iconos.js", "nucleo.js", "cosmos.js", "isla.js", "puerto.js", "vivo.js", "entender.js", "pestanas.js", "universo.js", "realidad.js", "parte.js", "app.js", "manifest.webmanifest", "img/interrogatorio.webp", "img/mariscal-gloria.webp", "img/mariscal-gloria-cara.webp", "img/mariscal-serio.webp", "img/mariscal-serio-cara.webp", "img/mariscal-furia.webp", "img/mariscal-furia-cara.webp", "icons/icon-192.png", "icons/apple-touch-icon.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(APP.map((u) => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Red primero (para tener siempre lo último); si no hay conexión, lo guardado.
self.addEventListener("fetch", (e) => {
  if (e.request.url.endsWith(".mp4")) return; // los vídeos van por trozos: que los gestione el navegador
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // "no-cache": pregunta siempre al servidor si hay versión nueva (GitHub Pages cachea 10 min)
    fetch(e.request, { cache: "no-cache" })
      .then((r) => {
        if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copia)); }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});

// Avisos que manda la Action diaria
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "Dinero", {
    body: d.body || "", icon: "icons/icon-192.png?v=2", badge: "icons/icon-192.png?v=2", tag: d.tag, data: { url: d.url || "./" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    for (const w of ws) if (w.url.startsWith(self.registration.scope)) { w.focus(); if ("navigate" in w) w.navigate(url); return; }
    return clients.openWindow(url);
  }));
});
