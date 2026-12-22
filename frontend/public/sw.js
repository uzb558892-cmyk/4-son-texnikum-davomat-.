// Oflayn ishlash: sayt fayllari va ro'yxatlar telefonda saqlanadi.
const VERSION = 'v1';
const SHELL = 'davomat-shell-' + VERSION;
const ASSETS = 'davomat-assets-' + VERSION;
const DATA = 'davomat-data-' + VERSION;
const KEEP = [SHELL, ASSETS, DATA];
// Faqat shu jadvallar o'qilishi telefonda saqlanadi (har foydalanuvchi uchun alohida)
const DATA_RE = /\/rest\/v1\/(groups|groups_overview|students_overview|students|duty_schedule|duty_weekly)(\?|$)/;

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })()
  );
});

function timeoutFetch(req, ms) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  return fetch(req, { signal: ctrl.signal }).finally(() => clearTimeout(t));
}

function jwtSub(req) {
  try {
    const h = req.headers.get('authorization') || '';
    const part = h.replace(/^Bearer\s+/i, '').split('.')[1];
    if (!part) return null;
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return json.sub || null;
  } catch (e) {
    return null;
  }
}

async function navFetch(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await timeoutFetch(req, 4000);
    if (res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
      await cache.put('/index.html', res.clone());
    }
    return res;
  } catch (e) {
    const hit = await cache.match('/index.html');
    if (hit) return hit;
    throw e;
  }
}

async function assetFetch(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

async function sameOriginFetch(req) {
  const cache = await caches.open(ASSETS);
  try {
    const res = await timeoutFetch(req, 5000);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(req);
    if (hit) return hit;
    throw e;
  }
}

async function dataFetch(req, sub) {
  const key = new Request('https://offline.invalid/' + sub + '/' + encodeURIComponent(req.url));
  const cache = await caches.open(DATA);
  try {
    const res = await timeoutFetch(req, 8000);
    if (res.ok) await cache.put(key, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;

  // Hisobdan chiqilganda saqlangan ma'lumotlar o'chadi
  if (url.pathname.indexOf('/auth/v1/logout') !== -1) {
    event.waitUntil(caches.delete(DATA));
    return;
  }

  if (url.origin === self.location.origin) {
    if (url.pathname === '/sw.js') return;
    if (req.mode === 'navigate') {
      event.respondWith(navFetch(req));
    } else if (url.pathname.indexOf('/assets/') === 0) {
      event.respondWith(assetFetch(req));
    } else {
      event.respondWith(sameOriginFetch(req));
    }
    return;
  }

  if (DATA_RE.test(url.pathname + url.search)) {
    const sub = jwtSub(req);
    if (sub) event.respondWith(dataFetch(req, sub));
  }
});
