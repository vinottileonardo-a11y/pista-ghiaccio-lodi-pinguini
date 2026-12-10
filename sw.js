// Pinguini e coda – Lodi on Ice: funziona anche senza internet (copia locale dei file)
const CACHE = 'lodi-pinguini-2026-12-10-30-cassa';
const FILE = ['./', 'index.html', 'stile.css', 'app.js', 'manifest.json', 'icone/logo.svg', 'icone/icona.svg', 'icone/icona-180.png',
  'icone/icona-192.png', 'icone/icona-512.png', 'font/BarlowSemiCondensed-Medium.ttf', 'font/BarlowSemiCondensed-Bold.ttf', 'font/BarlowSemiCondensed-ExtraBold.ttf'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
// prima la rete (così gli aggiornamenti arrivano), se non c'è internet la copia locale
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;   // il centralino non si mette in cache
  e.respondWith(fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
