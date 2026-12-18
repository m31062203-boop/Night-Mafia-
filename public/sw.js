self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode == 'navigate') e.respondWith(fetch(e.request).catch(() => new Response(
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;text-align:center;padding:40px;background:#171a26;color:#ece7da"><h2>لا يوجد اتصال بالإنترنت</h2><p>اللعبة تحتاج الإنترنت. أعد المحاولة.</p>',
    { headers: { 'content-type': 'text/html; charset=utf-8' } })));
});
