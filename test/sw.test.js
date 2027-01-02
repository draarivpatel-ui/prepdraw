// The service worker's own code (site/sw.js), run in Node against fake caches and a fake fetch: it keeps only the
// files the build listed, inside its own folder on its own origin; it answers from its cache; it leaves every
// other address to the browser and never fetches one; it removes older Prepdraw caches and nobody else's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import vm from 'node:vm';
import { REPO_ROOT } from './helpers/formats.js';
import { checkOffline, forget, keepOffline } from '../src/ui/offline.js';

const SOURCE = await readFile(join(REPO_ROOT, 'site', 'sw.js'), 'utf8');
const ORIGIN = 'https://example.org';
const SW_URL = `${ORIGIN}/prepdraw/sw.js`;

test('an update replaces a worker that cannot answer the offline check', async (t) => {
  const scope = new URL('./', SW_URL).href;
  const asked = [];
  const reg = {
    scope,
    active: { postMessage() { asked.push('old'); } },
    async update() {
      const next = new EventTarget();
      next.state = 'installing';
      reg.installing = next;
      next.postMessage = (msg, ports) => {
        asked.push(msg);
        ports[0].postMessage(true);
      };
      setTimeout(() => {
        reg.installing = null;
        reg.active = next;
        next.state = 'activated';
        next.dispatchEvent(new Event('statechange'));
      }, 10);
    },
  };
  const sw = { register: async () => reg, getRegistration: async () => reg };
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: sw });
  globalThis.location = new URL('app/#settings', SW_URL);
  t.after(() => {
    delete navigator.serviceWorker;
    delete globalThis.location;
  });
  assert.equal(await keepOffline(500), 'ready');
  assert.deepEqual(asked, [{ type: 'offline-copy', repair: true }]);
});

test('a first worker that is still saving at the time limit is not called a failure', async (t) => {
  for (const [state, expected] of [['installing', 'unknown'], ['redundant', 'failed']]) {
    const worker = Object.assign(new EventTarget(), { state });
    const reg = { scope: SW_URL.replace('sw.js', ''), active: null, waiting: null, installing: worker };
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { register: async () => reg, getRegistration: async () => reg } });
    globalThis.location = new URL('app/#settings', SW_URL);
    t.after(() => {
      delete navigator.serviceWorker;
      delete globalThis.location;
    });
    assert.equal(await keepOffline(30), expected);
    // The browser lets go of a worker that failed; Settings asks again when it opens.
    if (state === 'redundant') reg.installing = null;
    assert.equal(await checkOffline(), expected);
  }
});

test('Delete all unregisters only the worker for the practice room', async (t) => {
  const removed = [];
  const registrations = ['/', '/prepdraw/', '/prepdraw/other/', '/another-app/'].map((path) => ({
    scope: ORIGIN + path,
    async unregister() {
      removed.push(path);
      return true;
    },
  }));
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistrations: async () => registrations } });
  globalThis.location = new URL('app/#log', SW_URL);
  t.after(() => {
    delete navigator.serviceWorker;
    delete globalThis.location;
  });
  assert.equal(await forget(), true);
  assert.deepEqual(removed, ['/prepdraw/']);
});

/** Loads the worker with a file list, fake caches and fetch, and returns its event handlers and the fakes. */
function loadWorker(files, { existing = [] } = {}) {
  const src = SOURCE.replace("const VERSION = 'dev';", "const VERSION = 'test1';").replace('const FILES = [];', `const FILES = ${JSON.stringify(files)};`);
  /** @type {Map<string, Map<string, any>>} */
  const store = new Map(existing.map((n) => [n, new Map()]));
  const fetched = [];
  const handlers = {};
  const cacheFor = (name) => {
    if (!store.has(name)) store.set(name, new Map());
    const m = /** @type {Map<string, any>} */ (store.get(name));
    return {
      async addAll(reqs) {
        for (const r of reqs) {
          fetched.push(r.url);
          m.set(r.url, { body: `file ${r.url}` });
        }
      },
      async match(key) {
        return m.get(typeof key === 'string' ? key : key.url);
      },
    };
  };
  const context = {
    URL,
    Request: class {
      constructor(url, init) {
        this.url = url;
        this.init = init;
      }
    },
    Response: { error: () => ({ error: true }) },
    caches: {
      open: async (n) => cacheFor(n),
      keys: async () => [...store.keys()],
      delete: async (n) => store.delete(n),
    },
    fetch: async (req) => {
      fetched.push(typeof req === 'string' ? req : req.url);
      throw new TypeError('offline');
    },
    self: {
      location: new URL(SW_URL),
      addEventListener: (type, fn) => {
        handlers[type] = fn;
      },
      skipWaiting: async () => undefined,
      clients: { claim: async () => undefined },
    },
  };
  vm.runInNewContext(src, context, { filename: 'sw.js' });
  return { handlers, store, fetched, context };
}

async function fire(handler, event) {
  let waited = null;
  let answered = null;
  handler({ ...event, waitUntil: (p) => (waited = p), respondWith: (p) => (answered = p) });
  if (waited) await waited;
  return answered ? await answered : null;
}

test('install keeps exactly the listed files, each inside the worker\'s folder', async () => {
  const w = loadWorker(['./', 'app/', 'assets/site.css', 'js/ui/main.js']);
  await fire(w.handlers.install, {});
  assert.deepEqual(w.fetched, [`${ORIGIN}/prepdraw/`, `${ORIGIN}/prepdraw/app/`, `${ORIGIN}/prepdraw/assets/site.css`, `${ORIGIN}/prepdraw/js/ui/main.js`]);
  assert.deepEqual([...w.store.keys()], ['prepdraw-test1']);
});

test('a listed address that would leave the folder or the origin is dropped, never fetched', async () => {
  const w = loadWorker(['./', '../outside.html', 'https://elsewhere.example/x.js', '//elsewhere.example/y.js', 'app/']);
  await fire(w.handlers.install, {});
  assert.deepEqual(w.fetched, [`${ORIGIN}/prepdraw/`, `${ORIGIN}/prepdraw/app/`]);
});

test('requests are answered from the cache; a folder\'s index.html and a query string find the same file', async () => {
  const w = loadWorker(['./', 'app/', 'assets/site.css']);
  await fire(w.handlers.install, {});
  w.fetched.length = 0;
  for (const url of [`${ORIGIN}/prepdraw/app/`, `${ORIGIN}/prepdraw/app/index.html`, `${ORIGIN}/prepdraw/app/?from=home`, `${ORIGIN}/prepdraw/assets/site.css`]) {
    const res = await fire(w.handlers.fetch, { request: { url, method: 'GET', mode: 'navigate' } });
    assert.ok(res && res.body, url);
  }
  assert.deepEqual(w.fetched, [], 'nothing fetched while the cache has the file');
});

test('a cache read failure does not block the room while online', async () => {
  const w = loadWorker(['app/']);
  await fire(w.handlers.install, {});
  const request = { url: `${ORIGIN}/prepdraw/app/`, method: 'GET', mode: 'navigate' };
  w.context.fetch = async (req) => ({ body: `online ${req.url}` });
  const fail = async () => { throw new Error('Cache storage unavailable'); };
  for (const open of [fail, async () => ({ match: fail })]) {
    w.context.caches.open = open;
    const response = await fire(w.handlers.fetch, { request });
    assert.equal(response.body, `online ${request.url}`);
  }
});

test('outside addresses and other methods are left alone: no answer, no fetch', async () => {
  const w = loadWorker(['./']);
  await fire(w.handlers.install, {});
  w.fetched.length = 0;
  for (const [url, method] of [
    ['https://elsewhere.example/tracker.js', 'GET'],
    [`${ORIGIN}/other-site/page.html`, 'GET'],
    [`${ORIGIN}/prepdraw-canary/secret.txt`, 'GET'],
    [`${ORIGIN}/prepdraw/app/`, 'POST'],
  ]) {
    let answered = false;
    w.handlers.fetch({ request: { url, method, mode: 'no-cors' }, respondWith: () => (answered = true), waitUntil: () => undefined });
    assert.equal(answered, false, `${method} ${url}`);
  }
  assert.deepEqual(w.fetched, []);
});

test('an unlisted address inside the folder is fetched from its own origin, and offline a page shows the 404 page', async () => {
  const w = loadWorker(['./', '404.html']);
  await fire(w.handlers.install, {});
  w.fetched.length = 0;
  const page = await fire(w.handlers.fetch, { request: { url: `${ORIGIN}/prepdraw/no/such/page`, method: 'GET', mode: 'navigate' } });
  assert.equal(page.body, `file ${ORIGIN}/prepdraw/404.html`);
  const img = await fire(w.handlers.fetch, { request: { url: `${ORIGIN}/prepdraw/assets/missing.png`, method: 'GET', mode: 'no-cors' } });
  assert.deepEqual(img, { error: true });
  assert.deepEqual(w.fetched, [`${ORIGIN}/prepdraw/no/such/page`, `${ORIGIN}/prepdraw/assets/missing.png`]);
});

test('activate removes older Prepdraw caches and leaves other caches alone', async () => {
  const w = loadWorker(['./'], { existing: ['prepdraw-old0', 'prepdraw-old1', 'another-app-v3'] });
  await fire(w.handlers.install, {});
  await fire(w.handlers.activate, {});
  assert.deepEqual([...w.store.keys()].sort(), ['another-app-v3', 'prepdraw-test1']);
});
