const CACHE = 'my-application-v8';
const FILES = [
    './',
    './index.html',
    './style.css',
    './script.js',
    './manifest.json',
    './hadith.js',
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
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
});