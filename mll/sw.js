/**
 * M L L — Service Worker (Offline PWA Support)
 * Strategy: Network-first with cache fallback so updates arrive when online
 * and all app shell + Marathi lessons work 100% offline.
 */

const CACHE_NAME = 'mll-cache-v1';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/lock.js',
  './js/lesson.js',
  './js/progress.js',
  './js/srs.js',
  './js/game.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './content/languages.json',
  './content/mr/meta.json',
  './content/mr/units/unit-1-alphabet.json',
  './content/mr/units/unit-2-basics.json',
  './content/mr/units/unit-3-daily.json',
  './content/ar/meta.json',
  './content/es/meta.json',
  './content/fr/meta.json',
  './content/de/meta.json',
  './content/ru/meta.json',
  './content/ja/meta.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.ok) {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(event.request).then((cached) => {
          if (cached) return cached;
          if (event.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        })
      )
  );
});
