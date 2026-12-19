// BaziEvaluation PWA Service Worker：应用外壳网络优先、静态资源缓存优先，离线可回退。
// 说明：index.html 是发布更新的载体，若采用缓存优先会让已安装用户长期停留在旧版本；
// 因此页面导航与 index.html 请求走网络优先（在线拿最新版并回写缓存），断网时回退缓存。
const CACHE = 'bazi-evaluation-v1.0.1';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png'];
const SHELL_FALLBACK = './index.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('bazi-evaluation-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function cachePut(req, resp){
  if (!resp || resp.status !== 200 || resp.type === 'opaque') return resp;
  const copy = resp.clone();
  caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => {});
  return resp;
}

function isShellRequest(req, url){
  return req.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isShellRequest(req, url)) {
    event.respondWith(
      fetch(req)
        .then(resp => cachePut(req, resp))
        .catch(() => caches.match(req).then(cached => cached || caches.match(SHELL_FALLBACK)))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => cached || fetch(req)
      .then(resp => cachePut(req, resp))
      .catch(() => caches.match(SHELL_FALLBACK)))
  );
});