const CACHE_NAME = 'mathecon-studio-v14';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './styles/main.css',
  './core/theme-i18n.js',
  './core/math-parser.js',
  './core/symbolic-algebra.js',
  './core/symbolic-diff.js',
  './core/symbolic-implicit.js',
  './core/symbolic-substitution.js',
  './core/catalog-categories.js',
  './core/ink-engine.js',
  './core/mp4-remuxer.js',
  './core/recorder-engine.js',
  './core/shell.js',
  './models/registry.js',
  './models/braess-paradox/model.js',
  './models/function-transformations/model.js',
  './models/trig-functions-graphs/model.js',
  './models/trig-differentiation/model.js',
  './models/implicit-differentiation/model.js',
  './models/integration-substitution/model.js',
  './models/diffusion-flow-matching/model.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
