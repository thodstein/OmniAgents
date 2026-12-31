const CACHE_NAME = 'omniagents-mobile-v8-4';
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS).catch(() => undefined))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // NEVER intercept API, WebSocket, Vite dev modules, HMR, or source TypeScript files
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/ws/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@fs') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.endsWith('.ts') ||
    url.pathname.endsWith('.tsx')
  ) {
    return;
  }

  // Always network-first for HTML navigations so fresh builds load immediately
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() => caches.match('/'))
    );
    return;
  }

  // Only cache static PWA icons, manifest, and built /assets/ files when Content-Type is NOT HTML
  const isCacheableStatic =
    url.pathname.startsWith('/assets/') ||
    PRECACHE_URLS.includes(url.pathname) ||
    url.pathname === '/apple-touch-icon.png';

  if (!isCacheableStatic) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        if (res && res.ok && !ct.includes('text/html')) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => undefined);
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});
