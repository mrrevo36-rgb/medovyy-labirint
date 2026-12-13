/* Сервис-воркер «Медовой поляны»: офлайн-кэш оболочки приложения.
   Кэшируются только same-origin GET-запросы; внешние (API лидерборда)
   и живой news.json идут напрямую. */
const CACHE = 'medovyy-pola-v13';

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
  './players.js',
  './news.json',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    // кэшируем файлы по одному: сбой одного не срывает установку всего SW
    caches.open(CACHE).then((cache) =>
      Promise.allSettled(SHELL.map((url) => cache.add(url)))
    ).then(() => self.skipWaiting())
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
  if (url.pathname.includes('/api/')) return;

  // Онлайн — ВСЕГДА из сети, мимо HTTP-кэша браузера (cache: 'reload'),
  // чтобы свежие правки доходили мгновенно. Удачный ответ складываем в кэш —
  // он станет офлайн-версией. Кэш используется только когда сети нет.
  event.respondWith(
    fetch(req.url, { cache: 'reload' }).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(() =>
      caches.match(req, { ignoreSearch: true })
        .then((cached) => cached || caches.match('./index.html'))
    )
  );
});
