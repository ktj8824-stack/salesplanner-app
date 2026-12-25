// 세일즈플래너 서비스워커 — ① 알림 누르면 앱 열기 ② 인터넷이 끊겨도 앱 화면 열기 (2026-12-25)
//  화면 파일: 인터넷이 되면 언제나 새 버전. 안 될 때만 저장해 둔 한 벌을 씀
//  저장은 app-files.json(올릴 때 만드는 파일 목록 + 지문)에 맞춰 한 벌을 통째로 받아 지문까지 맞을 때만 바꿈 → 옛 파일과 새 파일이 섞이지 않게
//  고객 · 일정 같은 내용은 여기서 저장하지 않음 (js/shared/offline.js)
const PRE = 'sp-app-', READY = '__ready';
const here = p => new URL(p, self.registration.scope).href;
let mode = {};        // 창마다: 'net' 새 버전 · 'saved' 저장해 둔 것

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('message', e => { if (e.data === 'sp-save') e.waitUntil(save().catch(() => { })); });

/** 다 받아 둔 한 벌 */
async function saved() {
  for (const n of await caches.keys()) if (n.startsWith(PRE)) { const c = await caches.open(n); if (await c.match(here(READY))) return c; }
  return null;
}
const sha = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);

async function save() {
  const r = await fetch(here('app-files.json'), { cache: 'no-store' });
  if (!r.ok) return;                                   // 개발 PC: 목록이 없으면 저장 안 함
  const { v, files } = await r.json(), name = PRE + v, old = await saved();
  if (await (await caches.open(name)).match(here(READY))) return;
  const c = await caches.open(name), list = Object.entries(files);
  try {
    for (let i = 0; i < list.length; i += 6) await Promise.all(list.slice(i, i + 6).map(async ([f, h]) => {
      const had = old && await old.match(here(f));
      if (had && had.headers.get('x-sp') === h) return c.put(here(f), had);
      const x = await fetch(here(f), { cache: 'no-cache' }); if (!x.ok) throw new Error(f);
      const buf = await x.arrayBuffer(); if (await sha(buf) !== h) throw new Error('지문 다름 ' + f);   // 새 버전이 올라가는 중 → 다음에 다시
      await c.put(here(f), new Response(buf, { headers: { 'content-type': x.headers.get('content-type') || 'application/octet-stream', 'x-sp': h } }));
    }));
    await c.put(here(READY), new Response(v));
  } catch (e) { await caches.delete(name); throw e; }
  for (const n of await caches.keys()) if (n.startsWith(PRE) && n !== name) await caches.delete(n);
}

const late = ms => new Promise(ok => setTimeout(() => ok(null), ms));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url), base = self.registration.scope;
  if (q.method !== 'GET' || !u.href.startsWith(base) || q.headers.get('range')) return;
  const f = u.href.slice(base.length).split(/[?#]/)[0];
  if (f === 'app-files.json' || f === 'sw-notify.js') return;
  if (q.mode === 'navigate') { if (f === '' || f === 'index.html') e.respondWith(page(q, e.resultingClientId)); return; }
  e.respondWith(file(q, f, e.clientId));
});
/** 앱 첫 화면: 4초 안에 대답이 없으면 저장해 둔 것으로 */
async function page(q, id) {
  const c = await saved(), old = c && await c.match(here('index.html'));
  if (!old) { mode[id] = 'net'; return fetch(q); }
  const r = await Promise.race([fetch(q).then(x => (x.ok ? x : null), () => null), late(4000)]);
  if (Object.keys(mode).length > 20) mode = {};
  if (r) { mode[id] = 'net'; return r; }
  mode[id] = 'saved'; return old;
}
async function file(q, f, id) {
  const c = await saved(), old = c && await c.match(here(f));
  if (old && mode[id] === 'saved') return old;
  if (!old) return fetch(q);
  const r = await Promise.race([fetch(q).then(x => (x.ok ? x : null), () => null), late(8000)]);
  return r || old;
}

//  알림을 누르면 알림에 담긴 주소(출발 알림은 ?go=next → 바로 길안내)로 앱을 엶
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const w = wins.find(c => c.url.startsWith(self.registration.scope));
    if (w) { try { await w.focus(); if ('navigate' in w) { await w.navigate(url); return; } } catch (err) { } }
    await self.clients.openWindow(url);
  })());
});
