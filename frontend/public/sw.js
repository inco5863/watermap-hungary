// Keeps the app usable without a connection: pages and code come from the last visit, reports wait in the page's own storage.
// Never stored: photos, the expert pages' data, and map tiles (the OpenStreetMap rules forbid offline copies).
const CACHE = 'watermap-1';
const SHELL = ['/', '/bejelentes/', '/terkep/', '/sajat/', '/hungary.json', '/waters.json'];
const DATA = ['/api/config', '/api/observations'];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...SHELL, '/api/config']);
    // the code each page needs, so the report form opens offline even if it was never opened before
    const files = new Set();
    for (const page of SHELL.slice(0, 4)) for (const [file] of (await (await cache.match(page)).text()).matchAll(/\/_next\/static\/[^"'\\\s)]+/g)) files.add(file);
    await cache.addAll([...files]);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  const code = url.pathname.startsWith('/_next/static/');
  if (url.pathname.startsWith('/api/') && !DATA.includes(url.pathname)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE), kept = await cache.match(event.request, { ignoreSearch: !code });
    if (code && kept) return kept; // these names change with their content
    try {
      const fresh = await fetch(event.request);
      if (fresh.ok) event.waitUntil(cache.put(url.origin + url.pathname, fresh.clone()));
      return fresh;
    } catch (error) {
      if (kept) return kept;
      throw error;
    }
  })());
});
