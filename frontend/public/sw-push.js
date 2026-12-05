// Loaded inside the Workbox service worker (see vite.config.js): Web Push from the
// Home OS server (Clock timers, Calendar reminders, Settings → Notifications → Send test).
self.addEventListener('push', (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = { body: event.data ? event.data.text() : '' };
  }
  event.waitUntil(
    self.registration.showNotification(m.title || 'Home OS', {
      body: m.body || '',
      tag: m.tag || undefined,
      renotify: !!m.tag,
      icon: '/icons/homeos-aurora-192.png',
      badge: '/icons/homeos-aurora-192.png',
      data: { url: m.url || '/' },
    }),
  );
});

// Tapping the notification: bring Home OS forward and open the Clock / Calendar.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const win = list.find((c) => new URL(c.url).origin === url.origin && !new URL(c.url).pathname.startsWith('/proxy/'));
      if (win) {
        win.postMessage({ type: 'homeos:show', show: url.searchParams.get('show') || '' });
        return win.focus();
      }
      return self.clients.openWindow(url.href);
    }),
  );
});
