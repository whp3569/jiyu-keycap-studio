/* PARIS STUDIO 서비스 워커 — 앱 껍데기 캐시 + 오프라인 마지막 화면
   · 캐시 버전(CACHE)은 사이트 판 번호(SITE_VERSION)와 따로 올린다.
     사이트 내용만 바뀌면 CACHE 를 그대로 두고, 캐시 규칙이 바뀌면 여기만 올린다.
   · 껍데기 경로는 이 파일이 놓인 자리에서 알아낸다 — GitHub Pages 는 /jiyu-keycap-studio/ 아래,
     넷리파이 파리스KR 은 루트에서 서빙한다. 어느 주소에서 설치해도 같은 껍데기를 담는다(2026-12-01). */
const CACHE = 'paris-shell-2026-11-30b';
const CACHE = 'paris-shell-2026-12-01a';
const BASE = new URL('./', self.location).pathname;   /* '/jiyu-keycap-studio/' 또는 '/' */
const OFFLINE_URL = BASE + 'cafe/';
const SHELL = [
  BASE,
  BASE + 'cafe/',
  BASE + 'cafe/game.html',
  BASE + 'content.js',
  BASE + 'rewards.css',
  BASE + 'rewards.js',
  BASE + 'manifest.webmanifest',
  BASE + 'icons/icon-192.png',
  BASE + 'icons/icon-512.png',
  BASE + 'apple-touch-icon.png',
  BASE + 'wait/'
];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    // 하나가 실패해도 나머지는 담는다
    await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  if (e.data === 'skip-waiting') self.skipWaiting();
});

function isShell(url) {
  return SHELL.indexOf(url.pathname) >= 0;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;

  // 화면 이동: 네트워크 먼저 → 실패하면 그 화면 캐시 → 마지막으로 카페 화면
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const c = await caches.open(CACHE);
          c.put(req, res.clone());
        }
        return res;
      } catch (err) {
        const c = await caches.open(CACHE);
        return (await c.match(req)) || (await c.match(OFFLINE_URL)) ||
               new Response('오프라인입니다. 앱을 한 번 열어 두면 이 화면이 남습니다.',
                            { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  // 앱 껍데기: 네트워크 먼저 → 실패하면 캐시 (v2, 2026-11-30)
  //   예전에는 캐시 먼저라서, 앱 껍데기의 스크립트(content.js·rewards.js)를 고쳐 배포해도
  //   한 번 방문한 기기는 CACHE 이름을 바꾸기 전까지 계속 옛 스크립트를 돌렸다.
  //   카페 화면에서 '눌러도 아무 일이 없거나 되돌아오지 않는' 증상의 한 원인.
  if (isShell(url)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      try {
        const res = await fetch(req, { cache: 'no-store' });
        if (res && res.ok) c.put(req, res.clone());
        return res;
      } catch (err) {
        return (await c.match(req)) || Response.error();
      }
    })());
    return;
  }

  // 그 밖의 정적 자산(이미지·폰트): 캐시 있으면 쓰고, 백그라운드에서 갱신
  if (/\.(?:png|jpg|jpeg|webp|gif|svg|woff2?|ttf)$/i.test(url.pathname)) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res && res.ok) c.put(req, res.clone());
      return res;
    })());
  }
});
