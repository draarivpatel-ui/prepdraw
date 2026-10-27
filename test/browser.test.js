// Runs the built site in headless Google Chrome under the real headers: the page loads clean, the policy really
// blocks network calls, the store round-trips on the real IndexedDB and localStorage (also across a reload), Chrome's
// decoder reads a Windows text topic file, and a short real-time clock run ends on time. Skipped when Chrome is
// missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { chromeAvailable, launchChrome, watchPage } from '../tools/e2e/chrome.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = process.env.PREPDRAW_SKIP_BROWSER === '1' ? 'PREPDRAW_SKIP_BROWSER=1' : chromeAvailable() ? false : 'Google Chrome not found';

let dir;
let srv;
let chrome;
let watch;
/** Every request that reached the preview server, as "METHOD path". */
const hits = [];

before(async () => {
  if (skip) return;
  dir = await scratchDir('browser-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0, onRequest: (m, p) => hits.push(`${m} ${p}`) });
  chrome = await launchChrome({ width: 1280, height: 900 });
  watch = await watchPage(chrome.page);
  await chrome.page.goto(`${srv.url}app/`);
});

after(async () => {
  if (chrome) await chrome.close();
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

test('the practice room loads with no errors and no request outside its own server', { skip }, async () => {
  await chrome.page.evaluate(`new Promise((ok) => { const t = () => (document.documentElement.dataset.ready ? ok(1) : setTimeout(t, 20)); t(); })`);
  assert.equal(await chrome.page.evaluate('document.documentElement.dataset.ready'), 'true');
  const formats = await chrome.page.evaluate('document.querySelectorAll("#format-list input[type=radio]").length');
  assert.equal(formats, 7, 'six league presets and Custom');
  // The UIL rules panel: every rule has its source, except UIL time signals, the one rule nobody could read.
  const unverified = await chrome.page.evaluate('[...document.querySelectorAll("#rules-body .unverified")].map((e) => e.textContent)');
  assert.deepEqual(unverified, ["Unverified, check your league's rules"]);
  const rels = await chrome.page.evaluate('[...document.querySelectorAll("#rules-body a")].map((a) => a.rel)');
  assert.ok(rels.length >= 1 && rels.every((r) => r === 'noopener noreferrer'), rels.join(','));
  assert.ok(await chrome.page.evaluate('document.body.innerText.includes("not affiliated with or endorsed by UIL, the NSDA or TFA")'));
  assert.deepEqual(watch.errors, []);
  assert.deepEqual(watch.requests.filter((u) => !u.startsWith(srv.url)), []);
});

test('the policy blocks fetch, XMLHttpRequest and sendBeacon at run time, even to its own server', { skip }, async () => {
  const blocked = [];
  const off = chrome.page.on((msg) => {
    if (msg.method === 'Network.loadingFailed' && msg.params.blockedReason) blocked.push(msg.params.blockedReason);
  });
  // The service worker keeps the site's files right after the first load (its own requests, under its own policy,
  // D31); let it finish so only what the page itself tries is counted.
  await chrome.page.evaluate(`new Promise((ok) => { const t0 = Date.now(); const look = () => (['ready', 'failed', 'unsupported'].includes(document.documentElement.dataset.offline) || Date.now() - t0 > 15000 ? ok() : setTimeout(look, 50)); look(); })`);
  assert.equal(await chrome.page.evaluate('document.documentElement.dataset.offline'), 'ready');
  const before = hits.length;
  const r = await chrome.page.evaluate(`(async () => {
    const out = {};
    try { await fetch('../index.html'); out.fetch = 'allowed'; } catch { out.fetch = 'blocked'; }
    out.xhr = await new Promise((ok) => { const x = new XMLHttpRequest(); x.onload = () => ok('allowed'); x.onerror = () => ok('blocked'); try { x.open('GET', '../index.html'); x.send(); } catch { ok('blocked'); } });
    try { out.beacon = navigator.sendBeacon('../index.html', 'x') ? 'queued' : 'refused'; } catch { out.beacon = 'refused'; }
    return out;
  })()`);
  assert.equal(r.fetch, 'blocked');
  assert.equal(r.xhr, 'blocked');
  // sendBeacon may report "queued" and then be blocked by the policy; what matters is that no request reaches the server.
  await new Promise((ok) => setTimeout(ok, 500));
  off();
  assert.deepEqual(hits.slice(before), [], 'no request reached the server');
  // Chrome reports at least the fetch as blocked by the policy (an XMLHttpRequest is refused before it is a request).
  assert.ok(blocked.length >= 1 && blocked.every((x) => x === 'csp'), `blocked reasons: ${blocked.join(', ')}`);
});

test('the store round-trips on the real IndexedDB and localStorage, across a reload', { skip }, async () => {
  const setup = `(async () => {
    const S = await import(new URL('../js/engine/store.js', location.href).href);
    const B = await import(new URL('../js/engine/ballot.js', location.href).href);
    const F = await import(new URL('../js/engine/formats.js', location.href).href);
    const data = (await import(new URL('../js/engine/formats-data.js', location.href).href)).default;
    return { S, B, F, data };
  })()`;
  const added = await chrome.page.evaluate(`(async () => {
    const { S, B, F, data } = await ${setup};
    const store = await S.openStore({ storage: localStorage, indexedDB, caches });
    const ballot = B.setScore(B.emptyBallot(data.ballot.categories), 'analysis', 4, data.ballot.scale);
    const rec = B.makeRoundRecord({ id: 'browserround1', at: '2026-10-01T18:00:00Z', preset: F.getPreset(data, 'tfa-ix'),
      topic: 'An invented practice question?', prepUsedMs: 1799000, speechMs: 452000, ballot, demo: true });
    await store.rounds.add(rec);
    await store.recordings.put({ id: 'rec1', roundId: rec.id, blob: new Blob([new Uint8Array(2048)], { type: 'audio/webm' }), mime: 'audio/webm', durationMs: 1000 });
    store.settings.set({ chime: false });
    const list = await store.rounds.list();
    store.close();
    return { status: store.status, ids: list.map((r) => r.id), overLimit: list[0].overLimit };
  })()`);
  assert.equal(added.status.log, 'indexeddb');
  assert.equal(added.status.settings, 'localstorage');
  assert.deepEqual(added.ids, ['browserround1']);
  assert.equal(added.overLimit, true, '452 s is past 7:00 plus the 30-second grace');

  await chrome.page.goto(`${srv.url}app/`);
  const after = await chrome.page.evaluate(`(async () => {
    const { S } = await ${setup};
    const store = await S.openStore({ storage: localStorage, indexedDB, caches });
    const list = await store.rounds.list();
    const rec = await store.recordings.get('rec1');
    const settings = store.settings.get({ chime: true });
    const wiped = await store.wipeAll();
    const empty = (await store.rounds.list()).length + (await store.recordings.list()).length;
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(S.PREFIX)).length;
    store.close();
    return { ids: list.map((r) => r.id), blobSize: rec && rec.blob.size, settings, wiped, empty, keys };
  })()`);
  assert.deepEqual(after.ids, ['browserround1']);
  assert.equal(after.blobSize, 2048);
  assert.deepEqual(after.settings, { chime: false });
  assert.deepEqual(after.wiped, { ok: true, failed: [] });
  assert.equal(after.empty, 0);
  assert.equal(after.keys, 0);
});

test('rounds and topics a localStorage fallback kept are moved into IndexedDB when it opens, and none is lost', { skip }, async () => {
  const r = await chrome.page.evaluate(`(async () => {
    const S = await import(new URL('../js/engine/store.js', location.href).href);
    const B = await import(new URL('../js/engine/ballot.js', location.href).href);
    const F = await import(new URL('../js/engine/formats.js', location.href).href);
    const data = (await import(new URL('../js/engine/formats-data.js', location.href).href)).default;
    const make = (id, topic) => B.makeRoundRecord({ id, at: '2026-10-02T18:00:00Z', preset: F.getPreset(data, 'uil-informative'), topic, prepUsedMs: 1700000, speechMs: 400000, ballot: B.emptyBallot(data.ballot.categories), demo: true });
    // An earlier visit with the database closed: two rounds and one topic in the fallback tables.
    const dbName = 'prepdraw-merge-test';
    const first = await S.openStore({ storage: localStorage, indexedDB, dbName });
    await first.rounds.add(make('kept-in-db', 'Already in the database?'));
    first.close();
    localStorage.setItem(S.PREFIX + 'table:rounds', JSON.stringify({ 'fallback-1': make('fallback-1', 'Saved while the database was closed?'), 'kept-in-db': make('kept-in-db', 'An older copy that must not win?') }));
    localStorage.setItem(S.PREFIX + 'table:topics', JSON.stringify({ t1: { id: 't1', text: 'An invented fallback topic?', tags: ['informative'] } }));
    const store = await S.openStore({ storage: localStorage, indexedDB, dbName });
    const list = await store.rounds.list();
    const topics = await store.topics.list();
    const out = { merged: store.status.merged, problem: store.status.mergeProblem, ids: list.map((x) => x.id).sort(), kept: list.find((x) => x.id === 'kept-in-db').topic, topics: topics.map((t) => t.text), left: [localStorage.getItem(S.PREFIX + 'table:rounds'), localStorage.getItem(S.PREFIX + 'table:topics')] };
    store.close();
    await new Promise((ok) => { const d = indexedDB.deleteDatabase(dbName); d.onsuccess = d.onerror = d.onblocked = () => ok(); });
    return out;
  })()`);
  assert.deepEqual(r.merged, { rounds: 1, topics: 1, waiting: 0 });
  assert.equal(r.problem, null);
  assert.deepEqual(r.ids, ['fallback-1', 'kept-in-db']);
  assert.equal(r.kept, 'Already in the database?', 'the database copy wins over an older fallback copy');
  assert.deepEqual(r.topics, ['An invented fallback topic?']);
  assert.deepEqual(r.left, [null, null], 'the fallback tables are removed once the database has them');
});

test('Chrome reads a Windows text topic file with its curly quotes and the notice (review B1)', { skip }, async () => {
  const errorsBefore = watch.errors.length;
  const r = await chrome.page.evaluate(`(async () => {
    const bank = await import(new URL('../js/engine/bank.js', location.href).href);
    const out = {};
    try { new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array([0x92])); out.fatal = 'no error'; } catch (e) { out.fatal = e.name; }
    const w = bank.readTopicFile(new Uint8Array([0x57, 0x68, 0x61, 0x74, 0x92, 0x73, 0x20, 0x6e, 0x65, 0x78, 0x74, 0x3f]));
    out.text = w.text;
    out.encoding = w.encoding;
    out.code = w.notice && w.notice.code;
    out.quotes = bank.decodeTopicFile(new Uint8Array([0x93, 0x46, 0x65, 0x64, 0x94, 0x20, 0x96]));
    out.clean = bank.readTopicFile(new TextEncoder().encode('Caf\\u00E9?')).notice;
    return out;
  })()`);
  assert.equal(r.fatal, 'TypeError', 'Chrome has a strict UTF-8 decoder');
  assert.equal(r.text, 'What\u2019s next?');
  assert.equal(r.encoding, 'windows-1252');
  assert.equal(r.code, 'windows-1252');
  assert.equal(r.quotes, '\u201CFed\u201D \u2013');
  assert.equal(r.clean, null);
  assert.deepEqual(watch.errors.slice(errorsBefore), [], 'no page error while reading');
});

test('a 3-second real-time run ends within 100 ms of the wall clock', { skip }, async () => {
  const r = await chrome.page.evaluate(`(async () => {
    const clock = await import(new URL('../js/engine/clock.js', location.href).href);
    const { runTicker } = await import(new URL('../js/ui/ticker.js', location.href).href);
    const now = () => performance.timeOrigin + performance.now();
    return await new Promise((resolve) => {
      const p0 = performance.now();
      const shown = [];
      runTicker(clock.start(clock.createTimer({ durationMs: 3000 }), now()), {
        now,
        onTick: (v) => shown.push(v.countdown),
        onEnd: () => resolve({ ms: performance.now() - p0, shown }),
      });
    });
  })()`);
  assert.ok(Math.abs(r.ms - 3000) <= 100, `ended after ${r.ms} ms`);
  assert.deepEqual(r.shown, ['0:03', '0:02', '0:01', '0:00']);
});
