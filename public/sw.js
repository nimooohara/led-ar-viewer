// 方式A：USDZ を本物のHTTPS URL で渡すための Service Worker。
// ページが Cache に入れた USDZ を、/__usdz/ 以下のURLで返すだけ。外部へは何も送らない。
const CACHE = 'led-usdz-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (!url.pathname.includes('/__usdz/')) return;
  e.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(url.origin + url.pathname);
      if (!hit) return new Response('not found', { status: 404 });
      const buf = await hit.arrayBuffer();
      const headers = {
        'Content-Type': 'model/vnd.usdz+zip',
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store',
      };
      const range = e.request.headers.get('range');
      const m = range && /bytes=(\d*)-(\d*)/.exec(range);
      if (m) {
        const start = m[1] === '' ? Math.max(0, buf.byteLength - Number(m[2])) : Number(m[1]);
        const end = m[1] === '' || m[2] === '' ? buf.byteLength - 1 : Math.min(Number(m[2]), buf.byteLength - 1);
        if (start <= end && start < buf.byteLength) {
          return new Response(buf.slice(start, end + 1), {
            status: 206,
            headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${buf.byteLength}`, 'Content-Length': String(end - start + 1) },
          });
        }
      }
      return new Response(buf, { status: 200, headers: { ...headers, 'Content-Length': String(buf.byteLength) } });
    })(),
  );
});
