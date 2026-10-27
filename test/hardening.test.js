// Hardening in headless Google Chrome on the built site (the build brief's robustness bar):
//   - storage full: saving the ballot fails with the message, the round stays on screen and in storage, the log is
//     untouched and still downloads, and the save works once there is room. The database's writes are made to throw
//     the browser's own QuotaExceededError (FULL below), because Chrome's quota override (Storage.overrideQuotaForOrigin)
//     did not hold on the build Mac: with the quota set to 1 byte, writes of 300 bytes to 20 KB still went through
//     once the service worker had run. The real asynchronous abort is covered on the fake database in store.test.js.
//   - no IndexedDB: the round runs, the log is kept in local storage across a reload, and recording says why it is off
//   - the loading line: gone once the room starts, and an error with the way out when the room's scripts never start
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { chromeAvailable, launchChrome, watchPage } from '../tools/e2e/chrome.js';
import { click, goto, pageErrors, reload, seedDemoRounds, trapErrors, wait } from '../tools/e2e/app.js';
import { MESSAGES } from '../src/engine/store.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = process.env.PREPDRAW_SKIP_BROWSER === '1' ? 'PREPDRAW_SKIP_BROWSER=1' : chromeAvailable() ? false : 'Google Chrome not found';

let dir;
let srv;

before(async () => {
  if (skip) return;
  dir = await scratchDir('hardening-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function open({ init = '' } = {}) {
  const chrome = await launchChrome({ width: 1280, height: 900 });
  const { page } = chrome;
  await trapErrors(page);
  if (init) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  const watch = await watchPage(page);
  return { chrome, page, watch };
}

/** Deals, chooses, ends prep, speaks a moment and stops, so the ballot is on screen. */
async function toBallot(page) {
  if (await page.evaluate(`!document.getElementById('deck-empty').hidden`)) await click(page, '#empty-starter');
  await wait(page, `!document.getElementById('deal').disabled`);
  await click(page, '#deal');
  await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
  await click(page, '.card[data-index="0"]');
  await wait(page, `!document.getElementById('screen-prep').hidden`);
  await click(page, '#prep-finish');
  await wait(page, `!document.getElementById('screen-speech').hidden`);
  await click(page, '#speech-start');
  await new Promise((ok) => setTimeout(ok, 300));
  await click(page, '#speech-stop');
  await wait(page, `!document.getElementById('screen-ballot').hidden`);
}

/** While window.__full is true, every database write throws the browser's QuotaExceededError. */
const FULL = `window.__full = false; (() => {
  const real = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = real.apply(this, args);
    if (window.__full && args[1] === 'readwrite') {
      const store = tx.objectStore.bind(tx);
      tx.objectStore = (name) => { const os = store(name); for (const m of ['put', 'add']) os[m] = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; return os; };
    }
    return tx;
  };
})();`;

test('with storage full, saving a round fails with the message, nothing is lost, and it saves once there is room', { skip, timeout: 90000 }, async () => {
  const { chrome, page, watch } = await open({ init: FULL });
  try {
    await goto(page, `${srv.url}app/`);
    await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
    assert.equal(await page.evaluate(`document.getElementById('loading').hidden`), true, 'the loading line is gone once the room starts');
    await seedDemoRounds(page);
    await reload(page);
    await toBallot(page);
    await page.evaluate(`document.getElementById('score-analysis-3').click()`);
    await page.evaluate('window.__full = true');
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('ballot-problem').hidden`, 10000);
    assert.equal(await page.evaluate(`document.getElementById('ballot-problem').textContent`), MESSAGES.quota);
    assert.equal(await page.evaluate(`document.getElementById('screen-ballot').hidden`), false, 'the ballot stays on screen');
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).phase`), 'ballot', 'the round is still saved in progress');
    // The log is untouched and still downloads.
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden`);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 6);
    await chrome.cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' });
    await click(page, '#export-csv');
    await wait(page, `!document.getElementById('export-result').hidden`);
    assert.match(await page.evaluate(`document.getElementById('export-result').textContent`), /with 6 rounds/);
    // Room again: the same round saves, and the log has all seven.
    await page.evaluate('window.__full = false');
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 7`, 10000);
    assert.equal(await page.evaluate(`localStorage.getItem('prepdraw:v1:current')`), null);
    assert.deepEqual(await pageErrors(page), []);
    assert.deepEqual(watch.requests.filter((u) => !u.startsWith(srv.url) && !u.startsWith('blob:')), []);
  } finally {
    await chrome.close();
  }
});

test('with no IndexedDB the round runs, the log is kept in local storage, and recording says why it is off', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await open({ init: `Object.defineProperty(window, 'indexedDB', { get: () => undefined, configurable: true });` });
  try {
    await goto(page, `${srv.url}app/`);
    assert.equal(await page.evaluate(`document.getElementById('storage-warning').hidden`), true, 'nothing to warn about: the log is still kept');
    await toBallot(page);
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    assert.ok(await page.evaluate(`!!localStorage.getItem('prepdraw:v1:table:rounds')`), 'the log is in local storage');
    await reload(page);
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    assert.equal(await page.evaluate(`document.getElementById('s-record').disabled`), true);
    assert.equal(await page.evaluate(`document.getElementById('s-record-problem').textContent`), "This browser is not letting Prepdraw use its database, so a recording could not be kept and recording is off. Rounds still save.");
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('when the room\'s scripts never start, the loading line says so and gives the way out', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await open();
  try {
    await page.send('Network.setBlockedURLs', { urls: ['*/js/ui/main.js'] });
    await page.goto(`${srv.url}app/`);
    assert.equal(await page.evaluate(`document.getElementById('loading').textContent`), 'Opening the practice room.');
    await wait(page, `document.getElementById('loading').dataset.tone === 'error'`, 15000);
    assert.equal(
      await page.evaluate(`document.getElementById('loading').textContent`),
      'The practice room did not start. Reload the page. If it still does not start, this browser may not run the scripts Prepdraw needs; try a current Chrome, Edge, Firefox or Safari.',
    );
  } finally {
    await chrome.close();
  }
});

test('a refresh at every stage brings the round back where it was: the draw, the speech and a half-scored ballot', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await open();
  try {
    await goto(page, `${srv.url}app/`);
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    const cards = `[...document.querySelectorAll('.card .card-text')].map((e) => e.textContent)`;
    const dealt = await page.evaluate(cards);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-draw').hidden`), false, 'the draw comes back');
    assert.deepEqual(await page.evaluate(cards), dealt, 'the same five cards');
    assert.match(await page.evaluate(`document.getElementById('decision').textContent`), /^Decision cue: choose within (1:00|0:5\d)\./);
    await click(page, '.card[data-index="3"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    await click(page, '#speech-start');
    await new Promise((ok) => setTimeout(ok, 1500));
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-speech').hidden`), false, 'the speech comes back');
    assert.equal(await page.evaluate(`document.getElementById('speech-stop').hidden`), false, 'still running, Stop showing');
    const clock = await page.evaluate(`document.getElementById('speech-clock').textContent`);
    assert.ok(['6:59', '6:58', '6:57'].includes(clock), `the speech clock kept running through the refresh: ${clock}`);
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await page.evaluate(`(() => { document.getElementById('score-body-4').click(); const n = document.getElementById('b-notes'); n.value = 'Invented note kept across a refresh.'; n.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-ballot').hidden`), false, 'the ballot comes back');
    assert.equal(await page.evaluate(`document.getElementById('score-body-4').checked`), true);
    assert.equal(await page.evaluate(`document.getElementById('b-notes').value`), 'Invented note kept across a refresh.');
    assert.equal(await page.evaluate(`document.getElementById('ballot-format').textContent.endsWith(${JSON.stringify(dealt[3])})`), true, 'the chosen topic');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});
