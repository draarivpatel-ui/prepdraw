// Audio self-recording in headless Google Chrome (APP-PLAN section 10, M2). The microphone and the encoder are the
// stand-in from tools/e2e/fake-mic.js, because headless Chrome's fake microphone never answers on the build Mac;
// everything else is the app on the real browser. A last test runs Chrome's own fake microphone and real encoder,
// and skips itself with the reason when this machine's headless audio cannot.
//   - the microphone is asked for only when recording is turned on in Settings, never on load
//   - a speech is recorded into IndexedDB as it goes, plays back on the ballot and in the Log, downloads, and deletes
//     (with Undo), and the recording goes with its round
//   - a refused microphone, a missing one and a browser without MediaRecorder each say what happened and how to fix
//     it, and the round and the log carry on
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { browserSkip, launchChrome, watchPage } from '../tools/e2e/chrome.js';
import { click, goto, pageErrors, press, reload, trapErrors, wait } from '../tools/e2e/app.js';
import { fakeMicScript } from '../tools/e2e/fake-mic.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = browserSkip();
const AUTOPLAY = ['--autoplay-policy=no-user-gesture-required'];
const CHROME_MIC = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...AUTOPLAY];

let dir;
let srv;

before(async () => {
  if (skip) return;
  dir = await scratchDir('recording-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function open({ args = AUTOPLAY, init = fakeMicScript() } = {}) {
  const chrome = await launchChrome({ width: 1280, height: 900, extraArgs: args });
  const { page } = chrome;
  await trapErrors(page);
  if (init) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const watch = await watchPage(page);
  await goto(page, `${srv.url}app/`);
  return { chrome, page, watch };
}

const textOf = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function toSettings(page) {
  await page.evaluate(`location.hash = '#settings'`);
  await wait(page, `!document.getElementById('view-settings').hidden`);
}

/** Deals, chooses, ends prep and, unless told not to, starts the speech. */
async function toSpeech(page, { start = true } = {}) {
  await page.evaluate(`location.hash = '#round'`);
  await wait(page, `!document.getElementById('view-round').hidden`);
  if (await page.evaluate(`!document.getElementById('deck-empty').hidden`)) await click(page, '#empty-starter');
  await wait(page, `!document.getElementById('deal').disabled`);
  await click(page, '#deal');
  await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
  await click(page, '.card[data-index="0"]');
  await wait(page, `!document.getElementById('screen-prep').hidden`);
  await click(page, '#prep-finish');
  await wait(page, `!document.getElementById('screen-speech').hidden`);
  if (start) await click(page, '#speech-start');
}

const storedRecordings = (page) =>
  page.evaluate(`(async () => {
    const db = await new Promise((ok, fail) => { const r = indexedDB.open('prepdraw'); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
    const all = await new Promise((ok) => { const q = db.transaction('recordings').objectStore('recordings').getAll(); q.onsuccess = () => ok(q.result); });
    db.close();
    return all.map((r) => ({ id: r.id, roundId: r.roundId, size: r.blob.size, type: r.blob.type, partial: r.partial, durationMs: r.durationMs }));
  })()`);

/**
 * Loads and plays an audio element: the stored file decodes (its length is known), play() is accepted, and no media
 * error is raised. Whether the clock moves depends on the machine's audio (see audioRuns), so it is reported, not
 * required here.
 */
const playFor = (page, id, ms) =>
  page.evaluate(`(async () => {
    const a = document.getElementById(${JSON.stringify(id)});
    if (a.readyState < 1) await new Promise((ok) => { a.addEventListener('loadedmetadata', ok, { once: true }); a.addEventListener('error', ok, { once: true }); setTimeout(ok, 5000); });
    const play = await Promise.race([a.play().then(() => 'ok', (e) => 'refused ' + e.name), new Promise((ok) => setTimeout(() => ok('no answer'), 3000))]);
    await new Promise((ok) => setTimeout(ok, ${ms}));
    const out = { play, duration: a.duration, currentTime: a.currentTime, readyState: a.readyState, error: a.error ? a.error.code : null, src: a.src.slice(0, 5) };
    a.pause();
    return out;
  })()`);

const decoded = (p, seconds) => p.play === 'ok' && p.error === null && p.src === 'blob:' && p.readyState >= 1 && Math.abs(p.duration - seconds) < 0.25;

test('a speech is recorded as it goes, plays back on the ballot and in the Log, downloads, and deletes with Undo', { skip, timeout: 120000 }, async () => {
  const { chrome, page, watch } = await open();
  try {
    assert.deepEqual(await page.evaluate('window.__mic'), { asked: 0, open: 0 }, 'no microphone request on load');
    await toSettings(page);
    assert.equal(await page.evaluate(`document.getElementById('s-record').checked`), false, 'recording is off by default');
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    assert.deepEqual(await page.evaluate('window.__mic'), { asked: 1, open: 0 }, 'asked once, when recording was turned on, and let go');
    assert.equal(await page.evaluate(`document.getElementById('s-record-problem').hidden`), true);

    await toSpeech(page);
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`, 10000);
    assert.equal(await textOf(page, 'speech-rec'), 'Recording. The audio stays on this device.');
    // Kept as it goes: within a few seconds a partial recording is already in the database.
    await sleep(4500);
    const partial = await storedRecordings(page);
    assert.equal(partial.length, 1);
    assert.equal(partial[0].partial, true);
    assert.ok(partial[0].size > 0, `partial size ${partial[0].size}`);
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await wait(page, `!document.getElementById('ballot-audio').hidden`, 10000);
    assert.match(await textOf(page, 'ballot-rec-state'), /^0:0[4-9] recorded\. Kept on this device with this round\.$/);
    const done = await storedRecordings(page);
    assert.equal(done.length, 1);
    assert.equal(done[0].partial, false);
    assert.ok(done[0].size >= partial[0].size);
    assert.match(done[0].type, /^audio\//);
    assert.equal(await page.evaluate('window.__mic.open'), 0, 'the microphone is let go when the speech stops');
    const roundId = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`);
    assert.equal(done[0].roundId, roundId);
    const played = await playFor(page, 'ballot-audio', 1200);
    assert.ok(decoded(played, 6), `ballot playback: ${JSON.stringify(played)}`);

    // Download through Chrome's real download path.
    const folder = join(dir, 'downloads');
    await mkdir(folder, { recursive: true });
    await chrome.cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: folder, eventsEnabled: true });
    const begun = chrome.cdp.waitFor('Browser.downloadWillBegin', { timeoutMs: 15000 });
    const finished = chrome.cdp.waitFor('Browser.downloadProgress', { test: (p) => p.state === 'completed', timeoutMs: 15000 });
    await click(page, '#ballot-rec-download');
    const { suggestedFilename, guid } = await begun;
    await finished;
    assert.match(suggestedFilename, /^prepdraw-recording-\d{4}-\d\d-\d\d\.wav$/);
    assert.equal((await stat(join(folder, guid))).size, done[0].size);

    await click(page, '#ballot-rec-delete');
    await wait(page, `!document.getElementById('toast').hidden && document.getElementById('ballot-audio').hidden`);
    await page.evaluate(`document.getElementById('toast-undo').focus()`);
    await press(page, 'Enter');
    await wait(page, `!document.getElementById('ballot-audio').hidden`);
    assert.equal(await page.evaluate('document.activeElement.id'), 'ballot-audio');

    // Saved with the round; the Log plays it, deletes it, and Undo brings it back.
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    const listen = `[...document.querySelectorAll('#log-rows button')].find((b) => b.textContent === 'Listen')`;
    await wait(page, listen);
    await page.evaluate(`${listen}.click()`);
    await wait(page, `!document.getElementById('log-player').hidden`);
    assert.equal(await page.evaluate('document.activeElement.id'), 'log-player-title');
    const again = await playFor(page, 'log-audio', 1000);
    assert.ok(decoded(again, 6), `log playback: ${JSON.stringify(again)}`);
    await click(page, '#log-rec-delete');
    await wait(page, `document.getElementById('log-player').hidden && !${listen}`);
    assert.deepEqual(await storedRecordings(page), []);
    assert.equal(await textOf(page, 'toast-text'), 'Recording deleted.');
    await click(page, '#toast-undo');
    await wait(page, listen);
    assert.equal((await storedRecordings(page)).length, 1, 'Undo puts the recording back');
    // Deleting the round takes its recording with it.
    await page.evaluate(`[...document.querySelectorAll('#log-rows button')].find((b) => b.textContent === 'Delete').click()`);
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 0`);
    assert.deepEqual(await storedRecordings(page), []);
    assert.deepEqual(await pageErrors(page), []);
    assert.deepEqual(watch.requests.filter((u) => !u.startsWith(srv.url) && !u.startsWith('blob:') && !u.startsWith('data:')), []);
  } finally {
    await chrome.close();
  }
});

/** Notes, for each recording the page saves, whether its Blob was made from plain bytes only (not from other Blobs). */
const WATCH_SAVES = `(() => {
  window.__saves = [];
  const plain = new WeakSet();
  window.Blob = new Proxy(Blob, { construct(T, args) { const b = new T(...args); if ((args[0] || []).every((x) => !(x instanceof Blob))) plain.add(b); return b; } });
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value) { if (this.name === 'recordings') window.__saves.push(plain.has(value.blob)); return put.apply(this, arguments); };
})();`;

test('a recording is saved as one piece of its own bytes each time, never as a Blob made of Blobs', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await open({ init: fakeMicScript() + WATCH_SAVES });
  try {
    await toSettings(page);
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    await toSpeech(page);
    await wait(page, 'window.__saves.length === 2');
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('ballot-audio').hidden`);
    const saves = await page.evaluate('window.__saves');
    assert.ok(saves.length >= 3 && saves.every(Boolean), JSON.stringify(saves));
    const [kept] = await storedRecordings(page);
    assert.deepEqual({ size: kept.size, type: kept.type, partial: kept.partial }, { size: 44 + 6 * 8000 * 2, type: 'audio/wav', partial: false }, 'all of it, with its type');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('a reload in the middle of a recorded speech keeps what was recorded and says the recording stopped', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await open();
  try {
    await toSettings(page);
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    await toSpeech(page);
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`, 10000);
    await sleep(4500);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-speech').hidden`), false, 'the speech comes back after the reload');
    assert.equal(await textOf(page, 'speech-rec'), 'The recording stopped when the page reloaded. What was recorded before that is kept with this round.');
    const kept = await storedRecordings(page);
    assert.equal(kept.length, 1);
    assert.ok(kept[0].size > 0 && kept[0].partial === true, JSON.stringify(kept));
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('ballot-audio').hidden`, 10000);
    assert.match(await textOf(page, 'ballot-rec-state'), /recorded, up to the moment the page was reloaded or closed\./);
    const played = await playFor(page, 'ballot-audio', 800);
    assert.ok(played.play === 'ok' && played.error === null && played.readyState >= 1, `playback after reload: ${JSON.stringify(played)}`);
    // Discarding the round removes its recording once the Undo time has run out.
    await click(page, '#ballot-discard');
    await sleep(9500);
    assert.deepEqual(await storedRecordings(page), []);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a speech recorded in one never replaces the recording of the same round in the other', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await open();
  try {
    await toSettings(page);
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    await toSpeech(page, { start: false });
    // Another tab opens the same round, speaks, and saves it to the log with its recording.
    const tab = await chrome.openPage();
    await trapErrors(tab);
    await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: fakeMicScript() });
    await goto(tab, `${srv.url}app/`);
    await click(tab, '#speech-start');
    await wait(tab, `document.getElementById('speech-rec').dataset.state === 'recording'`);
    await click(tab, '#speech-stop');
    await wait(tab, `!document.getElementById('ballot-audio').hidden`);
    await click(tab, '#ballot-save');
    await wait(tab, `document.querySelectorAll('#log-rows tr').length === 1`);
    const [first] = await storedRecordings(tab);
    // Now the speech is given here too.
    await click(page, '#speech-start');
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`);
    await sleep(1500);
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('ballot-audio').hidden`);
    const both = await storedRecordings(page);
    assert.equal(both.length, 2);
    assert.deepEqual(both.find((r) => r.id === first.id), first, 'the logged round has its own recording still');
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('view-log').hidden`);
    await reload(page);
    assert.equal(await page.evaluate(`[...document.querySelectorAll('#log-rows button')].filter((b) => b.textContent === 'Listen').length`), 2);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a copy that a closed tab left is let go once the round is saved with a recording', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await open();
  try {
    await toSettings(page);
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    await toSpeech(page, { start: false });
    const tab = await chrome.openPage();
    await goto(tab, `${srv.url}app/`);
    await wait(tab, `!document.getElementById('screen-speech').hidden`);
    await tab.close();
    // The closed tab still counts as a copy, so this speech gets an id of its own.
    await click(page, '#speech-start');
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`);
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('ballot-audio').hidden`);
    await click(page, '#ballot-save');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 1`);
    const later = await chrome.openPage();
    await trapErrors(later);
    await goto(later, `${srv.url}app/`);
    assert.equal(await later.evaluate(`document.getElementById('screen-setup').hidden`), false, 'the finished round does not come back');
    assert.deepEqual(await later.evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current'))`), []);
    assert.equal((await storedRecordings(later)).length, 1, 'the logged round has its recording');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(later))], []);
  } finally {
    await chrome.close();
  }
});

test('a refused microphone leaves recording off with the reason and the way out, and the round still saves', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await open({ init: fakeMicScript({ refuse: 'NotAllowedError' }) });
  try {
    await toSettings(page);
    await click(page, '#s-record');
    await wait(page, `!document.getElementById('s-record-problem').hidden`, 10000);
    assert.equal(await page.evaluate(`document.getElementById('s-record').checked`), false);
    assert.equal(await textOf(page, 's-record-problem'), "The browser did not allow the microphone, so recording is off. To record, allow the microphone for this site in the browser's site settings, then turn recording on again.");
    assert.notEqual(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record`), true);

    // Recording was on from an earlier visit, and the microphone is refused when the speech starts: the clock runs,
    // the screen says why, and the round still saves to the log.
    await page.evaluate(`(() => { const k = 'prepdraw:v1:settings'; const s = JSON.parse(localStorage.getItem(k) || '{}'); s.record = true; localStorage.setItem(k, JSON.stringify(s)); })()`);
    await reload(page);
    await toSpeech(page);
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'problem'`, 10000);
    assert.match(await textOf(page, 'speech-rec'), /^The browser did not allow the microphone, so recording is off\./);
    assert.equal(await page.evaluate(`document.getElementById('speech-stage').dataset.standing`), 'within');
    await sleep(1200);
    assert.notEqual(await textOf(page, 'speech-clock'), '7:00', 'the speech clock runs');
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await wait(page, `!document.getElementById('ballot-rec').hidden`);
    assert.match(await textOf(page, 'ballot-rec-state'), /^No recording was kept for this speech\. The browser did not allow the microphone/);
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('no microphone, or no MediaRecorder at all, each say so in Settings', { skip, timeout: 90000 }, async () => {
  let opened = await open({ init: fakeMicScript({ refuse: 'NotFoundError' }) });
  try {
    await toSettings(opened.page);
    await click(opened.page, '#s-record');
    await wait(opened.page, `!document.getElementById('s-record-problem').hidden`, 10000);
    assert.equal(await textOf(opened.page, 's-record-problem'), 'No microphone was found, so recording is off. Connect one, then turn recording on again.');
    assert.equal(await opened.page.evaluate(`document.getElementById('s-record').checked`), false);
  } finally {
    await opened.chrome.close();
  }
  opened = await open({ init: `${fakeMicScript()} delete window.MediaRecorder;` });
  try {
    await toSettings(opened.page);
    assert.equal(await opened.page.evaluate(`document.getElementById('s-record').disabled`), true);
    assert.equal(await textOf(opened.page, 's-record-problem'), 'This browser cannot record audio, so recording is off. Everything else works as usual.');
    assert.equal(await opened.page.evaluate('window.__mic.asked'), 0);
    assert.deepEqual(await pageErrors(opened.page), []);
  } finally {
    await opened.chrome.close();
  }
});

/**
 * Why this machine's headless Chrome cannot run the real recording path, or '' when it can: its fake microphone must
 * answer within 4 seconds and a Web Audio clock must move. On the build Mac the microphone never answered.
 */
async function realAudioProblem() {
  const chrome = await launchChrome({ width: 800, height: 600, extraArgs: CHROME_MIC });
  try {
    await chrome.page.goto(`${srv.url}app/`);
    return await chrome.page.evaluate(`(async () => {
      const mic = await Promise.race([navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => { s.getTracks().forEach((t) => t.stop()); return 'ok'; }, (e) => e.name), new Promise((ok) => setTimeout(() => ok('no answer'), 4000))]);
      if (mic !== 'ok') return "headless Chrome's fake microphone gave " + mic + " on this machine";
      const c = new AudioContext(); await new Promise((ok) => setTimeout(ok, 1500)); const t = c.currentTime; c.close();
      return t > 0.5 ? '' : "headless Chrome's audio clock does not move on this machine";
    })()`);
  } finally {
    await chrome.close();
  }
}

test('with Chrome\'s own fake microphone, when this machine\'s headless audio runs, a speech records and plays', { skip, timeout: 120000 }, async (t) => {
  const problem = await realAudioProblem();
  if (problem) {
    t.skip(problem);
    return;
  }
  const { chrome, page } = await open({ args: CHROME_MIC, init: '' });
  try {
    await toSettings(page);
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`, 20000);
    await toSpeech(page);
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`, 15000);
    await sleep(3000);
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('ballot-audio').hidden`, 15000);
    const played = await playFor(page, 'ballot-audio', 1500);
    assert.ok(played.play === 'ok' && played.error === null && played.currentTime > 0.5, JSON.stringify(played));
  } finally {
    await chrome.close();
  }
});
