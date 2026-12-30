// BaziEvaluation PWA Service Worker：应用外壳网络优先、静态资源缓存优先，离线可回退。
// 说明：index.html 是发布更新的载体，若采用缓存优先会让已安装用户长期停留在旧版本；
// 因此页面导航、index.html 与 manifest 请求走网络优先（在线拿最新版并回写缓存），断网时回退缓存。
const CACHE = 'bazi-evaluation-v1.1.0';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './icon.svg',
  './icon-192.png', './icon-512.png',
  './icon-maskable-192.png', './icon-maskable-512.png', './apple-touch-icon.png'
];
const SHELL_FALLBACK = './index.html';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  const cleanOldCaches = caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('bazi-evaluation-') && k !== CACHE).map(k => caches.delete(k))));
  const enablePreload = self.registration.navigationPreload
    ? self.registration.navigationPreload.enable().catch(() => {})
    : Promise.resolve();
  event.waitUntil(Promise.all([cleanOldCaches, enablePreload]).then(() => self.clients.claim()));
});

self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

// 仅缓存 200 同源响应；通过 event.waitUntil 保证回写缓存不会随事件结束被提前终止。
function cachePut(event, req, resp){
  if (!resp || resp.status !== 200 || resp.type === 'opaque') return resp;
  const copy = resp.clone();
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.put(req, copy))
      .catch(() => {})
  );
  return resp;
}

function isFreshRequest(req, url){
  return req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/manifest.webmanifest');
}

function offlineResponse(){
  return new Response('当前离线，且该资源尚未缓存。联网后刷新即可恢复。', {
    status: 503,
    headers: { 'Content-Type': 'text/plain; charset=utf-8' }
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isFreshRequest(req, url)) {
    event.respondWith((async () => {
      try {
        const preloaded = event.preloadResponse ? await event.preloadResponse : null;
        const resp = preloaded || await fetch(req);
        return cachePut(event, req, resp);
      } catch (err) {
        const cached = await caches.match(req, { ignoreSearch: true }) || await caches.match(SHELL_FALLBACK, { ignoreSearch: true });
        return cached || offlineResponse();
      }
    })());
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(cached => cached || fetch(req)
      .then(resp => cachePut(event, req, resp))
      .catch(() => offlineResponse()))
  );
});