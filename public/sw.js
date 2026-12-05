// Service worker di FinanceApp: rende l'app apribile anche senza rete.
//
// - Pagina (navigazione): rete prima, copia in cache se offline → dopo un deploy arriva subito la versione nuova.
// - /assets/* (file con hash nel nome, immutabili): cache prima → avvio istantaneo.
// - Icone/manifest: dalla cache, aggiornati in background.
// - Supabase, /api/* (quotazioni), Gemini e ogni altra origine: MAI in cache (dati finanziari sempre live;
//   la copia offline dei dati la gestisce l'app in IndexedDB).

const VERSIONE = 'v3';
const CACHE_SHELL = `finance-shell-${VERSIONE}`;
const CACHE_ASSETS = `finance-assets-${VERSIONE}`;
const MAX_ASSETS = 80;
const SHELL = ['/', '/manifest.json', '/favicon.png', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/favicon.svg', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_SHELL)
      .then(cache => cache.addAll(SHELL))
      .catch(() => { /* offline durante l'installazione: si riempirà alla prossima visita */ })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const nomi = await caches.keys();
    await Promise.all(nomi.filter(n => n !== CACHE_SHELL && n !== CACHE_ASSETS).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

async function limitaCache(nome, max) {
  const cache = await caches.open(nome);
  const chiavi = await cache.keys();
  for (let i = 0; i < chiavi.length - max; i++) await cache.delete(chiavi[i]);
}

async function reteConRipiego(request) {
  const cache = await caches.open(CACHE_SHELL);
  try {
    const risposta = await fetch(request);
    if (risposta.ok) cache.put('/', risposta.clone());
    return risposta;
  } catch (err) {
    return (await cache.match('/')) || Response.error();
  }
}

async function cachePrima(request) {
  const cache = await caches.open(CACHE_ASSETS);
  const inCache = await cache.match(request);
  if (inCache) return inCache;
  const risposta = await fetch(request);
  if (risposta.ok) {
    await cache.put(request, risposta.clone());
    limitaCache(CACHE_ASSETS, MAX_ASSETS);
  }
  return risposta;
}

async function cacheEAggiorna(request) {
  const cache = await caches.open(CACHE_SHELL);
  const inCache = await cache.match(request);
  const rete = fetch(request)
    .then(r => { if (r.ok) cache.put(request, r.clone()); return r; })
    .catch(() => inCache || Response.error());
  return inCache || rete;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;   // Supabase, Yahoo, Gemini: sempre rete
  if (url.pathname.startsWith('/api/')) return;      // quotazioni live

  if (request.mode === 'navigate') {
    event.respondWith(reteConRipiego(request));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cachePrima(request));
  } else if (SHELL.includes(url.pathname)) {
    event.respondWith(cacheEAggiorna(request));
  }
});
