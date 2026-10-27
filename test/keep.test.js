// Asking the browser to keep Prepdraw's data, in headless Google Chrome (M2 review round 1, B2; docs/DECISIONS.md
// D41). A stand-in for StorageManager's persisted() and persist() counts the calls, so the test can show that:
//   - nothing is requested on load (persisted() may be read; it never prompts)
//   - the request is made once a round is saved, and once recording is turned on, and only once per page load
//   - a save never waits for the answer (Firefox turns the request into a prompt that waits for the student)
//   - the Log's Keep a copy line says the browser may clear the data, and says it is kept once the browser agrees
// A last test uses Chrome's own Storage API with no stand-in and checks the line matches what Chrome reports.
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { chromeAvailable, launchChrome } from '../tools/e2e/chrome.js';
import { click, goto, pageErrors, reload, trapErrors, wait } from '../tools/e2e/app.js';
import { fakeMicScript } from '../tools/e2e/fake-mic.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = process.env.PREPDRAW_SKIP_BROWSER === '1' ? 'PREPDRAW_SKIP_BROWSER=1' : chromeAvailable() ? false : 'Google Chrome not found';

const MAY_CLEAR =
  'Your browser may clear the log, your topics and every recording on its own, all at once, when the device runs short of space or Prepdraw has not been opened for a while. Opening Prepdraw often, or installing it as an app, makes that less likely, and a downloaded copy keeps it safe.';
const KEPT = 'This browser has agreed to keep the log, your topics and your recordings, so they are much less likely to be cleared, even when the device runs short of space. A downloaded copy is still a good backup.';

let dir;
let srv;

before(async () => {
  if (skip) return;
  dir = await scratchDir('keep-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

/**
 * Replaces StorageManager's two methods on every new document. answer: 'refuse', 'grant' or 'never' (a prompt
 * nobody answers). window.__keep counts the calls in this document; a grant is remembered across a reload.
 */
function keepScript(answer) {
  return `(() => {
    window.__keep = { persisted: 0, persist: 0 };
    // A real grant outlasts a reload, so the stand-in keeps its answer in this tab's sessionStorage.
    const kept = () => sessionStorage.getItem('test-kept') === 'yes';
    const proto = StorageManager.prototype;
    proto.persisted = function () { window.__keep.persisted += 1; return Promise.resolve(kept()); };
    proto.persist = function () {
      window.__keep.persist += 1;
      if (${JSON.stringify(answer)} === 'never') return new Promise(() => {});
      if (${JSON.stringify(answer)} === 'grant') sessionStorage.setItem('test-kept', 'yes');
      return Promise.resolve(kept());
    };
  })();`;
}

async function open(inits) {
  const chrome = await launchChrome({ width: 1280, height: 900 });
  const { page } = chrome;
  await trapErrors(page);
  for (const source of inits) await page.send('Page.addScriptToEvaluateOnNewDocument', { source });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await goto(page, `${srv.url}app/`);
  await settled(page);
  return { chrome, page };
}

/** The offline copy is settled and the line has had its first answer, so nothing is still in flight from the load. */
async function settled(page) {
  await wait(page, `document.documentElement.dataset.offline && document.documentElement.dataset.offline !== 'checking'`, 15000);
  await wait(page, `document.getElementById('keep-state').textContent.length > 0`);
}

const keepCalls = (page) => page.evaluate('window.__keep');
const line = (page) => page.evaluate(`({ state: document.getElementById('keep-state').dataset.state, text: document.getElementById('keep-state').textContent })`);
const logRows = (page) => page.evaluate(`document.querySelectorAll('#log-rows tr').length`);

/** One short round: deal, choose, end prep, speak a moment, stop, save. Ends on the Log. */
async function saveOneRound(page) {
  const before = await logRows(page);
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
  await click(page, '#speech-start');
  await wait(page, `!document.getElementById('speech-stop').hidden`);
  await click(page, '#speech-stop');
  await wait(page, `!document.getElementById('screen-ballot').hidden`);
  await click(page, '#ballot-save');
  await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === ${before + 1}`);
}

test('the page text carries the may-clear line, so it shows whenever the browser has not answered', () => {
  const html = readFileSync(join(REPO_ROOT, 'site', 'app', 'index.html'), 'utf8');
  assert.ok(html.includes(`<p class="hint" id="keep-state" data-state="may-clear">${MAY_CLEAR}</p>`));
});

test('the privacy page and PRIVACY.md say the browser may clear the data on its own, and when Prepdraw asks', () => {
  const page = readFileSync(join(REPO_ROOT, 'site', 'privacy', 'index.html'), 'utf8');
  assert.match(page, /<h2>When the browser clears it on its own<\/h2>/);
  assert.match(page, /Unless your browser has agreed to keep Prepdraw's data, it may clear everything above on its own, all at once/);
  assert.match(page, /asks the browser to keep it when you save a round or turn recording on, never when a page loads/);
  const doc = readFileSync(join(REPO_ROOT, 'PRIVACY.md'), 'utf8');
  assert.match(doc, /^## When the browser clears it on its own$/m);
  // Every row of the table names the browser clearing it, not only the student's own actions.
  const rows = doc.split('\n').filter((l) => /^\| (?!What|---)/.test(l));
  assert.equal(rows.length, 6);
  for (const r of rows) assert.match(r, /the browser clearing it on its own/, r);
  const readme = readFileSync(join(REPO_ROOT, 'README.md'), 'utf8');
  assert.match(readme, /the browser may clear it on its own/);
});

test('the browser is asked to keep the data only after a saved round or turning recording on, once per page load', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await open([keepScript('refuse'), fakeMicScript()]);
  try {
    assert.equal((await keepCalls(page)).persist, 0, 'no request on load');
    assert.deepEqual(await line(page), { state: 'may-clear', text: MAY_CLEAR });

    await saveOneRound(page);
    await wait(page, `window.__keep.persist === 1`);
    assert.deepEqual(await line(page), { state: 'may-clear', text: MAY_CLEAR }, 'refused: the line still says the browser may clear it');

    await saveOneRound(page);
    assert.equal((await keepCalls(page)).persist, 1, 'not asked again on the next save in the same page load');

    // A new page load may ask once more, and turning recording on is the other moment that asks.
    await reload(page);
    await settled(page);
    assert.equal((await keepCalls(page)).persist, 0, 'no request on load after a reload either');
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    await wait(page, `window.__keep.persist === 1`);
    assert.deepEqual(await page.evaluate('window.__mic'), { asked: 1, open: 0 }, 'the microphone check ran first, and let go');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('when the browser agrees, the Log says the data is much less likely to be cleared', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await open([keepScript('grant')]);
  try {
    assert.equal((await keepCalls(page)).persist, 0);
    await saveOneRound(page);
    await wait(page, `document.getElementById('keep-state').dataset.state === 'kept'`);
    assert.deepEqual(await line(page), { state: 'kept', text: KEPT });
    assert.equal((await keepCalls(page)).persist, 1);
    // On the next load the browser already keeps the data: the line says so and nothing is asked.
    await reload(page);
    await settled(page);
    assert.deepEqual(await line(page), { state: 'kept', text: KEPT });
    await saveOneRound(page);
    await new Promise((ok) => setTimeout(ok, 300));
    assert.equal((await keepCalls(page)).persist, 0, 'no request when the browser already keeps the data');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('a save never waits for the answer: a request nobody answers leaves the round saved and the Log shown', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await open([keepScript('never')]);
  try {
    await saveOneRound(page);
    assert.equal((await keepCalls(page)).persist, 1);
    assert.equal(await page.evaluate(`document.activeElement && document.activeElement.id`), 'log-title');
    assert.deepEqual(await line(page), { state: 'may-clear', text: MAY_CLEAR });
    // A second round saves too, while the first request is still waiting.
    await saveOneRound(page);
    assert.equal(await logRows(page), 2);
    assert.equal((await keepCalls(page)).persist, 1);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test("with Chrome's own Storage API, the line matches what Chrome reports after a saved round", { skip, timeout: 60000 }, async (t) => {
  const { chrome, page } = await open([]);
  try {
    assert.equal(await page.evaluate(`typeof navigator.storage.persist`), 'function');
    await saveOneRound(page);
    // Chrome answers the request without a prompt; give it a moment, then compare.
    await new Promise((ok) => setTimeout(ok, 500));
    const persisted = await page.evaluate(`navigator.storage.persisted()`);
    const shown = await line(page);
    assert.deepEqual(shown, persisted ? { state: 'kept', text: KEPT } : { state: 'may-clear', text: MAY_CLEAR }, `Chrome says persisted ${persisted}`);
    t.diagnostic(`Chrome's answer after a saved round: persisted ${persisted}`);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});
