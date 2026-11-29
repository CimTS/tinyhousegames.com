// Threadbloom moved to /threadbloom/. Returning players still have the old worker at this address, which would
// serve its cached copy of the game whenever the network is slow or gone. This replacement deletes the old
// caches, unregisters itself and reloads open tabs so they reach the redirect in index.html. Saves live in
// localStorage, which both addresses share, and are kept.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => /^loom-v\d+$/.test(k)).map(k => caches.delete(k)));
    await self.registration.unregister();
    const tabs = await self.clients.matchAll({ type: "window" });
    await Promise.all(tabs.map(tab => tab.navigate(tab.url).catch(() => {})));
  })());
});
