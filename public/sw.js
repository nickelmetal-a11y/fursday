// Offline page and push alerts. Nothing else is cached on purpose: a cached app
// shell is how people end up on a stale build after a deploy.
const OFFLINE = '/offline.html';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open('fursday-offline-v1').then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== 'fursday-offline-v1').map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(e.request).catch(() => caches.match(OFFLINE)));
});

// A push from api/notify.js. When the app is open and in front, its own banner
// already shows the alert, so the phone or computer stays quiet.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
    if (wins.some((w) => w.visibilityState === 'visible' && w.focused)) return undefined;
    return self.registration.showNotification(d.title || 'Fursday', {
      body: d.body || '',
      icon: '/logo192.png',
      badge: '/logo192.png',
      tag: d.notification_id || undefined,
      data: { notification_id: d.notification_id || null },
    });
  }));
});

// Tapping it opens the app on the screen that notification belongs to: the open
// tab is told which notification was tapped; a closed app starts with ?n=<id>.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.notification_id;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
    const w = wins.find((c) => 'focus' in c);
    if (w) {
      if (id) w.postMessage({ type: 'fursday-notification', notification_id: id });
      return w.focus();
    }
    return self.clients.openWindow(id ? '/?n=' + encodeURIComponent(id) : '/');
  }));
});
