const CACHE = 'soulx-shell-v1';
const CORE = ['./', './index.html', './assets/SOULX_INTRO.mp4', './assets/intro_preview.jpg'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  const isIntro = url.pathname.endsWith('/assets/SOULX_INTRO.mp4');
  if (req.method !== 'GET') return;
  if (isIntro && req.headers.has('range')) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match('./assets/SOULX_INTRO.mp4');
      if (!cached) return fetch(req);
      const blob = await cached.blob();
      const range = req.headers.get('range').match(/bytes=(\d+)-(\d*)/);
      if (!range) return cached;
      const start = Number(range[1]);
      const end = range[2] ? Math.min(Number(range[2]), blob.size - 1) : blob.size - 1;
      if (start >= blob.size || end < start) return new Response(null, {status: 416, headers: {'Content-Range': `bytes */${blob.size}`}});
      const part = blob.slice(start, end + 1);
      return new Response(part, {status: 206, headers: {
        'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes',
        'Content-Length': String(part.size), 'Content-Range': `bytes ${start}-${end}/${blob.size}`,
        'Cache-Control': 'public, max-age=31536000'
      }});
    })());
    return;
  }
  if (req.mode === 'navigate') {
    event.respondWith(fetch(req).then(response => {
      const copy = response.clone(); caches.open(CACHE).then(cache => cache.put('./index.html', copy)); return response;
    }).catch(() => caches.match('./index.html').then(hit => hit || caches.match('./'))));
  }
});
