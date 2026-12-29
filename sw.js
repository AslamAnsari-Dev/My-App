const CACHE = 'my-application-v14';
const FILES = [
    './',
    './index.html',
    './style.css?v=12',
    './script.js?v=13',
    './manifest.json',
    './icon-192.png',
    './icon-512.png',
    './data/bukhari.json',
    './gym/index.html',
    './gym/icon.svg',
    './gym/pwa-192x192.png',
    './gym/pwa-512x512.png',
    './gym/assets/index-DKvdpE7v.css',
    './gym/assets/index-Zn8DzOYK.js',
    './mll/index.html',
    './mll/manifest.webmanifest',
    './mll/css/style.css',
    './mll/js/app.js',
    './mll/js/game.js',
    './mll/js/lesson.js',
    './mll/js/lock.js',
    './mll/js/progress.js',
    './mll/js/srs.js',
    './mll/icons/icon-192.png',
    './mll/icons/icon-512.png',
    './mll/content/languages.json',
    './mll/content/ar/meta.json',
    './mll/content/de/meta.json',
    './mll/content/es/meta.json',
    './mll/content/fr/meta.json',
    './mll/content/ja/meta.json',
    './mll/content/mr/meta.json',
    './mll/content/mr/units/unit-1-alphabet.json',
    './mll/content/mr/units/unit-2-basics.json',
    './mll/content/mr/units/unit-3-daily.json',
    './mll/content/ru/meta.json'
];

self.addEventListener('install', (e) => {
    self.skipWaiting();
    e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)));
});

self.addEventListener('activate', (e) => {
    e.waitUntil(
        caches.keys().then((keys) =>
            Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
        ).then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (e) => {
    if (e.request.method !== 'GET') return;
    const url = new URL(e.request.url);
    if (url.origin !== self.location.origin) return;

    // Cache-first for static large Sahih al-Bukhari dataset so app loads instantaneously offline.
    if (url.pathname.endsWith('/data/bukhari.json')) {
        e.respondWith(
            caches.match(e.request).then((cached) => {
                if (cached) return cached;
                return fetch(e.request).then((res) => {
                    if (res && res.ok) {
                        const copy = res.clone();
                        caches.open(CACHE).then((c) => c.put(e.request, copy));
                    }
                    return res;
                });
            })
        );
        return;
    }

    e.respondWith(
        fetch(e.request)
            .then((networkResponse) => {
                if (networkResponse && networkResponse.ok) {
                    const copy = networkResponse.clone();
                    caches.open(CACHE).then((c) => c.put(e.request, copy));
                }
                return networkResponse;
            })
            .catch(() =>
                caches.match(e.request).then((cached) => {
                    if (cached) return cached;
                    if (e.request.mode === 'navigate') {
                        return caches.match('./index.html');
                    }
                    return new Response('Offline', { status: 503, statusText: 'Offline' });
                })
            )
    );
});
