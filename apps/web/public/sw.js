/*
 * Service worker Tracer Study.
 * Prinsip: data pribadi & sesi TIDAK PERNAH disimpan di cache perangkat.
 * - /api/** dan berkas unduhan: selalu langsung ke jaringan (tidak disentuh service worker).
 * - Halaman (navigasi): jaringan dulu; bila offline tampilkan /offline.html.
 * - Aset build ber-hash (/assets/*): cache dulu, karena isinya tidak pernah berubah untuk nama yang sama.
 * - Ikon, logo, manifest: pakai cache lalu perbarui di belakang layar.
 * Naikkan VERSION bila daftar PRECACHE berubah; cache lama dibersihkan saat aktivasi.
 */
const VERSION = 'v1';
const SHELL_CACHE = `tracer-shell-${VERSION}`;
const ASSET_CACHE = `tracer-assets-${VERSION}`;
const PRECACHE = ['/offline.html', '/logo-tedc.png', '/icons/icon-192.png', '/icons/icon-512.png', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('tracer-') && k !== SHELL_CACHE && k !== ASSET_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // API, berkas privat, dan socket realtime: jangan pernah lewat cache.
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io')) return;

  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).catch(() => caches.match('/offline.html')));
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.open(ASSET_CACHE).then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
    return;
  }

  if (PRECACHE.includes(url.pathname) || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(SHELL_CACHE).then((cache) =>
        cache.match(req).then((hit) => {
          const fresh = fetch(req)
            .then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            })
            .catch(() => hit);
          return hit || fresh;
        }),
      ),
    );
  }
});
