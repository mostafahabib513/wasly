/* Wasly shell cache — makes the app paint instantly even while the free
   Render instance is still waking up (cold start can take 20-50s).
   Rules: /api/* is never cached; the page itself is network-first with a
   short timeout, so a fresh deploy always wins when the server is awake. */
const VERSION = 'wasly-shell-v1';
const SHELL = [
  '/', '/index.html', '/styles.css', '/app.js', '/manifest.webmanifest',
  '/vendor/leaflet.css', '/vendor/leaflet.js',
  '/icon/logo.png', '/icon/logo-copper.png', '/icon/192.jpg'
];
const NET_TIMEOUT = 3500;

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

function timeout(ms) {
  return new Promise((resolve) => setTimeout(() => resolve(null), ms));
}

async function networkFirst(req, key) {
  const cache = await caches.open(VERSION);
  const net = fetch(req).then((r) => {
    if (r && r.ok) cache.put(key, r.clone()).catch(() => {});
    return r;
  }).catch(() => null);
  const raced = await Promise.race([net, timeout(NET_TIMEOUT)]);
  if (raced) return raced;
  const hit = await cache.match(key);
  if (hit) return hit;
  const late = await net;
  return late || new Response('', { status: 504, statusText: 'offline' });
}

async function cacheFirst(req) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req);
  const refresh = fetch(req).then((r) => {
    if (r && r.ok) cache.put(req, r.clone()).catch(() => {});
    return r;
  }).catch(() => null);
  if (hit) { refresh; return hit; }
  const r = await refresh;
  return r || new Response('', { status: 504, statusText: 'offline' });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') { e.respondWith(networkFirst(req, '/')); return; }
  e.respondWith(cacheFirst(req));
});
