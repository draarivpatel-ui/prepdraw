// The Log's tools in headless Google Chrome on the built site: JSON and CSV downloads (real files through the
// browser's download path, local dates and the reader's date in the file name), and Delete all, which asks first
// and then leaves nothing of Prepdraw's in the browser: database, local storage, caches and the service worker.
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { browserSkip, launchChrome, watchPage } from '../tools/e2e/chrome.js';
import { click, goto, pageErrors, press, reload, seedDemoRounds, trapErrors, wait } from '../tools/e2e/app.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = browserSkip();
const ZONE = 'America/Chicago';

let dir;
let srv;

before(async () => {
  if (skip) return;
  dir = await scratchDir('logtools-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function openRoomWithRounds() {
  const chrome = await launchChrome({ width: 1280, height: 900 });
  const { page } = chrome;
  await trapErrors(page);
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await page.send('Emulation.setTimezoneOverride', { timezoneId: ZONE });
  await page.send('Emulation.setLocaleOverride', { locale: 'en-US' });
  const watch = await watchPage(page);
  await goto(page, `${srv.url}app/`);
  await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
  await seedDemoRounds(page);
  await reload(page);
  await page.evaluate(`location.hash = '#log'`);
  await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 6`);
  return { chrome, page, watch };
}

/** Clicks a download button and returns the file's suggested name and its bytes as text. */
async function downloadVia(chrome, page, selector, folder) {
  await chrome.cdp.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: folder, eventsEnabled: true });
  const begun = chrome.cdp.waitFor('Browser.downloadWillBegin', { timeoutMs: 15000 });
  const done = chrome.cdp.waitFor('Browser.downloadProgress', { test: (p) => p.state === 'completed', timeoutMs: 15000 });
  await click(page, selector);
  const { suggestedFilename, guid } = await begun;
  await done;
  return { name: suggestedFilename, text: await readFile(join(folder, guid), 'utf8') };
}

const localDay = (d) => new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: ZONE }).format(d);

test('Log redraw keeps Scores open on the same rounds after Delete and Undo', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoomWithRounds();
  try {
    const openDates = () => page.evaluate(`[...document.querySelectorAll('#log-rows details[open]')].map((d) => d.closest('tr').querySelector('time').dateTime)`);
    await click(page, '#log-rows tr:nth-child(2) summary');
    await click(page, '#log-rows tr:last-child summary');
    const dates = await openDates();
    assert.equal(dates.length, 2);
    await click(page, '#log-rows button[aria-label^="Delete the round"]');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 5`);
    assert.deepEqual(await openDates(), dates);
    await click(page, '#log-rows tr:first-child summary');
    await click(page, '#toast-undo');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 6`);
    assert.deepEqual(await openDates(), dates.slice(1));
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('the Log downloads JSON and CSV files, with local dates and the reader\'s date in the name', { skip, timeout: 90000 }, async () => {
  const { chrome, page, watch } = await openRoomWithRounds();
  const folder = join(dir, 'downloads');
  await mkdir(folder, { recursive: true });
  try {
    const json = await downloadVia(chrome, page, '#export-json', folder);
    assert.equal(json.name, `prepdraw-log-${localDay(new Date())}.json`);
    const data = JSON.parse(json.text);
    assert.equal(data.app, 'Prepdraw');
    assert.equal(data.rounds.length, 6);
    assert.ok(data.rounds.every((r) => r.demo === true));
    assert.match(await page.evaluate(`document.getElementById('export-result').textContent`), /^Your browser is saving prepdraw-log-\d{4}-\d\d-\d\d\.json, with 6 rounds\./);

    const csv = await downloadVia(chrome, page, '#export-csv', folder);
    assert.equal(csv.name, `prepdraw-log-${localDay(new Date())}.csv`);
    assert.ok(csv.text.startsWith('\uFEFFDate (local),Started (UTC),Format,Topic,'), csv.text.slice(0, 80));
    const rows = csv.text.slice(1).split('\r\n').filter(Boolean);
    assert.equal(rows.length, 7, 'a header and six rounds');
    // The newest round's local date and time, as the reader in Texas reads it.
    const newest = data.rounds.map((r) => r.at).sort().at(-1);
    const stamp = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: ZONE }).format(new Date(newest)).replace(',', '');
    assert.ok(rows[1].startsWith(`${stamp},${newest},`), `${rows[1]} should start with ${stamp}`);
    assert.ok(rows.some((r) => r.includes(',Over 7:00 by 0:13,')), 'the overtime words are in the CSV');
    assert.deepEqual(await pageErrors(page), []);
    assert.deepEqual(watch.requests.filter((u) => !u.startsWith(srv.url) && !u.startsWith('blob:')), []);
  } finally {
    await chrome.close();
  }
});

test('Download shown topics saves the current questions in order after filtering, removal and Undo', { skip, timeout: 60000 }, async () => {
  const chrome = await launchChrome({ width: 320, height: 900 });
  const { page } = chrome;
  try {
    const folder = join(dir, 'topics');
    await mkdir(folder);
    await trapErrors(page);
    await goto(page, `${srv.url}app/#topics`);
    const disabled = () => page.evaluate(`document.getElementById('t-download').disabled`);
    assert.equal(await disabled(), true);
    const add = async (tag, questions) => {
      await page.evaluate(`document.getElementById('t-tags').value = ${JSON.stringify(tag)}`);
      await page.evaluate(`document.getElementById('t-paste').value = ${JSON.stringify(questions.join('\n'))}`);
      await click(page, '#t-add');
      await wait(page, `!document.getElementById('t-paste').value`);
    };
    const check = async (expected) => {
      const shown = await page.evaluate(`[...document.querySelectorAll('#t-list li > div > span')].map((s) => s.textContent)`);
      assert.deepEqual(shown, expected);
      assert.deepEqual(await downloadVia(chrome, page, '#t-download', folder), {
        name: 'prepdraw-topics.txt', text: expected.join('\n') + '\n',
      });
    };
    const first = 'Will caf\u00e9s stay open later?';
    const second = 'Can buses run more often?';
    const other = 'Will trade grow?';
    await add('domestic', [first, second]);
    await add('international', [other]);
    assert.equal(await disabled(), false);
    await check([first, second, other]);
    await page.evaluate(`(() => {
      const filter = document.getElementById('t-filter');
      filter.focus();
      filter.value = 'domestic';
      filter.dispatchEvent(new Event('change'));
    })()`);
    await press(page, 'Tab');
    assert.equal(await page.evaluate('document.activeElement.id'), 't-download');
    await check([first, second]);
    assert.equal(await page.evaluate('document.activeElement.id'), 't-download');
    const remove = async (question) => {
      await click(page, '#t-list li:first-child button');
      await wait(page, `!document.getElementById('t-list').textContent.includes(${JSON.stringify(question)}) && !document.getElementById('toast').hidden`);
    };
    await remove(first);
    await check([second]);
    await click(page, '#toast-undo');
    await wait(page, `document.querySelectorAll('#t-list li').length === 2`);
    await check([first, second]);
    await remove(first);
    await remove(second); // The last domestic topic is gone, so the filter returns to All topics.
    await check([other]);
    await remove(other);
    assert.equal(await disabled(), true);
    assert.equal(await page.evaluate('document.activeElement.id'), 't-paste');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Delete all warns when the saved log is in a database that would not open', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await openRoomWithRounds();
  try {
    const { identifier } = await page.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `IDBFactory.prototype.open = () => { throw new DOMException('Unavailable', 'InvalidStateError'); };`,
    });
    await reload(page);
    await click(page, '#wipe');
    await wait(page, `!document.getElementById('wipe-confirm').hidden`);
    await click(page, '#wipe-yes');
    await wait(page, `!document.getElementById('wipe-result').hidden`, 15000);
    assert.match(await page.evaluate(`document.getElementById('wipe-result').textContent`), /cannot reach the browser database.*Clear this site's data to be sure/);
    await page.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    await reload(page);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 6);
  } finally {
    await chrome.close();
  }
});

test('Delete all asks first, then leaves nothing of Prepdraw in the browser and says so', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await openRoomWithRounds();
  try {
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    await click(page, '#t-starter');
    await wait(page, `/^40 topics/.test(document.getElementById('topics-count').textContent)`);
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    await click(page, 'input[name="theme"][value="dark"]');
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden`);

    // First press: it asks, with the counts, and the safe answer has focus. Keep everything changes nothing.
    await click(page, '#wipe');
    await wait(page, `!document.getElementById('wipe-confirm').hidden`);
    assert.equal(await page.evaluate(`document.getElementById('wipe-what').textContent`), 'This deletes 6 rounds, 0 recordings, 40 topics, your settings, any round in progress and the offline copy from this browser. It cannot be undone.');
    assert.equal(await page.evaluate('document.activeElement.id'), 'wipe-no');
    await click(page, '#wipe-no');
    assert.equal(await page.evaluate(`document.getElementById('wipe-confirm').hidden`), true);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 6);

    await click(page, '#wipe');
    await wait(page, `!document.getElementById('wipe-confirm').hidden`);
    await click(page, '#wipe-yes');
    await wait(page, `!document.getElementById('wipe-result').hidden`, 15000);
    assert.equal(
      await page.evaluate(`document.getElementById('wipe-result').textContent`),
      'Everything Prepdraw kept in this browser is deleted: 6 rounds, 0 recordings, 40 topics, your settings and the offline copy. Reload with a connection to use it offline again.',
    );
    const left = await page.evaluate(`(async () => {
      const db = await new Promise((ok, fail) => { const r = indexedDB.open('prepdraw'); r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
      const count = (name) => new Promise((ok) => { const q = db.transaction(name).objectStore(name).count(); q.onsuccess = () => ok(q.result); });
      const rows = { rounds: await count('rounds'), topics: await count('topics'), recordings: await count('recordings') };
      db.close();
      return {
        rows,
        keys: Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:')),
        caches: (await caches.keys()).filter((k) => k.startsWith('prepdraw-')),
        workers: (await navigator.serviceWorker.getRegistrations()).length,
        theme: document.documentElement.getAttribute('data-theme'),
        offline: document.getElementById('s-offline-state').textContent,
        focus: document.activeElement.id,
      };
    })()`);
    assert.deepEqual(left, {
      rows: { rounds: 0, topics: 0, recordings: 0 },
      keys: [],
      caches: [],
      workers: 0,
      theme: null,
      offline: 'The offline copy was deleted. Reload this page with a connection to save it again.',
      focus: 'log-title',
    });
    assert.equal(await page.evaluate(`document.getElementById('log-empty').hidden`), false, 'the log shows its empty state');
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('screen-setup').hidden`);
    assert.equal(await page.evaluate(`document.getElementById('deck-empty').hidden`), false, 'the topic bank is empty');
    // A reload with the server up brings the offline copy back.
    await reload(page);
    await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});
