const CACHE_NAME = 'financas-app-v2';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon.svg',
  './css/tokens.css',
  './css/app.css',
  './js/config.js',
  './js/app.js',
  './js/domain/schema.js',
  './js/domain/lancamentos.js',
  './js/domain/recorrentes.js',
  './js/domain/dashboard.js',
  './js/domain/orcamento.js',
  './js/domain/patrimonio.js',
  './js/data/data.js',
  './js/data/local-adapter.js',
  './js/data/auth.js',
  './js/data/sheets-adapter.js',
  './js/ui/format.js',
  './js/ui/tooltip.js',
  './js/ui/nav.js',
  './js/ui/dashboard-view.js',
  './js/ui/novo-lancamento-view.js',
  './js/ui/lancamentos-view.js',
  './js/ui/recorrentes-view.js',
  './js/ui/orcamento-view.js',
  './js/ui/patrimonio-view.js',
  './js/ui/config-view.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // Nunca intercepta chamadas da Google API nem OAuth
  if (url.hostname.includes('googleapis.com') || url.hostname.includes('accounts.google.com')) {
    return;
  }

  // Cache-first com atualização em segundo plano para assets do mesmo domínio
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((resp) => {
            if (resp && resp.ok) {
              const copy = resp.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, copy));
            }
            return resp;
          })
          .catch(() => cached || caches.match('./index.html'));
        return cached || networkFetch;
      })
    );
  }
});
