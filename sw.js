const CACHE_NAME = 'financas-app-v29';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icons/icon.svg',
  './assets/icons/icon-180.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-512-maskable.png',
  './css/tokens.css',
  './css/app.css',
  './js/config.js',
  './js/app.js',
  './js/core/schema.js',
  './js/core/migrations.js',
  './js/core/auth.js',
  './js/core/reconnect.js',
  './js/core/api-activity.js',
  './js/core/data-service.js',
  './js/core/adapters/local-adapter.js',
  './js/core/adapters/sheets-adapter.js',
  './js/shared/format.js',
  './js/shared/icons.js',
  './js/shared/tooltip.js',
  './js/shared/nav.js',
  './js/shared/pwa-install.js',
  './js/shared/modal.js',
  './js/shared/charts.js',
  './js/features/welcome/welcome-view.js',
  './js/features/dashboard/dashboard-domain.js',
  './js/features/dashboard/avisos-domain.js',
  './js/features/dashboard/avisos-panel.js',
  './js/features/dashboard/dashboard-view.js',
  './js/features/lancamentos/lancamentos-domain.js',
  './js/features/lancamentos/lote-domain.js',
  './js/features/lancamentos/lote-storage.js',
  './js/features/lancamentos/lancamentos-view.js',
  './js/features/lancamentos/novo-view.js',
  './js/features/lancamentos/lote-view.js',
  './js/features/recorrentes/recorrentes-domain.js',
  './js/features/recorrentes/recorrentes-view.js',
  './js/features/orcamento/orcamento-domain.js',
  './js/features/orcamento/orcamento-view.js',
  './js/features/liberdade/liberdade-domain.js',
  './js/features/liberdade/liberdade-view.js',
  './js/features/graficos/graficos-domain.js',
  './js/features/graficos/graficos-view.js',
  './js/features/patrimonio/patrimonio-domain.js',
  './js/features/patrimonio/conquistas-domain.js',
  './js/features/patrimonio/patrimonio-view.js',
  './js/features/config/config-view.js',
  './js/features/ajuda/ajuda-view.js',
  './js/features/design/design-view.js',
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
