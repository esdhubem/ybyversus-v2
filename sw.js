const CACHE_NAME = 'ybyversus-v2-etapa4a-v3';
const SHELL_ASSETS = [
  './',
  './index.html',
  './guia-da-praca.html',
  './css/styles.css',
  './vendor/supabase.min.js',
  './vendor/qrcode.min.js',
  './vendor/purify.min.js',
  './js/supabase-client.js',
  './js/fediverso.js',
  './js/saberes.js',
  './js/bioperfil.js',
  './js/app.js',
  './manifest.json',
  './assets/logo-arara.png',
  './assets/logo-ybyversus.png',
  './data/config.json',
  './data/documentos.json',
  './data/secoes.json',
  './data/fediverso.json',
  './data/noticias-yby.json',
  './data/posts.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// Network-first para sempre entregar a versão mais recente quando houver internet
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
