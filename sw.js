// Pinguini e coda – Lodi on Ice: funziona anche senza internet (copia locale dei file)
const CACHE = 'lodi-pinguini-2026-12-10-30-voce';
const FILE = ['./', 'index.html', 'stile.css', 'app.js', 'manifest.json', 'icone/logo.svg', 'icone/icona.svg', 'icone/icona-180.png',
  'icone/icona-192.png', 'icone/icona-512.png', 'font/BarlowSemiCondensed-Medium.ttf', 'font/BarlowSemiCondensed-Bold.ttf', 'font/BarlowSemiCondensed-ExtraBold.ttf'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILE)).then(() => self.skipWaiting())); });
// voci dei pinguini: messe da parte una per una dopo l'installazione (se una non scende, le altre restano)
const VOCI = [];
for (let n = 1; n <= 30; n++) for (const p of ['pinguino_', 'pinguino_sollecito_', 'pinguino_ultima_']) VOCI.push(`audio/${p}${n}.mp3`);
const salvaVoci = () => caches.open(CACHE).then(c => Promise.all(VOCI.map(v => c.match(v).then(x => x || c.add(v).catch(() => {})))));
self.addEventListener('activate', e => { salvaVoci(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
// prima la rete (così gli aggiornamenti arrivano), se non c'è internet la copia locale
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
