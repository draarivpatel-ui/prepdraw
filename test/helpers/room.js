// Builds the site once and opens the practice room in headless Google Chrome, for ui.test.js, ui-screens.test.js and
// ui-tabs.test.js. Importing this file starts the server before the first test and stops it after the last.

import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../../tools/build.js';
import { startServer } from '../../tools/serve.js';
import { browserSkip, launchChrome, watchPage } from '../../tools/e2e/chrome.js';
import { click, goto, press, reload, trapErrors, wait } from '../../tools/e2e/app.js';
import { REPO_ROOT } from './formats.js';
import { scratchDir } from './scratch.js';

export const skip = browserSkip();

export let dir;
export let srv;

before(async () => {
  if (skip) return;
  dir = await scratchDir('ui-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

/**
 * A fresh Chrome (empty profile) on the practice room.
 * @param {{width?: number, height?: number, fontSize?: number, motion?: 'reduce' | 'no-preference', theme?: 'light' | 'dark', timezone?: string, init?: string}} options
 */
export async function openRoom({ width = 1280, height = 900, fontSize = 16, motion = 'reduce', theme = 'light', timezone = 'America/Chicago', init = '' } = {}) {
  const chrome = await launchChrome({ width, height });
  const { page } = chrome;
  await trapErrors(page);
  if (init) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__said = []; document.addEventListener('DOMContentLoaded', () => { const a = document.getElementById('announcer'); if (a) new MutationObserver(() => { if (a.textContent) window.__said.push(a.textContent); }).observe(a, { childList: true, characterData: true, subtree: true }); });`,
  });
  if (fontSize !== 16) await page.send('Page.setFontSizes', { fontSizes: { standard: fontSize, fixed: fontSize } });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }, { name: 'prefers-color-scheme', value: theme }] });
  await page.send('Emulation.setTimezoneOverride', { timezoneId: timezone });
  await page.send('Emulation.setLocaleOverride', { locale: 'en-US' });
  const watch = await watchPage(page);
  await goto(page, `${srv.url}app/`);
  return { chrome, page, watch };
}

/** True when some announcement holds the words (a cue and a clock line said in one moment share one text). */
export const heard = (said, words) => said.some((s) => s.includes(words));
export const text = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
export const active = (page) => page.evaluate('document.activeElement && (document.activeElement.id || document.activeElement.className)');

/** Lets Chrome's virtual time run for `ms` (timers, the ticker and performance.now all move together). */
export async function advance(page, ms) {
  const done = page.waitFor('Emulation.virtualTimeBudgetExpired', { timeoutMs: 120000 });
  await page.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: ms });
  await done;
}

/** Every element the keyboard should reach on the current screen, tagged with data-k so Tab can be checked. */
export const MARK_FOCUSABLE = `(() => {
  for (const e of document.querySelectorAll('[data-k]')) delete e.dataset.k;
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const folded = (e) => { const d = e.closest('details'); return !!d && !d.open && !e.closest('summary'); };
  const all = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex="0"]')].filter((e) => !e.disabled && shown(e) && !e.closest('[hidden]') && !folded(e));
  const out = [];
  const groups = new Set();
  for (const e of all) {
    if (e.type === 'radio') {
      if (groups.has(e.name)) continue;
      groups.add(e.name);
      const checked = document.querySelector('input[type=radio][name="' + e.name + '"]:checked');
      out.push(checked || e);
    } else out.push(e);
  }
  out.forEach((e, i) => { e.dataset.k = String(i); });
  return out.length;
})()`;

/** Presses Tab until focus has been everywhere once; returns the expected count and what was reached. */
export async function tabEverywhere(page) {
  const n = await page.evaluate(MARK_FOCUSABLE);
  const reached = new Set();
  for (let i = 0; i < n + 6; i += 1) {
    await press(page, 'Tab');
    const k = await page.evaluate('document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.k : undefined');
    if (k !== undefined) reached.add(Number(k));
  }
  const missed = await page.evaluate(`[...document.querySelectorAll('[data-k]')].filter((e) => !${JSON.stringify([...reached])}.includes(Number(e.dataset.k))).map((e) => e.id || e.outerHTML.slice(0, 80))`);
  return { n, reached: reached.size, missed };
}

export async function tabUntil(page, expression, max = 120) {
  for (let i = 0; i < max; i += 1) {
    if (await page.evaluate(`!!(document.activeElement && (${expression}))`)) return;
    await press(page, 'Tab');
  }
  throw new Error(`Tab never reached ${expression}`);
}

export async function tabTo(page, id, max = 80) {
  for (let i = 0; i < max; i += 1) {
    if ((await active(page)) === id) return;
    await press(page, 'Tab');
  }
  throw new Error(`Tab never reached #${id}`);
}

/** Running animations that move something (colour fades are allowed under reduced motion; movement is not). */
export const MOVING = `document.getAnimations().filter((a) => a.effect && a.effect.getKeyframes().some((k) => ['transform', 'translate', 'rotate', 'scale'].some((p) => p in k))).length`;

/** A raw GET against the preview server. */
export function get(path) {
  const u = new URL(srv.url);
  return new Promise((ok, fail) => {
    const req = request({ host: u.hostname, port: u.port, path }, (res) => {
      let body = '';
      res.on('data', (d) => (body += d));
      res.on('end', () => ok({ status: res.statusCode, type: res.headers['content-type'], location: res.headers.location, body }));
    });
    req.on('error', fail);
    req.end();
  });
}

/** Deals, chooses the first card and ends prep, so the Speak screen waits for Start speaking. */
export async function toSpeech(page) {
  if (await page.evaluate(`!document.getElementById('deck-empty').hidden`)) await click(page, '#empty-starter');
  await wait(page, `!document.getElementById('deal').disabled`);
  await click(page, '#deal');
  await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
  await click(page, '.card[data-index="0"]');
  await wait(page, `!document.getElementById('screen-prep').hidden`);
  await click(page, '#prep-finish');
  await wait(page, `!document.getElementById('screen-speech').hidden`);
}

/** Opens Topics, pastes the lines and adds them; `total` is how many topics the bank then has. */
export async function addTopics(page, lines, total) {
  await page.evaluate(`location.hash = '#topics'`);
  await wait(page, `!document.getElementById('view-topics').hidden`);
  await page.evaluate(`document.getElementById('t-paste').value = ${JSON.stringify(lines.join('\n'))}`);
  await click(page, '#t-add');
  await wait(page, `document.querySelectorAll('#t-list li').length === ${total}`);
}
export const listed = (page) => page.evaluate(`[...document.querySelectorAll('#t-list li div > span')].filter((e) => !e.className).map((e) => e.textContent)`);

/** A second tab on the same profile, on the practice room. */
export async function openSecondTab(chrome) {
  const tab = await chrome.openPage();
  await trapErrors(tab);
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await goto(tab, `${srv.url}app/`);
  return tab;
}

// Two different questions whose ids collide (test/bank.test.js), so the second one added gets a number after its id.
export const SAME_ID = ['Should the Federal Reserve change vaccine research for veterans?', 'Can Brazil review visa limits during the recession?'];

/** Every kept recording's id, read straight from the database. */
export const RECORDINGS = `new Promise((ok, fail) => { const r = indexedDB.open('prepdraw'); r.onerror = () => fail(r.error); r.onsuccess = () => { const q = r.result.transaction('recordings').objectStore('recordings').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })`;

/** Keeps a made-up recording for a round, as an earlier speech would have left it. */
export const putRecording = (page, roundId) =>
  page.evaluate(`(async () => {
    const S = await import(new URL('../js/engine/store.js', location.href).href);
    const s = await S.openStore({ storage: localStorage, indexedDB });
    await s.recordings.put({ id: 'rec-${roundId}', roundId: '${roundId}', blob: new Blob(['made up'], { type: 'audio/webm' }), mime: 'audio/webm', durationMs: 1000 });
    s.close();
  })()`);

/** From the Speak screen to the ballot. */
export async function toBallot(page) {
  await click(page, '#speech-start');
  await click(page, '#speech-stop');
  await wait(page, `!document.getElementById('screen-ballot').hidden`);
}

export const notesIn = (page) => page.evaluate(`document.getElementById('b-notes').value`);
export const typeNotes = (page, words) => page.evaluate(`(() => { const e = document.getElementById('b-notes'); e.value = ${JSON.stringify(words)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
export const saveRound = async (page) => {
  await click(page, '#ballot-save');
  await wait(page, `!document.getElementById('view-log').hidden`);
};
/** How many rows of the log offer to play a recording. */
export const listenButtons = (page) => page.evaluate(`[...document.querySelectorAll('#log-rows button')].filter((b) => b.textContent === 'Listen').length`);
/** What the log holds, read straight from the database. */
export const LOGGED = `new Promise((ok, fail) => { const r = indexedDB.open('prepdraw'); r.onerror = () => fail(r.error); r.onsuccess = () => { const q = r.result.transaction('rounds').objectStore('rounds').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.map(({ id, notes }) => ({ id, notes }))); }; }; })`;

/** One round with a recording, on the ballot in two tabs, with the notes 'Shared.' in both. */
export async function sameBallotTwice(chrome, page) {
  await toSpeech(page);
  await toBallot(page);
  await typeNotes(page, 'Shared.');
  const roundId = await page.evaluate(`(() => { const k = 'prepdraw:v1:current'; const r = JSON.parse(localStorage.getItem(k)); r.recording = 'saved'; localStorage.setItem(k, JSON.stringify(r)); return r.id; })()`);
  await putRecording(page, roundId);
  await reload(page);
  const tab = await openSecondTab(chrome);
  assert.equal(await notesIn(tab), 'Shared.');
  await wait(page, `Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current')).length === 2`);
  return { tab, roundId };
}

/** Holds a key down: one press, then the repeats the keyboard sends until it is let go. */
export async function hold(page, key, code, keyCode, text) {
  const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  for (let i = 0; i < 6; i += 1) await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text, unmodifiedText: text, autoRepeat: i > 0 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}
