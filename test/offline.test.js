// Offline, in headless Google Chrome on the built site under the real headers (APP-PLAN section 10, M2):
//   - after one load the service worker has kept exactly the files the build listed, and the app is installable
//   - with the network emulated offline, and then with the server shut down altogether, the practice room still
//     loads and runs a full round (draw, choose, prep to 0:00, speech past the limit, ballot saved, log), and the
//     home and privacy pages still open
//   - a canary folder of invented secrets inside the served folder and another beside it are never requested
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { chromeAvailable, launchChrome, watchPage } from '../tools/e2e/chrome.js';
import { click, goto, pageErrors, reload, shiftRound, trapErrors, wait } from '../tools/e2e/app.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = process.env.PREPDRAW_SKIP_BROWSER === '1' ? 'PREPDRAW_SKIP_BROWSER=1' : chromeAvailable() ? false : 'Google Chrome not found';
const CANARY = 'INVENTED-CANARY-0000, not a real secret';

let dir;
let out;
/** @type {string[]} */
const requests = [];

before(async () => {
  if (skip) return;
  dir = await scratchDir('offline-test');
  ({ out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') }));
  await mkdir(join(out, 'canary'), { recursive: true });
  await writeFile(join(out, 'canary', 'secrets.env'), `API_TOKEN=${CANARY}\n`);
  await mkdir(join(dir, 'canary-beside'), { recursive: true });
  await writeFile(join(dir, 'canary-beside', 'secrets.env'), `API_TOKEN=${CANARY}\n`);
});

after(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

test('after one load the room works offline: a full round with the network cut and then with the server gone', { skip, timeout: 180000 }, async () => {
  const srv = await startServer({ root: out, port: 0, onRequest: (method, path) => requests.push(`${method} ${path}`) });
  let open = true;
  const chrome = await launchChrome({ width: 1280, height: 900 });
  const { page } = chrome;
  try {
    await trapErrors(page);
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const watch = await watchPage(page);
    await goto(page, `${srv.url}app/`);
    await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
    assert.equal(await page.evaluate(`document.getElementById('s-offline-state').textContent`), 'Saved in this browser. The practice room opens with the Wi-Fi off.');

    // Exactly the build's list is kept, as addresses on this server.
    const sw = await readFile(join(out, 'sw.js'), 'utf8');
    const list = JSON.parse(/** @type {RegExpMatchArray} */ (sw.match(/^const FILES = (\[.*\]);$/m))[1]);
    const kept = await page.evaluate(`(async () => { const out = {}; for (const k of await caches.keys()) out[k] = (await (await caches.open(k)).keys()).map((r) => r.url); return out; })()`);
    const names = Object.keys(kept);
    assert.equal(names.length, 1, JSON.stringify(names));
    assert.match(names[0], /^prepdraw-[0-9a-f]{16}$/);
    assert.deepEqual([...kept[names[0]]].sort(), list.map((f) => new URL(f, srv.url).href).sort());

    // Installable: the manifest reads cleanly and Chrome reports no installability error.
    const manifest = /** @type {any} */ (await page.send('Page.getAppManifest'));
    assert.deepEqual(manifest.errors, [], JSON.stringify(manifest.errors));
    const install = /** @type {any} */ (await page.send('Page.getInstallabilityErrors'));
    assert.deepEqual(install.installabilityErrors, [], JSON.stringify(install.installabilityErrors));

    // Phase A: the network emulated offline, the server still listening. The reload comes from the worker's cache.
    await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    const before = requests.length;
    await reload(page);
    assert.equal(await page.evaluate('document.documentElement.dataset.ready'), 'true');
    assert.deepEqual(requests.slice(before), [], 'the reload reached the server while offline');

    // Phase B: the server shut down. Everything below runs with nothing to connect to.
    await srv.close();
    open = false;
    await reload(page);
    assert.equal(await page.evaluate('document.documentElement.dataset.ready'), 'true', 'the room loads with no server');
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    await click(page, '.card[data-index="1"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await shiftRound(page, 30 * 60 * 1000 + 500);
    assert.equal(await page.evaluate(`document.getElementById('prep-clock').textContent`), '0:00', 'prep ran to 0:00 across an offline reload');
    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    await click(page, '#speech-start');
    await shiftRound(page, 7 * 60 * 1000 + 5000);
    await wait(page, `document.getElementById('speech-stage').dataset.standing === 'sentence'`);
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await page.evaluate(`document.getElementById('score-analysis-4').click()`);
    await click(page, '#ballot-save');
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    assert.match(await page.evaluate(`document.querySelector('#log-rows tr').textContent`), /Over 7:00 by 0:0[5-6]/);

    // The home and privacy pages open from the cache too.
    await goto(page, srv.url);
    assert.equal(await page.evaluate('document.querySelector("h1").textContent'), 'A practice room for extemp speakers');
    await goto(page, `${srv.url}privacy/`);
    assert.equal(await page.evaluate('document.querySelector("h1").textContent'), 'What Prepdraw stores');

    assert.deepEqual(await pageErrors(page), []);
    assert.deepEqual(watch.requests.filter((u) => !u.startsWith(srv.url)), [], 'nothing outside the site');
    assert.deepEqual(requests.filter((r) => /canary/i.test(r)), [], 'the canary folders were never requested');
  } finally {
    await chrome.close();
    if (open) await srv.close();
  }
});
