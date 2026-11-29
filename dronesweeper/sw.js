// Dronesweeper moved to /playtest/dronesweeper/. Returning players still have the old worker at /dronesweeper/,
// which serves the cached game forever unless it is replaced. This replacement deletes the old cache, unregisters
// itself and reloads open tabs so they reach the redirect in index.html. Saves live in localStorage and are kept.
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith("dronesweeper-live-")).map(k => caches.delete(k)));
    await self.registration.unregister();
    const tabs = await self.clients.matchAll({ type: "window" });
    await Promise.all(tabs.map(tab => tab.navigate(tab.url).catch(() => {})));
  })());
});
