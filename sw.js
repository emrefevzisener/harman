/* Uygulamanın kendi dosyalarını saklar: internet yokken de açılır, dosyaların çalar.
   Önce ağa bakar, bu yüzden yeni sürüm yüklediğinde kullanıcılar hemen alır. */
const CACHE = 'harman-4';
const SHELL = ['./', 'index.html', 'style.css', 'ayar.js', 'util.js', 'sources.js', 'spotify.js', 'youtube.js', 'hls.min.js', 'player.js', 'app.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'onest-latin.woff2', 'onest-latin-ext.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('harman-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // YouTube, Spotify vb. doğrudan ağa gider
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && !url.search) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
