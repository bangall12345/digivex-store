const CACHE_NAME = 'digivex-v37';
// admin.html sengaja tidak di-cache. Hanya file yang BENAR-BENAR ada yang boleh masuk daftar ini.
const urlsToCache = [
  './', 'index.html', 'login.html', 'components.html',
  'style.css', 'script.js', 'supabase-config.js', 'manifest.json',
  'assets/digivex-logo.png', 'assets/digivex-logo-mark.png',
  'assets/icon-192.png', 'assets/icon-512.png',
  'assets/banner-domino.jpg', 'assets/banner-royal.jpg'
];
self.addEventListener('install', event => {
  // allSettled: satu file gagal/hilang tidak lagi membatalkan seluruh instalasi service worker.
  event.waitUntil(caches.open(CACHE_NAME).then(cache =>
    Promise.allSettled(urlsToCache.map(u => cache.add(u)))
  ));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))));
  self.clients.claim();
});
// Network-first: perbaikan sampai ke pengguna segera; cache hanya cadangan offline.
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/admin.html')) return; // jangan pernah cache dashboard admin
  event.respondWith(
    fetch(event.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE_NAME).then(c => c.put(event.request, copy)); }
      return res;
    }).catch(() => caches.match(event.request))
  );
});
