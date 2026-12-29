// La versión anterior de cash.godsplan.dev registraba un service worker aquí.
// Este archivo lo reemplaza y se borra solo, junto con su caché vieja,
// para que el calendario de pagos siempre cargue la versión más nueva.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll())
      .then((cs) => cs.forEach((c) => c.navigate(c.url)))
  );
});
