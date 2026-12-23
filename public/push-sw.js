/* Recebe os avisos (Web Push). Importado pelo service worker gerado no build. */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { /* payload inválido: usa o padrão */ }
  event.waitUntil(self.registration.showNotification(d.title || 'FinançasPro', {
    body: d.body || '',
    tag: d.tag,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    lang: 'pt-BR',
    data: { url: d.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  // Só abre páginas do próprio app.
  const target = new URL(event.notification.data?.url || '/', self.location.origin);
  const url = target.origin === self.location.origin ? target.href : self.location.origin;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => new URL(c.url).origin === self.location.origin);
    return open ? open.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : undefined)) : self.clients.openWindow(url);
  }));
});
