/* Сервис-воркер «Медовой поляны»: офлайн-кэш оболочки приложения.
   Кэшируются только same-origin GET-запросы; внешние (API лидерборда)
   и живой news.json идут напрямую. */
const CACHE = 'medovyy-pola-v4';

const SHELL = [
  './',
  './index.html',
  './pacman.html',
  './memory.html',
  './catcher.html',
  './news.html',
  './styles.css',
  './hub.css',
  './memory.css',
  './catcher.css',
  './game.js',
  './memory.js',
  './catcher.js',
  './news.js',
  './news.css',
  './news.json',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // интересует только обычные same-origin GET
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // живые данные — всегда напрямую: news.json network-first, офлайн — из кэша
  if (url.pathname.endsWith('/news.json')) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }
  if (url.pathname.includes('/api/')) return;

  event.respondWith(
    caches.match(req, { ignoreSearch: req.url.includes('.html') }).then((cached) => {
      // HTML — network-first: свежие правки доходят сразу, офлайн отдаём кэш.
      const isHtml = url.pathname.endsWith('.html') || url.pathname === '/';
      if (cached && !isHtml) return cached;
      return fetch(req).then((res) => {
        // складываем в кэш удачные ответы оболочки
        if (res && res.ok && url.protocol === 'https:') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => cached || caches.match('./index.html'));
    })
  );
});
