// Loaded first inside the Workbox service worker (see vite.config.js).
// Navigations made *inside an iframe* belong to embedded apps (/proxy/{id}/),
// never to Home OS itself, so they must always reach the network: the server
// then routes them back to the right app. Without this, Workbox would answer an
// iframe navigation to "/" with the cached Home OS shell (Home OS inside itself).
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (
    (req.mode === 'navigate' && req.destination && req.destination !== 'document') ||
    url.pathname.startsWith('/proxy/') ||
    url.pathname.startsWith('/api/')
  ) {
    event.stopImmediatePropagation();
  }
});
