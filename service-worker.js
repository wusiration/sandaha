const CACHE_NAME = 'sandaha-v8';
const CARD_FILES = ['rj.svg', 'bj.svg'];
for (const suit of ['h', 'd', 'c', 's']) {
  for (const rank of ['a', '2', '5', '6', '7', '8', '9', '10', 'j', 'q', 'k']) {
    CARD_FILES.push(rank + suit + '.svg');
  }
}
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.png',
  ...CARD_FILES.map((file) => './cards/' + file)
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
