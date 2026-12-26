// Halaman aplikasi disimpan per versi. Online selalu memakai server; cache hanya cadangan.
// Data /api tidak pernah di-cache.
const CACHE = 'kasirku-1376d8541643f4dd';
const HOME = new URL('./', self.location).pathname; // "/" di server, "/Kasirku/" di GitHub Pages

self.addEventListener('install', e => e.waitUntil((async () => {
  const res = await fetch(HOME, { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status); // versi lama tetap dipakai
  await (await caches.open(CACHE)).put(HOME, res);
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  const old = (await caches.keys()).filter(k => k.startsWith('kasirku-') && k !== CACHE);
  await Promise.all(old.map(k => caches.delete(k)));
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.mode !== 'navigate' || url.origin !== location.origin || url.pathname !== HOME) return;
  const network = (async () => {
    const res = await fetch(e.request);
    const cache = await caches.open(CACHE);
    if (res.ok) await cache.put(HOME, res.clone());
    else if (res.status === 401) await cache.delete(HOME); // keluar / akun dihapus
    return res;
  })();
  e.waitUntil(network.catch(() => {}));
  e.respondWith((async () => {
    const slow = new Promise(done => setTimeout(done, 4000));
    const res = await Promise.race([network.catch(() => null), slow]);
    if (res && res.status < 500) return res;
    const saved = await (await caches.open(CACHE)).match(HOME);
    if (!saved) return res || network;
    // Tandai salinan cache: datanya tidak boleh menimpa data perangkat yang lebih baru.
    const html = (await saved.text()).replace('<script>', '<script>window.KASIR_CACHED=true</script>\n<script>');
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  })());
});
