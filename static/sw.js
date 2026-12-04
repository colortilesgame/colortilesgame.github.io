// Color Tiles service worker (rencana 6.6). Plain file, no build step.
//
// What it does:
// - Files whose name carries a content hash (game script, level list) are cached forever: same name, same bytes.
// - Pages use the network first (3 second wait) and fall back to the last copy, so a new deploy is never hidden
//   behind an old page and the game still opens offline.
// - Other same-origin files (icons, manifest) are served from the cache and refreshed in the background.
// - The page sends the list of files it just loaded ("precache"). The worker stores them, so the game, and Slide
//   with its level list, work offline after one visit. Of each hashed file only the two newest versions are kept.
//
// Bump VERSION to throw every cache away (for example after a bad release).
const VERSION = 'v1';
const PAGES = `ct-pages-${VERSION}`;
const ASSETS = `ct-assets-${VERSION}`;
const SHELL = ['/', '/favicon.svg', '/icon-192.png', '/manifest.webmanifest'];
const HASHED = /\.[0-9a-f]{32,}\.[a-z0-9]+$/i;
const family = (path) => path.replace(/\.[0-9a-f]{32,}(\.[a-z0-9]+)$/i, '$1'); // /js/main.<hash>.js -> /js/main.js

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const pages = await caches.open(PAGES);
    await Promise.allSettled(SHELL.map((url) => pages.add(url))); // one missing file must not block the install
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) if (name !== PAGES && name !== ASSETS) await caches.delete(name);
    await self.clients.claim();
  })());
});

const key = (url) => new Request(url.origin + url.pathname); // /?mode=slide and / share one cached page

async function page(request) {
  const url = new URL(request.url);
  const cache = await caches.open(PAGES);
  const network = fetch(request);
  const quick = await Promise.race([network.catch(() => null), new Promise((resolve) => setTimeout(() => resolve(null), 3000))]);
  if (quick && quick.ok) { cache.put(key(url), quick.clone()); return quick; }
  const saved = await cache.match(key(url));
  if (saved) return saved;
  const late = await network.catch(() => null); // slow, but nothing saved: keep waiting for the real answer
  if (late) { if (late.ok) cache.put(key(url), late.clone()); return late; }
  return (await cache.match('/')) || Response.error();
}

async function asset(request, hashed) {
  const cache = await caches.open(ASSETS);
  const saved = await cache.match(request);
  const refresh = () => fetch(request).then((res) => { if (res.ok) cache.put(request, res.clone()); return res; });
  if (saved) { if (!hashed) refresh().catch(() => {}); return saved; }
  return refresh();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname === '/sw.js') return;
  if (request.mode === 'navigate') { event.respondWith(page(request)); return; }
  if (/\.(js|json|css|svg|png|webmanifest|woff2)$/i.test(url.pathname)) event.respondWith(asset(request, HASHED.test(url.pathname)));
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'precache' || !Array.isArray(event.data.urls)) return;
  event.waitUntil((async () => {
    const urls = event.data.urls
      .map((u) => { try { return new URL(u, self.location.origin); } catch { return null; } })
      .filter((u) => u && u.origin === self.location.origin && u.pathname !== '/sw.js')
      .map((u) => u.pathname);
    const cache = await caches.open(ASSETS);
    await Promise.allSettled(urls.filter(Boolean).map(async (path) => { if (!(await cache.match(path))) await cache.add(path); }));

    // Keep the two newest versions of each hashed file (this deploy and the one before), drop the rest.
    const cached = await cache.keys();
    for (const name of new Set(urls.filter((p) => HASHED.test(p)).map(family))) {
      const same = cached.filter((req) => family(new URL(req.url).pathname) === name);
      for (const req of same.slice(0, Math.max(0, same.length - 2))) {
        if (!urls.includes(new URL(req.url).pathname)) await cache.delete(req);
      }
    }
  })());
});
