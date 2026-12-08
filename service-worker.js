const CACHE_NAME = 'sandaha-v2';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  './cards/rj.svg',
  './cards/bj.svg',
  './cards/jh.svg',
  './cards/jd.svg',
  './cards/jc.svg',
  './cards/js.svg',
  './cards/qh.svg',
  './cards/qd.svg',
  './cards/qc.svg',
  './cards/qs.svg',
  './cards/kh.svg',
  './cards/kd.svg',
  './cards/kc.svg',
  './cards/ks.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request);
    })
  );
});
