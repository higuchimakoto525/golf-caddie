const CACHE = 'swing-15', FILES = ['./', 'index.html', 'app.js', 'ball.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png', 'pose/pose.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('swing-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// 体の線を測る部品は大きいので、最初に使った時に端末へ残す
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => { const h = await c.match(e.request, { ignoreSearch: true }); if (h) return h; const r = await fetch(e.request); if (r.status === 200 && u.pathname.includes('/swing/pose/')) c.put(e.request, r.clone()).catch(() => {}); return r; }));
});
