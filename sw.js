// Service worker: guarda la app en el teléfono para que abra sin conexión.
// Cambiá VERSION cada vez que publiques una versión nueva de index.html.
const VERSION = 'extintores-v12';
const ARCHIVOS = ['./', './index.html', './manifest.json', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return; // el servidor de Google no se toca
  // Primero lo guardado (abre rápido y sin señal); en segundo plano busca la versión nueva.
  e.respondWith(caches.open(VERSION).then(async c => {
    const guardado = await c.match(req, { ignoreSearch: true });
    const red = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => guardado);
    return guardado || red;
  }));
});
