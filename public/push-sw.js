// Loaded into the app's service worker (vite.config.js → workbox.importScripts)
// so the phone can show the daily low-stock notification with the app closed.

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Frizo', {
    body: data.body || '',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.tag,
    data: { url: data.url || '/' },
  }));
});

// Tapping it opens the app (or brings it forward) on the right screen.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = open.find(c => c.url.startsWith(self.location.origin));
    if (client) {
      await client.focus();
      return client.navigate(url).catch(() => {});
    }
    return self.clients.openWindow(url);
  })());
});
