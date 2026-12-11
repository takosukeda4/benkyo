// 星の書斎 service worker：アプリと読んだデータを取っておき、圏外でも前に読んだ問題を解けるようにする
const VER = 'v8';
const SHELL = `hoshi-shell-${VER}`;
const DATA = 'hoshi-data';
const FONTS = 'hoshi-fonts';
const VOICE = 'hoshi-voice'; // 録音の声（mp3）。古い問の声はアプリ（app/voice.js）が消す
const SHELL_FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'app/style.css', 'app/main.js', 'app/util.js', 'app/store.js', 'app/data.js', 'app/ui.js', 'app/quiz.js',
  'app/lesson.js', 'app/pmb.js', 'app/mock.js', 'app/sky.js', 'app/speech.js', 'app/video.js', 'app/voice.js', 'app/sync.js',
  'app/icons/icon.svg', 'app/icons/icon-192.png', 'app/icons/icon-512.png', 'app/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('hoshi-shell-') && k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});

// 無いデータ（まだ作られていない JSON や図）は 200 の null にして、アプリ側で「無い」と扱う
const missing = () => new Response('null', { status: 200, headers: { 'Content-Type': 'application/json', 'X-Hoshi-Missing': '1' } });
const isOptional = (p) => /\.(json|svg)$/.test(p);

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'api.github.com' || url.hostname.endsWith('githubusercontent.com')) return;

  if (url.hostname === 'fonts.gstatic.com' || url.hostname === 'fonts.googleapis.com') {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok || r.type === 'opaque') c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (url.pathname.includes('/content/voice/') && url.pathname.endsWith('.mp3')) {
    // 録音の声：しまってあればすぐ返し、裏で新しくする（録り直しに追いつくため）。アプリは fetch で丸ごと取るので Range は来ない
    e.respondWith((async () => {
      const c = await caches.open(VOICE);
      const hit = await c.match(req, { ignoreSearch: true });
      const net = fetch(req.url, { cache: 'no-cache' }).then((r) => { if (r.ok && r.status === 200) c.put(req.url, r.clone()); return r; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || Response.error();
    })());
    return;
  }

  if (url.pathname.includes('/content/')) {
    // データ：通信を先に。だめならしまってあるもの
    e.respondWith((async () => {
      const c = await caches.open(DATA);
      try {
        const r = await fetch(req, { cache: 'no-cache' });
        if (r.ok) { c.put(req, r.clone()); return r; }
        if (r.status === 404 && isOptional(url.pathname)) return missing();
        return r;
      } catch {
        const hit = await c.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (isOptional(url.pathname)) return missing();
        return Response.error();
      }
    })());
    return;
  }

  // アプリ本体：しまってあるものをすぐ返し、裏で新しくする
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    const hit = await c.match(req, { ignoreSearch: true });
    const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const r = await net;
    if (r) return r;
    if (req.mode === 'navigate') return (await c.match('index.html')) || Response.error();
    return Response.error();
  })());
});
