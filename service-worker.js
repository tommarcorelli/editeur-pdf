// Service worker : met en cache l'app shell ET les bibliothèques CDN
// (pdf.js, pdf-lib) dès la première visite, pour un fonctionnement
// hors-ligne complet ensuite.

const CACHE_NAME = 'editeur-pdf-v4';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/state.js',
  './js/history.js',
  './js/forms.js',
  './js/project.js',
  './js/signature.js',
  './js/pdf-viewer.js',
  './js/annotation-layer.js',
  './js/page-manager.js',
  './js/pdf-export.js',
  './js/main.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable.png',
];

const CDN_LIBS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.7.76/pdf.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.7.76/pdf.worker.min.js',
  'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL);
      // Les libs CDN sont mises en cache séparément : si l'une échoue
      // (hors-ligne dès la 1ère visite), on ne bloque pas l'install de l'app shell.
      await Promise.allSettled(
        CDN_LIBS.map((url) => cache.add(url).catch(() => null))
      );
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          // Met en cache dynamiquement toute nouvelle ressource CDN récupérée avec succès
          if (response.ok && event.request.url.startsWith('http')) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});
