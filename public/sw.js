const STATIC_CACHE = 'ft-static-v2';
const API_CACHE = 'ft-api-v2';

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      cache.addAll(['/manifest.webmanifest', '/icon.svg']).catch(() => undefined),
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== STATIC_CACHE && k !== API_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache auth endpoints
  if (url.pathname.startsWith('/api/auth/')) return;

  // Network-first for /api/state and /api/health (caches latest read-only snapshot for offline PWA)
  if (url.pathname === '/api/state' || url.pathname === '/api/health') {
    const cacheKey = url.pathname;
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(API_CACHE).then((c) => c.put(cacheKey, clone));
          }
          return res;
        })
        .catch(() =>
          caches.open(API_CACHE).then((c) => c.match(cacheKey)),
        ),
    );
    return;
  }

  if (url.pathname.startsWith('/api/')) return;

  // Cache-first for immutable hashed assets & fonts
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/fonts/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((res) => {
            if (res && res.ok) cache.put(req, res.clone());
            return res;
          });
        }),
      ),
    );
    return;
  }

  // Network-first for HTML navigations so users never get stuck on stale app shell
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(STATIC_CACHE).then((c) => c.put('/', clone));
          }
          return res;
        })
        .catch(() => caches.open(STATIC_CACHE).then((c) => c.match('/'))),
    );
  }
});
