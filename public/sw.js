const CACHE = 'scoop-sort-v3';
self.addEventListener('install', (event) => {
  event.waitUntil(fetch('/precache.json').then((response) => {
    if (!response.ok) throw new Error('Precache manifest unavailable');
    return response.json();
  }).then((assets) => caches.open(CACHE).then((cache) => cache.addAll(['/', '/index.html', '/favicon.svg', '/manifest.webmanifest', ...assets]))));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(event.request);
      if (response.ok) {
        try { const cache = await caches.open(CACHE); await cache.put(event.request, response.clone()); } catch { /* A failed cache write must not break the response. */ }
      }
      return response;
    } catch {
      return (await caches.match(event.request)) || (event.request.mode === 'navigate' ? await caches.match('/index.html') : null) || Response.error();
    }
  })());
});