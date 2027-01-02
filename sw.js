// Prepdraw's service worker: it keeps the site's own files in the browser so the practice room opens with the Wi-Fi
// off. It is the one file allowed to call fetch and the Cache API (tools/check-no-network.js), and it uses them only
// for addresses inside its own folder on its own origin. It never reads or writes the log, the topics or the
// recordings; those stay in the page's own storage.
//
// tools/build.js writes the two lines below: FILES is the explicit list of files the site ships (pages, styles,
// fonts, icons, scripts, the manifest), and VERSION is a hash of their contents, so any change to any file makes a
// new cache and the old one is deleted. In site/ the list is empty and nothing is kept.

const VERSION = '78085a912124662a';
const FILES = ["404.html","app/","assets/fonts/barlow-500-latin.woff2","assets/fonts/barlow-600-latin.woff2","assets/fonts/gloock-400-latin.woff2","assets/icon.svg","assets/site.css","assets/tokens.css","./","js/engine/ballot.js","js/engine/bank.js","js/engine/clock.js","js/engine/export.js","js/engine/formats-data.js","js/engine/formats.js","js/engine/starter.js","js/engine/store.js","js/ui/announcer.js","js/ui/dom.js","js/ui/main.js","js/ui/motion.js","js/ui/offline.js","js/ui/recorder.js","js/ui/round.js","js/ui/sound.js","js/ui/text.js","js/ui/theme.js","js/ui/ticker.js","js/ui/timesource.js","manifest.webmanifest","privacy/"];

const CACHE = `prepdraw-${VERSION}`;
const SCOPE = new URL('./', self.location.href);

/** True for an address this worker may answer or fetch: same origin and inside its own folder. */
function mine(url) {
  return url.origin === SCOPE.origin && url.href.startsWith(SCOPE.href);
}

/** The cache key for a request: no query, no fragment, and a folder's index.html as the folder itself. */
function keyFor(url) {
  const path = url.pathname.endsWith('/index.html') ? url.pathname.slice(0, -'index.html'.length) : url.pathname;
  return new URL(path, url.origin).href;
}

/** The files the offline copy must hold, as requests inside this worker's own folder, refetched at install. */
function fileRequests() {
  return FILES.map((f) => new URL(f, SCOPE)).filter(mine).map((u) => new Request(u.href, { cache: 'reload' }));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(fileRequests());
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('prepdraw-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

// The page asks over a MessageChannel whether the offline copy is whole: every file of this version in the cache,
// the practice room among them. With repair: true a copy that misses a file is saved again first. The answer is a
// plain boolean; a cache that cannot be read at all answers false.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'offline-copy' || !event.ports[0]) return;
  event.waitUntil(
    (async () => {
      let ready = false;
      try {
        const cache = await caches.open(CACHE);
        const files = fileRequests();
        const complete = async () =>
          files.some((r) => r.url === new URL('app/', SCOPE).href) &&
          (await Promise.all(files.map((r) => cache.match(r)))).every((response) => response?.ok);
        ready = await complete();
        if (!ready && event.data.repair) {
          await cache.addAll(files);
          ready = await complete();
        }
      } catch {
        // A registered worker alone does not mean the files are there.
      }
      event.ports[0].postMessage(ready);
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  // Anything outside this folder is left to the browser, where the page's own policy refuses it.
  if (!mine(url)) return;
  event.respondWith(answer(request, url));
});

async function cached(key) {
  try {
    const cache = await caches.open(CACHE);
    return await cache.match(key);
  } catch {
    // A storage failure should not block a visit with a working connection.
    return undefined;
  }
}

async function answer(request, url) {
  const hit = await cached(keyFor(url));
  if (hit) return hit;
  try {
    return await fetch(request);
  } catch (e) {
    if (request.mode === 'navigate') {
      const missing = await cached(new URL('404.html', SCOPE).href);
      if (missing) return missing;
    }
    return Response.error();
  }
}
