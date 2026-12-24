// The practice room in headless Google Chrome, on the built site under the real headers:
//   - a full round on the real UIL preset, run on Chrome's virtual time so 30:00 of prep and 7:12 of speech take
//     seconds while the real ticker fires every cue at its moment
//   - the same round on the keyboard alone, with every control on every screen reached by Tab
//   - the draw's motion, and none of it under reduced motion
//   - refresh in the middle of prep restores the round; read dates follow the reader's time zone
//   - the topic file notice word for word, a file with no topics, refused storage, the nested 404 page
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { browserSkip, launchChrome, watchPage } from '../tools/e2e/chrome.js';
import { A11Y_CHECK } from '../tools/e2e/a11y.js';
import { click, goto, mouseClick, pageErrors, press, reload, shiftRound, trapErrors, wait } from '../tools/e2e/app.js';
import { FILE_NOTICES } from '../src/engine/bank.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = browserSkip();

let dir;
let srv;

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
 * @param {{width?: number, motion?: 'reduce' | 'no-preference', theme?: 'light' | 'dark', timezone?: string, init?: string}} options
 */
async function openRoom({ width = 1280, motion = 'reduce', theme = 'light', timezone = 'America/Chicago', init = '' } = {}) {
  const chrome = await launchChrome({ width, height: 900 });
  const { page } = chrome;
  await trapErrors(page);
  if (init) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__said = []; document.addEventListener('DOMContentLoaded', () => { const a = document.getElementById('announcer'); if (a) new MutationObserver(() => { if (a.textContent) window.__said.push(a.textContent); }).observe(a, { childList: true, characterData: true, subtree: true }); });`,
  });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }, { name: 'prefers-color-scheme', value: theme }] });
  await page.send('Emulation.setTimezoneOverride', { timezoneId: timezone });
  await page.send('Emulation.setLocaleOverride', { locale: 'en-US' });
  const watch = await watchPage(page);
  await goto(page, `${srv.url}app/`);
  return { chrome, page, watch };
}

/** True when some announcement holds the words (a cue and a clock line said in one moment share one text). */
const heard = (said, words) => said.some((s) => s.includes(words));
const text = (page, id) => page.evaluate(`document.getElementById(${JSON.stringify(id)}).textContent`);
const active = (page) => page.evaluate('document.activeElement && (document.activeElement.id || document.activeElement.className)');

/** Lets Chrome's virtual time run for `ms` (timers, the ticker and performance.now all move together). */
async function advance(page, ms) {
  const done = page.waitFor('Emulation.virtualTimeBudgetExpired', { timeoutMs: 120000 });
  await page.send('Emulation.setVirtualTimePolicy', { policy: 'advance', budget: ms });
  await done;
}

test('a full round on the UIL preset: draw, pick, prep to 0:00 with every cue, speak past 7:00, ballot saved, log shows it', { skip, timeout: 180000 }, async () => {
  const opened = await openRoom();
  const { chrome, watch } = opened;
  let page = opened.page;
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await page.send('Emulation.setVirtualTimePolicy', { policy: 'pause' });
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    assert.equal(await page.evaluate('document.getElementById("draw-format").textContent'), 'UIL Informative Speaking. 5 cards, choose 1.');
    const topic = await page.evaluate(`document.querySelector('.card[data-index="2"] .card-text').textContent`);
    await click(page, '.card[data-index="2"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    assert.equal(await text(page, 'prep-topic'), topic);
    assert.equal(await text(page, 'prep-clock'), '30:00');
    assert.equal(await active(page), 'prep-pause', 'focus moves to Pause when prep starts, not to the page');

    await advance(page, 5 * 60 * 1000 + 1100);
    assert.equal(await text(page, 'prep-clock'), '24:59');
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('#prep-cues li')].map((l) => l.dataset.state)`), ['done', 'next', 'later', 'later']);
    await advance(page, 25 * 60 * 1000 - 1000);
    assert.equal(await text(page, 'prep-clock'), '0:00');
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('#prep-cues li')].map((l) => l.dataset.state)`), ['done', 'done', 'done', 'done']);
    assert.equal(await page.evaluate(`document.getElementById('prep-over').hidden`), false);
    assert.equal(await page.evaluate(`document.getElementById('prep-pause').disabled`), true, 'Pause is off once prep is over');
    assert.equal(await active(page), 'prep-finish', 'focus moves to Finish prep at 0:00');
    const said = await page.evaluate('window.__said');
    for (const cue of ['Answer chosen and three points named', 'Points drafted with sources', 'Intro and conclusion written', 'Stand and run it once']) {
      assert.ok(heard(said, `Prep cue: ${cue}.`), `announced: ${cue}`);
    }
    // The first milestone and the 25:00 clock line fall in the same moment, so they are said together (M1 F1).
    assert.ok(said.includes('Prep cue: Answer chosen and three points named. 25 minutes left of prep.'), said.join(' | '));
    assert.ok(said.includes('Prep is over. Stand up and start your speech.'));

    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    assert.equal(await active(page), 'speech-start');
    assert.equal(await text(page, 'speech-clock'), '7:00');
    await click(page, '#speech-start');
    assert.equal(await active(page), 'speech-stop');
    await advance(page, 3 * 60 * 1000 + 500);
    assert.equal(await text(page, 'timecard-big'), '4');
    await advance(page, 4 * 60 * 1000 + 12 * 1000);
    assert.equal(await text(page, 'speech-clock'), '+0:12');
    assert.equal(await page.evaluate(`document.getElementById('speech-stage').dataset.standing`), 'sentence');
    assert.match(await text(page, 'speech-standing'), /Finish the sentence/);
    assert.equal(await text(page, 'timecard-big'), 'Time');
    const signals = (await page.evaluate('window.__said')).filter((s) => /^(\d+ (minutes?|seconds?) left|Time)\.$/.test(s));
    assert.deepEqual(signals, ['6 minutes left.', '5 minutes left.', '4 minutes left.', '3 minutes left.', '2 minutes left.', '1 minute left.', '30 seconds left.', 'Time.']);

    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    assert.equal(await active(page), 'ballot-title');
    assert.match(await page.evaluate(`document.getElementById('ballot-summary').textContent`), /Over 7:00 by 0:12/);
    assert.deepEqual(await pageErrors(page), []);
    // Saving goes through IndexedDB, which does not run while Chrome's virtual time is paused, so the ballot is
    // finished in a second tab on the same profile, on real time: the round comes back there from storage.
    await page.close();
    const tab = await chrome.openPage();
    await trapErrors(tab);
    await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await goto(tab, `${srv.url}app/`);
    assert.equal(await tab.evaluate(`document.getElementById('screen-ballot').hidden`), false, 'the scored round is restored in the new tab');
    await tab.evaluate(`(() => {
      for (const [id, n] of [['analysis', 4], ['body', 3], ['vocal', 5]]) document.getElementById('score-' + id + '-' + n).click();
      const notes = document.getElementById('b-notes');
      notes.value = 'Invented practice note.';
      notes.dispatchEvent(new Event('input', { bubbles: true }));
    })()`);
    await click(tab, '#ballot-save');
    await wait(tab, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    page = tab;
    const row = await page.evaluate(`document.querySelector('#log-rows tr').textContent`);
    assert.ok(row.includes(topic), 'the log shows the topic');
    assert.match(row, /UIL Informative Speaking/);
    assert.match(row, /30:00/, 'prep used');
    assert.match(row, /7:12 Over 7:00 by 0:12/);
    assert.match(row, /4\.0/, 'average of 4, 3 and 5');
    assert.equal(await active(page), 'log-title');
    const stored = await page.evaluate(`(async () => { const S = await import(new URL('../js/engine/store.js', location.href).href); const s = await S.openStore({ storage: localStorage, indexedDB }); const r = await s.rounds.list(); s.close(); return { n: r.length, speechMs: r[0].speechMs, notes: r[0].notes, current: localStorage.getItem('prepdraw:v1:current') }; })()`);
    assert.ok(stored.speechMs >= 432000 && stored.speechMs < 433000, `speech ${stored.speechMs} ms`);
    assert.deepEqual({ ...stored, speechMs: 0 }, { n: 1, speechMs: 0, notes: 'Invented practice note.', current: null });
    assert.deepEqual(await pageErrors(page), []);
    assert.deepEqual(watch.errors, []);
    assert.deepEqual(watch.requests.filter((u) => !u.startsWith(srv.url)), []);
  } finally {
    await chrome.close();
  }
});

/** Every element the keyboard should reach on the current screen, tagged with data-k so Tab can be checked. */
const MARK_FOCUSABLE = `(() => {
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
async function tabEverywhere(page) {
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

async function tabUntil(page, expression, max = 120) {
  for (let i = 0; i < max; i += 1) {
    if (await page.evaluate(`!!(document.activeElement && (${expression}))`)) return;
    await press(page, 'Tab');
  }
  throw new Error(`Tab never reached ${expression}`);
}

async function tabTo(page, id, max = 80) {
  for (let i = 0; i < max; i += 1) {
    if ((await active(page)) === id) return;
    await press(page, 'Tab');
  }
  throw new Error(`Tab never reached #${id}`);
}

test('the whole round runs on the keyboard alone, and Tab reaches every control on every screen', { skip, timeout: 180000 }, async () => {
  const { chrome, page } = await openRoom({ motion: 'no-preference' });
  try {
    const screens = {};
    await tabTo(page, 'empty-starter');
    await press(page, 'Enter');
    await wait(page, `!document.getElementById('deal').disabled`);
    assert.equal(await active(page), 'deal');
    // Arrow keys move through the formats and focus stays on the radios (the list is not rebuilt under them).
    await tabUntil(page, `document.activeElement.name === 'format'`);
    assert.equal(await active(page), 'format-uil-informative');
    await press(page, 'ArrowDown');
    assert.equal(await active(page), 'format-uil-persuasive');
    await press(page, 'ArrowDown');
    assert.equal(await active(page), 'format-nsda-usx');
    assert.match(await text(page, 'deal'), /^Deal 3 cards/);
    await press(page, 'ArrowUp');
    await press(page, 'ArrowUp');
    assert.equal(await active(page), 'format-uil-informative');
    assert.match(await text(page, 'deal'), /^Deal 5 cards/);
    screens.setup = await tabEverywhere(page);
    await press(page, 'd');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5 && document.activeElement.classList.contains('card')`);
    screens.draw = await tabEverywhere(page);
    await press(page, '4');
    await wait(page, `!document.getElementById('screen-prep').hidden && document.activeElement.id === 'prep-pause'`);
    await press(page, ' ');
    await wait(page, `document.getElementById('prep-clock-label').textContent === 'Prep paused'`);
    await press(page, ' ');
    await wait(page, `document.getElementById('prep-clock-label').textContent === 'Prep time left'`);
    screens.prep = await tabEverywhere(page);
    await tabTo(page, 'prep-finish');
    await press(page, 'Enter');
    await wait(page, `!document.getElementById('screen-speech').hidden && document.activeElement.id === 'speech-start'`);
    screens.speechReady = await tabEverywhere(page);
    await tabTo(page, 'speech-start');
    await press(page, ' ');
    await wait(page, `document.activeElement.id === 'speech-stop'`);
    screens.speech = await tabEverywhere(page);
    await tabTo(page, 'speech-stop');
    await press(page, ' ');
    await wait(page, `!document.getElementById('screen-ballot').hidden && document.activeElement.id === 'ballot-title'`);
    await press(page, 'Tab');
    assert.equal(await page.evaluate('document.activeElement.name'), 'score-analysis', 'Tab goes to the first score');
    await press(page, 'ArrowRight');
    assert.equal(await page.evaluate(`document.querySelector('input[name=score-analysis]:checked').value`), '2');
    screens.ballot = await tabEverywhere(page);
    await tabTo(page, 'ballot-save', 120);
    await press(page, 'Enter');
    await wait(page, `!document.getElementById('view-log').hidden && document.activeElement.id === 'log-title'`);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 1);
    screens.log = await tabEverywhere(page);
    for (const view of ['topics', 'settings']) {
      await tabUntil(page, `document.activeElement.dataset.nav === '${view}'`);
      await press(page, 'Enter');
      await wait(page, `!document.getElementById('view-${view}').hidden`);
      screens[view] = await tabEverywhere(page);
    }
    // Editing a milestone time and pressing Tab saves it and keeps focus on the next field. The time is what the
    // prep clock shows (6:00 left), kept as seconds into a 30:00 prep (24:00 in, 1440 s).
    await tabTo(page, 's-cue-time-0', 120);
    for (let i = 0; i < 5; i += 1) await press(page, 'Backspace');
    await page.send('Input.insertText', { text: '6' });
    await press(page, 'Tab');
    assert.equal(await active(page), 's-cue-label-0');
    assert.equal(await page.evaluate(`document.getElementById('s-cue-time-0').value`), '6:00');
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings')).prepCues[0].atSeconds`), 1440);
    for (const [name, s] of Object.entries(screens)) {
      assert.deepEqual(s.missed, [], `${name}: Tab missed ${s.missed.join(', ')}`);
      assert.ok(s.n > 3, `${name} has controls`);
    }
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

/** Running animations that move something (colour fades are allowed under reduced motion; movement is not). */
const MOVING = `document.getAnimations().filter((a) => a.effect && a.effect.getKeyframes().some((k) => ['transform', 'translate', 'rotate', 'scale'].some((p) => p in k))).length`;

test('the draw deals and flips with motion, and with reduced motion nothing animates and the cards are face up at once', { skip, timeout: 60000 }, async () => {
  const moving = await openRoom({ motion: 'no-preference' });
  try {
    await click(moving.page, '#empty-starter');
    await wait(moving.page, `!document.getElementById('deal').disabled`);
    await click(moving.page, '#deal');
    await wait(moving.page, 'document.getAnimations().length >= 5');
    const during = await moving.page.evaluate(`({ animations: document.getAnimations().length, down: document.querySelectorAll('.card[data-face=down]').length })`);
    assert.ok(during.animations >= 5, `the deal animates (${during.animations})`);
    assert.equal(during.down, 5, 'cards are dealt face down');
    await wait(moving.page, `document.querySelectorAll('.card[data-face=up]:not(:disabled)').length === 5`);
  } finally {
    await moving.chrome.close();
  }
  const still = await openRoom({ motion: 'reduce' });
  try {
    await click(still.page, '#empty-starter');
    await wait(still.page, `!document.getElementById('deal').disabled`);
    await click(still.page, '#deal');
    const r = await still.page.evaluate(`({ animations: ${MOVING}, up: document.querySelectorAll('.card[data-face=up]:not(:disabled)').length })`);
    assert.deepEqual(r, { animations: 0, up: 5 });
    await click(still.page, '.card[data-index="0"]');
    await wait(still.page, `!document.getElementById('screen-prep').hidden`);
    assert.equal(await still.page.evaluate(MOVING), 0);
    const transforms = await still.page.evaluate(`[...document.querySelectorAll('.card-face, .card-inner, .topic-card')].map((e) => getComputedStyle(e).transform).filter((t) => t !== 'none')`);
    assert.deepEqual(transforms, []);
  } finally {
    await still.chrome.close();
  }
});

test('a refresh in the middle of prep brings back the round, the clock and the outline', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await click(page, '.card[data-index="1"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    const topic = await text(page, 'prep-topic');
    await page.evaluate(`(() => { const e = document.getElementById('o-answer'); e.value = 'Kept across a refresh'; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await new Promise((ok) => setTimeout(ok, 2100));
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-prep').hidden`), false);
    assert.equal(await text(page, 'prep-topic'), topic);
    assert.equal(await page.evaluate(`document.getElementById('o-answer').value`), 'Kept across a refresh');
    const clock = await text(page, 'prep-clock');
    assert.ok(['29:57', '29:58'].includes(clock), `the clock kept running through the refresh: ${clock}`);
    // A refresh after prep ran out shows 0:00, every milestone done, and Finish prep as the next step.
    await page.evaluate(`(() => { const k = 'prepdraw:v1:current'; const r = JSON.parse(localStorage.getItem(k)); r.prep.startedAt -= 31 * 60 * 1000; localStorage.setItem(k, JSON.stringify(r)); })()`);
    await reload(page);
    assert.equal(await text(page, 'prep-clock'), '0:00');
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('#prep-cues li')].map((l) => l.dataset.state)`), ['done', 'done', 'done', 'done']);
    assert.equal(await page.evaluate(`document.getElementById('prep-over').hidden`), false);
    assert.equal(await page.evaluate(`document.getElementById('prep-pause').disabled`), true);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('at 25:00 left the milestone cue and the clock line both reach a rendered frame of the live region (M1 F1)', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    // 4:58 into prep, through the real refresh-restore, then the region is read on every frame the page renders.
    await shiftRound(page, 4 * 60 * 1000 + 58 * 1000);
    const frames = await page.evaluate(`new Promise((ok) => {
      const a = document.getElementById('announcer');
      const seen = [];
      const t0 = performance.now();
      const look = () => {
        const t = a.textContent;
        if (seen[seen.length - 1] !== t) seen.push(t);
        if (performance.now() - t0 < 4500) requestAnimationFrame(look);
        else ok(seen);
      };
      requestAnimationFrame(look);
    })`);
    const atFrame = frames.filter(Boolean);
    assert.ok(atFrame.some((t) => t.includes('Prep cue: Answer chosen and three points named.')), `the cue was on screen at a frame: ${JSON.stringify(frames)}`);
    assert.ok(atFrame.some((t) => t.includes('25 minutes left of prep.')), `the clock line was on screen at a frame: ${JSON.stringify(frames)}`);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('rule read dates follow the reader\'s time zone and keep the date whole on a phone', { skip, timeout: 60000 }, async () => {
  for (const [tz, want] of [['America/Chicago', 'October 26, 2026'], ['Asia/Tokyo', 'October 27, 2026']]) {
    const { chrome, page } = await openRoom({ timezone: tz, width: 390 });
    try {
      const dates = await page.evaluate(`[...document.querySelectorAll('#rules-body time')].map((t) => [t.textContent, t.getClientRects().length, getComputedStyle(t).whiteSpace])`);
      assert.ok(dates.length > 0);
      for (const [d, , ws] of dates) {
        assert.equal(d, want, tz);
        assert.equal(ws, 'nowrap');
      }
      const labels = await page.evaluate(`[...document.querySelectorAll('#rules-body a')].map((a) => a.textContent)`);
      assert.ok(labels.every((l) => l.length <= 40), labels.join(' | '));
    } finally {
      await chrome.close();
    }
  }
});

test('a Windows text file shows the notice word for word, and a file with no topics says so', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const win = join(dir, 'windows.txt');
    await writeFile(win, Buffer.from([0x93, 0x51, 0x75, 0x6f, 0x74, 0x65, 0x64, 0x94, 0x20, 0x74, 0x6f, 0x70, 0x69, 0x63, 0x3f, 0x0d, 0x0a, 0x43, 0x61, 0x66, 0xe9, 0x20, 0x71, 0x75, 0x65, 0x73, 0x74, 0x69, 0x6f, 0x6e, 0x3f, 0x0d, 0x0a]));
    const empty = join(dir, 'empty.txt');
    await writeFile(empty, '\r\n\r\n   \r\n');
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    const { root } = await page.send('DOM.getDocument', {});
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#t-file' });
    await page.send('DOM.setFileInputFiles', { nodeId, files: [win] });
    await wait(page, `!document.getElementById('t-result').hidden`);
    const lines = await page.evaluate(`[...document.querySelectorAll('#t-result p')].map((p) => p.textContent)`);
    assert.equal(lines[0], FILE_NOTICES['windows-1252'], 'the notice is shown word for word');
    assert.match(lines[1], /^2 topics added\./);
    const topics = await page.evaluate(`[...document.querySelectorAll('#t-list li span:first-child')].map((s) => s.textContent)`);
    assert.deepEqual(topics.sort(), ['Caf\u00e9 question?', '\u201cQuoted\u201d topic?'].sort());
    await page.send('DOM.setFileInputFiles', { nodeId, files: [empty] });
    await wait(page, `document.getElementById('t-result').textContent.includes('no topics')`);
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('#t-result p')].map((p) => p.textContent)`), ['That file has no topics in it. Save it as plain text with one topic on each line, then open it again.']);
    await page.evaluate(`document.getElementById('t-paste').value = '\\n\\n'`);
    await click(page, '#t-add');
    assert.match(await page.evaluate(`document.getElementById('t-result').textContent`), /There are no topics in that text/);
  } finally {
    await chrome.close();
  }
});

test('with storage refused the room still runs a round and says nothing will be kept', { skip, timeout: 60000 }, async () => {
  const refuse = `Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('refused', 'SecurityError'); } }); Object.defineProperty(window, 'indexedDB', { get() { return null; } });`;
  const { chrome, page } = await openRoom({ init: refuse });
  try {
    assert.equal(await page.evaluate('document.documentElement.dataset.ready'), 'true');
    assert.equal(await page.evaluate(`document.getElementById('storage-warning').hidden`), false);
    assert.match(await text(page, 'storage-warning'), /not letting Prepdraw save anything/);
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

/** A raw GET against the preview server. */
function get(path) {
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

test('the 404 page works at any depth: its styles load and its links reach the home page', { skip, timeout: 60000 }, async () => {
  for (const path of ['/no/such/page', '/prepdraw/no/such/page', '/app/x/y/z']) {
    const r = await get(path);
    assert.equal(r.status, 404, path);
    assert.match(r.body, /That page is not here/);
    const hrefs = [...r.body.matchAll(/(?:href)="([^"]+)"/g)].map((m) => m[1]);
    for (const h of hrefs) {
      assert.ok(h.startsWith('/prepdraw/'), `${path}: ${h} works from any depth`);
      const target = await get(h);
      assert.equal(target.status, 200, `${h} from ${path}`);
      if (h.endsWith('.css')) assert.equal(target.type, 'text/css; charset=utf-8');
    }
  }
  assert.equal((await get('/prepdraw')).location, '/prepdraw/');
  assert.equal((await get('/prepdraw/app')).location, '/prepdraw/app/');
  const { chrome, page } = await openRoom();
  try {
    await goto(page, `${srv.url}prepdraw/no/such/page`);
    const look = await page.evaluate(`({ font: getComputedStyle(document.querySelector('h1')).fontFamily, sheets: document.styleSheets.length, bg: getComputedStyle(document.body).backgroundColor })`);
    assert.match(look.font, /Gloock/);
    assert.equal(look.sheets, 2);
    const a11y = await page.evaluate(A11Y_CHECK);
    assert.deepEqual(a11y.failures, []);
  } finally {
    await chrome.close();
  }
});

test('the contrast and label pass finds nothing on the room at 390 and 1280, light and dark', { skip, timeout: 120000 }, async () => {
  for (const width of [1280, 390]) {
    for (const theme of ['light', 'dark']) {
      const { chrome, page } = await openRoom({ width, theme });
      try {
        const problems = [];
        const check = async (where) => {
          await new Promise((ok) => setTimeout(ok, 400)); // let colour transitions settle
          const r = await page.evaluate(A11Y_CHECK);
          for (const f of r.failures) problems.push(`${width} ${theme} ${where}: ${f}`);
        };
        await check('empty');
        await click(page, '#empty-starter');
        await wait(page, `!document.getElementById('deal').disabled`);
        await page.evaluate(`document.getElementById('rules').open = true`);
        await check('setup');
        await click(page, '#deal');
        await check('cards');
        await click(page, '.card[data-index="0"]');
        await check('prep');
        await click(page, '#prep-finish');
        await click(page, '#speech-start');
        await check('speech');
        await click(page, '#speech-stop');
        await page.evaluate(`document.querySelectorAll('#ballot-groups details').forEach((d) => { d.open = true; })`);
        await check('ballot');
        for (const v of ['topics', 'log', 'settings']) {
          await page.evaluate(`location.hash = '#${v}'`);
          await wait(page, `!document.getElementById('view-${v}').hidden`);
          await check(v);
        }
        assert.deepEqual(problems, []);
      } finally {
        await chrome.close();
      }
    }
  }
});

test('the faces that render are the self-hosted ones, and both clocks have truly tabular figures', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    const r = await page.evaluate(`(async () => {
      await document.fonts.ready;
      const fam = (sel) => getComputedStyle(document.querySelector(sel)).fontFamily;
      const loaded = [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '') + ' ' + f.weight).sort();
      const widths = {};
      for (const id of ['clock', 'stage-clock']) {
        const el = document.getElementById('prep-clock');
        const probe = document.createElement('p');
        probe.className = id;
        probe.style.setProperty('position', 'absolute');
        probe.style.setProperty('visibility', 'hidden');
        probe.style.setProperty('white-space', 'nowrap');
        el.parentElement.append(probe);
        widths[id] = ['11:11', '00:00', '29:58', '10:01', '30:00'].map((t) => { probe.textContent = t; return probe.getBoundingClientRect().width; });
        probe.remove();
      }
      return { h1: fam('#prep-title'), card: fam('#prep-topic'), clock: fam('#prep-clock'), body: fam('body'), numeric: getComputedStyle(document.getElementById('prep-clock')).fontVariantNumeric, loaded, widths };
    })()`);
    assert.match(r.h1, /^Gloock,/);
    assert.match(r.card, /^Gloock,/);
    assert.match(r.clock, /^Barlow,/);
    assert.match(r.body, /^Barlow,/);
    assert.match(r.numeric, /tabular-nums/);
    assert.deepEqual(r.loaded, ['Barlow 500', 'Barlow 600', 'Gloock 400']);
    for (const [id, ws] of Object.entries(r.widths)) {
      assert.ok(ws[0] > 50, `${id} measured`);
      assert.ok(Math.max(...ws) - Math.min(...ws) < 0.1, `${id} digits are tabular: ${ws.map((w) => w.toFixed(2)).join(', ')}`);
    }
  } finally {
    await chrome.close();
  }
});

test('no page scrolls sideways and no button or link label wraps, from 320 to 1920 pixels wide', { skip, timeout: 120000 }, async () => {
  const LAYOUT = `(() => {
    const html = document.documentElement;
    const problems = [];
    let checked = 0;
    if (html.scrollWidth > html.clientWidth + 1) problems.push('scrolls sideways ' + html.scrollWidth + ' > ' + html.clientWidth);
    for (const e of document.querySelectorAll('.btn, .bar a, .foot a, summary, .stages li')) {
      if (e.getClientRects().length === 0 || e.closest('[hidden]')) continue;
      checked += 1;
      const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.3;
      const textH = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects().length; });
      if (textH.some((lines) => lines > 1) && !e.matches('.stages li')) problems.push('wraps: ' + e.textContent.trim().slice(0, 40));
      if (e.getBoundingClientRect().right > html.clientWidth + 1) problems.push('off screen: ' + e.textContent.trim().slice(0, 40));
    }
    return { problems, checked };
  })()`;
  const problems = [];
  let checked = 0;
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    for (const width of [320, 375, 390, 414, 768, 1024, 1280, 1440, 1920]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
      for (const [where, go] of [
        ['home', (q) => goto(page, `${srv.url}?${q}`)],
        ['setup', (q) => goto(page, `${srv.url}app/?${q}#round`)],
        ['topics', (q) => goto(page, `${srv.url}app/?${q}#topics`)],
        ['settings', (q) => goto(page, `${srv.url}app/?${q}#settings`)],
        ['privacy', (q) => goto(page, `${srv.url}privacy/?${q}`)],
      ]) {
        await go(`w=${width}-${where}`);
        const r = await page.evaluate(LAYOUT);
        checked += r.checked;
        for (const p of r.problems) problems.push(`${width} ${where}: ${p}`);
      }
    }
  } finally {
    await chrome.close();
  }
  assert.deepEqual(problems, []);
  assert.ok(checked > 300, `labels checked: ${checked}`);
});

test('a frozen or hidden page catches up at once: the prep clock shows the real time left when it wakes', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    // Freeze the page (no timers run, as for a discarded or sleeping tab) for 3 seconds, then wake it.
    await page.send('Page.setWebLifecycleState', { state: 'frozen' });
    await new Promise((ok) => setTimeout(ok, 3200));
    await page.send('Page.setWebLifecycleState', { state: 'active' });
    // Within a second of waking, the clock shows the time really left (about 3.5 seconds have passed).
    const left = `(() => { const r = JSON.parse(localStorage.getItem('prepdraw:v1:current')); const ms = r.prep.durationMs - (performance.timeOrigin + performance.now() - r.prep.startedAt - r.prep.pausedMs); const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); })()`;
    await wait(page, `document.getElementById('prep-clock').textContent === ${left}`, 1000);
    assert.ok(['29:57', '29:56'].includes(await text(page, 'prep-clock')));
  } finally {
    await chrome.close();
  }
});

test('a milestone time typed in Settings is the time the prep clock shows when it fires', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    const fields = `[0, 1, 2, 3].map((i) => [document.getElementById('s-cue-time-' + i).value, document.getElementById('s-cue-label-' + i).value])`;
    assert.deepEqual((await page.evaluate(fields)).map(([t]) => t), ['25:00', '18:00', '8:00', '3:00'], 'Settings shows the defaults as the prep clock shows them');
    assert.equal(await page.evaluate(`document.querySelector('label[for="s-cue-time-0"]').textContent`), 'Time left');
    await page.evaluate(`(() => { const e = document.getElementById('s-cue-time-0'); e.value = '20:00'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    const typed = await page.evaluate(fields);
    assert.equal(typed[0][0], '20:00');
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings')).prepCues[0].atSeconds`), 600, 'kept as 10:00 into a 30:00 prep');
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('screen-setup').hidden`);
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await page.send('Emulation.setVirtualTimePolicy', { policy: 'pause' });
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    const list = await page.evaluate(`[...document.querySelectorAll('#prep-cues li')].map((l) => [l.querySelector('.cue-time').textContent, l.querySelector('.cue-label').textContent])`);
    const byTimeLeft = (rows) => [...rows].sort((a, b) => Number(b[0].replace(':', '')) - Number(a[0].replace(':', '')));
    assert.deepEqual(list, byTimeLeft(typed), 'the prep list shows exactly the times typed in Settings');
    assert.deepEqual(list[0], ['20:00', 'Answer chosen and three points named']);
    assert.equal(await page.evaluate(`document.querySelector('#prep-cues li').getAttribute('aria-label')`), 'At 20:00 left: Answer chosen and three points named');
    // The milestone fires when the clock itself reads 20:00.
    await advance(page, 10 * 60 * 1000 - 1000);
    assert.equal(await text(page, 'prep-clock'), '20:01');
    assert.equal(await page.evaluate(`document.querySelector('#prep-cues li').dataset.state`), 'next');
    await advance(page, 1500);
    assert.equal(await text(page, 'prep-clock'), '20:00');
    assert.equal(await page.evaluate(`document.querySelector('#prep-cues li').dataset.state`), 'done');
    assert.ok(heard(await page.evaluate('window.__said'), 'Prep cue: Answer chosen and three points named.'));
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Deal again with too few topics keeps the cards working and says why on the draw screen, at 1280 and 390', { skip, timeout: 90000 }, async () => {
  for (const width of [1280, 390]) {
    const { chrome, page } = await openRoom({ width });
    const saved = `JSON.parse(localStorage.getItem('prepdraw:v1:current'))`;
    try {
      await page.evaluate(`location.hash = '#topics'`);
      await wait(page, `!document.getElementById('view-topics').hidden`);
      await page.evaluate(`document.getElementById('t-paste').value = 'Invented topic one?\\nInvented topic two?\\nInvented topic three?'`);
      await click(page, '#t-add');
      await wait(page, `document.querySelectorAll('#t-list li').length === 3`);
      await page.evaluate(`location.hash = '#round'`);
      await wait(page, `!document.getElementById('screen-setup').hidden`);
      await click(page, '#format-nsda-usx');
      await wait(page, `/^Deal 3 cards/.test(document.getElementById('deal').textContent)`);
      await click(page, '#deal');
      await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 3`);
      const dealt = await page.evaluate(`${saved}.startedAt`);
      // Take one topic out of the bank while the cards are on the table.
      await page.evaluate(`location.hash = '#topics'`);
      await wait(page, `!document.getElementById('view-topics').hidden`);
      await click(page, '#t-list li button');
      await wait(page, `document.querySelectorAll('#t-list li').length === 2`);
      await page.evaluate(`location.hash = '#round'`);
      await wait(page, `!document.getElementById('screen-draw').hidden`);
      await page.evaluate(`scrollTo(0, 0); document.getElementById('draw-title').focus()`);
      await press(page, 'r');
      const after = await page.evaluate(`(() => {
        const n = document.getElementById('redeal-problem');
        const r = n.getBoundingClientRect();
        return {
          draw: !document.getElementById('screen-draw').hidden,
          cards: document.querySelectorAll('.card:not(:disabled)').length,
          inView: n.getClientRects().length > 0 && r.top >= 0 && r.bottom <= innerHeight,
          text: n.textContent,
          startedAt: ${saved}.startedAt,
        };
      })()`);
      assert.deepEqual(after, {
        draw: true,
        cards: 3,
        inView: true,
        text: 'NSDA United States Extemp deals 3 cards, but only 2 topics match. These cards stay on the table, so choose one, or add topics under Topics and deal again.',
        startedAt: dealt,
      }, `${width}`);
      // Clicking Deal again says the same, and the cards still answer the keyboard.
      await click(page, '#redeal');
      assert.equal(await page.evaluate(`document.getElementById('redeal-problem').hidden`), false);
      await press(page, '2');
      await wait(page, `!document.getElementById('screen-prep').hidden`);
      assert.equal(await page.evaluate(`${saved}.chosen`), 1);
      assert.deepEqual(await pageErrors(page), []);
    } finally {
      await chrome.close();
    }
  }
});

test('Deal again with enough topics deals a fresh set at once', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const saved = `JSON.parse(localStorage.getItem('prepdraw:v1:current'))`;
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    const first = await page.evaluate(`${saved}.cards.map((c) => c.id).join()`);
    await page.evaluate(`document.getElementById('draw-title').focus()`);
    await press(page, 'r');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5 && ${saved}.cards.map((c) => c.id).join() !== ${JSON.stringify(first)}`);
    assert.equal(await page.evaluate(`document.getElementById('redeal-problem').hidden`), true);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Undo after an abandon, with a new deal in between, brings the round back and no decision cue sounds in prep', { skip, timeout: 90000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    await page.evaluate(`(() => { const e = document.getElementById('s-decision-seconds'); e.value = '10'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings')).decisionSeconds`), 10);
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('screen-setup').hidden`);
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await page.send('Emulation.setVirtualTimePolicy', { policy: 'pause' });
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    const topic = await text(page, 'prep-topic');
    await click(page, '#prep-abandon');
    await wait(page, `!document.getElementById('screen-setup').hidden && !document.getElementById('toast').hidden`);
    // A new deal inside the 8 seconds of Undo, with its own 10-second decision cue running.
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    await click(page, '#toast-undo');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    assert.equal(await text(page, 'prep-topic'), topic, 'the abandoned round is back');
    assert.equal(await text(page, 'toast-text'), 'Your round is back. The cards dealt after it were cleared.');
    assert.equal(await active(page), 'prep-title');
    const decision = await text(page, 'decision');
    await advance(page, 12000);
    const said = await page.evaluate('window.__said');
    assert.ok(!said.some((s) => /Decision cue/.test(s)), `nothing about the decision cue during prep: ${said.join(' | ')}`);
    assert.equal(await text(page, 'decision'), decision, 'the newer deal\'s cue stopped counting');
    assert.equal(await page.evaluate(`document.getElementById('screen-prep').hidden`), false);
    assert.match(await text(page, 'prep-clock'), /^29:4\d$/, 'the restored prep clock runs');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

/** Deals, chooses the first card and ends prep, so the Speak screen waits for Start speaking. */
async function toSpeech(page) {
  if (await page.evaluate(`!document.getElementById('deck-empty').hidden`)) await click(page, '#empty-starter');
  await wait(page, `!document.getElementById('deal').disabled`);
  await click(page, '#deal');
  await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
  await click(page, '.card[data-index="0"]');
  await wait(page, `!document.getElementById('screen-prep').hidden`);
  await click(page, '#prep-finish');
  await wait(page, `!document.getElementById('screen-speech').hidden`);
}

test('Space starts and stops the speech after a mouse click on Full screen; from the keyboard Full screen stays a button', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const showing = (id) => `!document.getElementById('${id}').hidden`;
  try {
    // The Start and Stop buttons both say Space. A mouse click on Full screen must not take the key from them.
    await toSpeech(page);
    await mouseClick(page, '#speech-full');
    await wait(page, '!!document.fullscreenElement');
    await press(page, ' ');
    await wait(page, showing('speech-stop'), 3000);
    await mouseClick(page, '#speech-full');
    await wait(page, '!document.fullscreenElement');
    assert.equal(await active(page), 'speech-stop');
    await press(page, ' ');
    await wait(page, showing('screen-ballot'), 3000);

    // Reached with Tab, Full screen is an ordinary button: pressing it twice goes in and out, and the speech runs on.
    await click(page, '#ballot-discard');
    await wait(page, showing('screen-setup'));
    await toSpeech(page);
    await click(page, '#speech-start');
    await tabTo(page, 'speech-full');
    await press(page, 'Enter');
    await wait(page, '!!document.fullscreenElement');
    assert.equal(await active(page), 'speech-full');
    await press(page, 'Enter');
    await wait(page, '!document.fullscreenElement');
    assert.equal(await page.evaluate(showing('speech-stop')), true, 'the speech is still running');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

/** Opens Topics, pastes the lines and adds them; `total` is how many topics the bank then has. */
async function addTopics(page, lines, total) {
  await page.evaluate(`location.hash = '#topics'`);
  await wait(page, `!document.getElementById('view-topics').hidden`);
  await page.evaluate(`document.getElementById('t-paste').value = ${JSON.stringify(lines.join('\n'))}`);
  await click(page, '#t-add');
  await wait(page, `document.querySelectorAll('#t-list li').length === ${total}`);
}
const listed = (page) => page.evaluate(`[...document.querySelectorAll('#t-list li div > span')].filter((e) => !e.className).map((e) => e.textContent)`);

test('Undo of a removed topic brings that topic back and keeps the topics added in between', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, ['Invented topic A?', 'Invented topic B?', 'Invented topic C?'], 3);
    await click(page, '#t-list li:nth-child(2) button');
    await wait(page, `document.querySelectorAll('#t-list li').length === 2 && !document.getElementById('toast').hidden`);
    await addTopics(page, ['Invented topic D?'], 3);
    await click(page, '#toast-undo');
    await wait(page, `[...document.querySelectorAll('#t-list li')].some((li) => li.textContent.includes('Invented topic B?'))`);
    assert.deepEqual(await listed(page), ['Invented topic A?', 'Invented topic B?', 'Invented topic C?', 'Invented topic D?']);
    await reload(page);
    assert.deepEqual((await listed(page)).sort(), ['Invented topic A?', 'Invented topic B?', 'Invented topic C?', 'Invented topic D?'], 'all four are saved');
    // When the Undo cannot be saved, the screen says so and the bank stays as it is.
    await click(page, '#t-list li:first-child button');
    await wait(page, `document.querySelectorAll('#t-list li').length === 3 && !document.getElementById('toast').hidden`);
    await page.evaluate(`IDBObjectStore.prototype.put = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }`);
    await click(page, '#toast-undo');
    await wait(page, `document.getElementById('t-result').dataset.tone === 'error' && !document.getElementById('t-result').hidden`);
    assert.equal((await listed(page)).length, 3);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

/** A second tab on the same profile, on the practice room. */
async function openSecondTab(chrome) {
  const tab = await chrome.openPage();
  await trapErrors(tab);
  await tab.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await goto(tab, `${srv.url}app/`);
  return tab;
}

test('two tabs: changing one setting keeps the choices saved in the other tab', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const tab = await openSecondTab(chrome);
    for (const p of [page, tab]) {
      await p.evaluate(`location.hash = '#settings'`);
      await wait(p, `!document.getElementById('view-settings').hidden`);
    }
    await click(page, '#s-sound');
    await click(tab, '#s-motion');
    const settings = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings'))`);
    assert.equal(settings.sound, true, 'the second tab kept sound on');
    assert.equal(settings.motion, 'reduce');

    // Save again from the first tab without reloading its older copy.
    await click(page, '#s-sound');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
    await reload(tab);
    assert.equal(await tab.evaluate(`document.getElementById('s-sound').checked`), false);
    assert.equal(await tab.evaluate(`document.getElementById('s-motion').checked`), true, 'the first tab kept less motion on');
  } finally {
    await chrome.close();
  }
});

test('a setting that could not be saved goes along with the next one that can', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    await page.evaluate(`window.realSetItem = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }`);
    await click(page, '#s-sound');
    assert.equal(await page.evaluate(`document.getElementById('storage-warning').hidden`), false);
    await page.evaluate(`Storage.prototype.setItem = window.realSetItem`);
    await click(page, '#s-motion');
    const settings = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings'))`);
    assert.equal(settings.sound, true, 'the change that failed is saved too');
    assert.equal(settings.motion, 'reduce');

    // Once another tab has saved, its choice is the newer one.
    await page.evaluate(`Storage.prototype.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }`);
    await click(page, '#s-decision');
    await page.evaluate(`Storage.prototype.setItem = window.realSetItem`);
    const tab = await openSecondTab(chrome);
    await tab.evaluate(`location.hash = '#settings'`);
    await wait(tab, `!document.getElementById('view-settings').hidden`);
    await click(tab, '#s-sound');
    await click(tab, '#s-sound');
    await click(page, '#s-motion');
    const later = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings'))`);
    assert.equal(later.sound, true);
    assert.equal(later.motion, 'system');
    assert.equal(later.decisionCue, true, 'the old change that failed does not come back');
  } finally {
    await chrome.close();
  }
});

test('two tabs: removing a topic in one keeps the topics added in the other', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, ['Invented topic A?', 'Invented topic B?'], 2);
    const tab = await openSecondTab(chrome);
    await addTopics(page, ['Invented topic C?'], 3);
    await tab.evaluate(`location.hash = '#topics'`);
    await wait(tab, `document.querySelectorAll('#t-list li').length === 2`);
    await click(tab, `#t-list button[aria-label="Remove topic: Invented topic A?"]`);
    await wait(tab, `![...document.querySelectorAll('#t-list li')].some((li) => li.textContent.includes('Invented topic A?'))`);
    await reload(page);
    assert.deepEqual((await listed(page)).sort(), ['Invented topic B?', 'Invented topic C?']);
    assert.deepEqual(await listed(tab), ['Invented topic B?', 'Invented topic C?'], 'the tab that made the change now shows both');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

// Two different questions whose ids collide (test/bank.test.js), so the second one added gets a number after its id.
const SAME_ID = ['Should the Federal Reserve change vaccine research for veterans?', 'Can Brazil review visa limits during the recession?'];

test('two tabs: Remove takes out the topic on screen, never another one that has its id now, and Undo returns the same row', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const [one, two] = SAME_ID;
  const remove = (p, words) => click(p, `#t-list button[aria-label="Remove topic: ${words}"]`);
  const stored = (p) => p.evaluate(`(async () => { const S = await import(new URL('../js/engine/store.js', location.href).href); const s = await S.openStore({ storage: localStorage, indexedDB }); const t = await s.topics.list(); s.close(); return t.map((x) => [x.text, ...x.tags]).sort(); })()`);
  try {
    await addTopics(page, [one, 'Kept?'], 2);
    const tab = await openSecondTab(chrome);
    await tab.evaluate(`location.hash = '#topics'`);
    await wait(tab, `document.querySelectorAll('#t-list li').length === 2`);
    // Here the topic goes and another takes over its id; the other tab still shows the first one.
    await remove(page, one);
    await wait(page, `document.querySelectorAll('#t-list li').length === 1`);
    await addTopics(page, [two], 2);
    await remove(tab, one);
    await wait(tab, `!document.getElementById('toast').hidden`);
    assert.deepEqual(await stored(page), [[two], ['Kept?']]);
    assert.equal(await text(tab, 'toast-text'), 'That topic was already gone.');
    assert.equal(await tab.evaluate(`document.getElementById('toast-undo').hidden`), true, 'there is nothing to undo');
    assert.deepEqual((await listed(tab)).sort(), [two, 'Kept?'], 'the list is up to date now');
    // The same question added again with a tag: that is the row removed, and the one Undo brings back.
    await page.evaluate(`document.getElementById('t-tags').value = 'economy'`);
    await addTopics(page, ['Kept?'], 2);
    await remove(tab, 'Kept?');
    await wait(tab, `document.getElementById('toast-text').textContent === 'Topic removed.'`);
    await click(tab, '#toast-undo');
    await wait(tab, `document.querySelectorAll('#t-list li').length === 2`);
    assert.deepEqual(await stored(page), [[two], ['Kept?', 'economy']]);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('a topic used lately waits its turn, also when its id has a number after it', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, SAME_ID, 2);
    // The second question was the topic of the last round.
    await page.evaluate(`(async () => {
      const load = (f) => import(new URL('../js/engine/' + f, location.href).href);
      const [S, B, F, data] = [await load('store.js'), await load('ballot.js'), await load('formats.js'), (await load('formats-data.js')).default];
      const s = await S.openStore({ storage: localStorage, indexedDB });
      await s.rounds.add(B.makeRoundRecord({ id: 'last', at: '2026-10-02T18:00:00Z', preset: F.getPreset(data, 'uil-informative'), topic: ${JSON.stringify(SAME_ID[1])}, prepUsedMs: 1, speechMs: 1, ballot: B.emptyBallot(data.ballot.categories) }));
      s.close();
    })()`);
    await reload(page);
    await page.evaluate(`location.hash = '#round'`);
    await click(page, '#format-custom');
    await page.evaluate(`(() => { const e = document.getElementById('c-draw'); e.value = '1'; e.dispatchEvent(new Event('change')); })()`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 1`);
    assert.equal(await page.evaluate(`document.querySelector('.card-text').textContent`), SAME_ID[0]);
  } finally {
    await chrome.close();
  }
});

test('two tabs: each keeps its own round across a reload, and its outline, whatever the other tab does', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const cards = `[...document.querySelectorAll('.card-text')].map((e) => e.textContent)`;
  const type = (p, words) => p.evaluate(`(() => { const e = document.getElementById('o-answer'); e.value = ${JSON.stringify(words)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    const tab = await openSecondTab(chrome);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    const first = await page.evaluate(cards);
    await click(tab, '#format-nsda-usx');
    await click(tab, '#deal');
    await wait(tab, `document.querySelectorAll('.card:not(:disabled)').length === 3`);
    const second = await tab.evaluate(cards);
    await reload(page);
    assert.deepEqual(await page.evaluate(cards), first, 'the first tab has its own cards back');
    await reload(tab);
    assert.deepEqual(await tab.evaluate(cards), second, 'and so has the second');
    await click(tab, '#change-format');
    await tab.close();

    // A third tab opens while the round is on screen here: it shows the same round, and pausing or abandoning it there
    // takes nothing from this tab.
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await type(page, 'Yes, for two reasons');
    const third = await openSecondTab(chrome);
    assert.equal(await third.evaluate(`document.getElementById('o-answer').value`), 'Yes, for two reasons');
    await type(page, 'Yes, for three reasons');
    await click(third, '#prep-pause');
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('o-answer').value`), 'Yes, for three reasons');
    await click(third, '#prep-abandon');
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-prep').hidden`), false, 'the round is still here');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(third))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a round waiting in this tab is still saved when another tab opens it and lets it go', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    const tab = await openSecondTab(chrome);
    await wait(tab, `!document.getElementById('screen-draw').hidden`);
    await click(tab, '#change-format');
    await wait(tab, `!document.getElementById('screen-setup').hidden`);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-draw').hidden`), false, 'the cards are still on the table here');
    // Delete all in the other tab removes every saved round, this tab's too.
    await click(tab, '#wipe');
    await wait(tab, `!document.getElementById('wipe-confirm').hidden`);
    await click(tab, '#wipe-yes');
    await wait(tab, `!document.getElementById('wipe-result').hidden && document.getElementById('wipe-result').textContent !== ''`, 15000);
    assert.deepEqual(await tab.evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:'))`), []);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-setup').hidden`), false);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: starting or abandoning in another tab does not delete the recording of a round that is still open here', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const recordings = `(async () => { const S = await import(new URL('../js/engine/store.js', location.href).href); const s = await S.openStore({ storage: localStorage, indexedDB }); const ids = (await s.recordings.list()).map((r) => r.id); s.close(); return ids; })()`;
  try {
    await toSpeech(page);
    const roundId = await page.evaluate(`(async () => {
      const S = await import(new URL('../js/engine/store.js', location.href).href);
      const s = await S.openStore({ storage: localStorage, indexedDB });
      const roundId = JSON.parse(localStorage.getItem('prepdraw:v1:current')).id;
      await s.recordings.put({ id: 'rec-' + roundId, roundId, blob: new Blob(['made up'], { type: 'audio/webm' }), mime: 'audio/webm', durationMs: 1000 });
      s.close();
      return roundId;
    })()`);
    // A second tab lets this round go and deals its own; a third tab then starts up and tidies the recordings.
    const second = await openSecondTab(chrome);
    await click(second, '#speech-abandon');
    await wait(second, `!document.getElementById('screen-setup').hidden`);
    await page.evaluate(`document.getElementById('speech-start').click()`);
    await click(second, '#deal');
    await wait(second, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await openSecondTab(chrome);
    assert.deepEqual(await page.evaluate(recordings), [`rec-${roundId}`], 'after the third tab started');
    await new Promise((ok) => setTimeout(ok, 9500));
    assert.deepEqual(await page.evaluate(recordings), [`rec-${roundId}`], 'after the Undo time of the second tab ran out');
  } finally {
    await chrome.close();
  }
});

/** Every kept recording's id, read straight from the database. */
const RECORDINGS = `new Promise((ok, fail) => { const r = indexedDB.open('prepdraw'); r.onerror = () => fail(r.error); r.onsuccess = () => { const q = r.result.transaction('recordings').objectStore('recordings').getAllKeys(); q.onsuccess = () => { r.result.close(); ok(q.result); }; }; })`;

/** Keeps a made-up recording for a round, as an earlier speech would have left it. */
const putRecording = (page, roundId) =>
  page.evaluate(`(async () => {
    const S = await import(new URL('../js/engine/store.js', location.href).href);
    const s = await S.openStore({ storage: localStorage, indexedDB });
    await s.recordings.put({ id: 'rec-${roundId}', roundId: '${roundId}', blob: new Blob(['made up'], { type: 'audio/webm' }), mime: 'audio/webm', durationMs: 1000 });
    s.close();
  })()`);

/** From the Speak screen to the ballot. */
async function toBallot(page) {
  await click(page, '#speech-start');
  await click(page, '#speech-stop');
  await wait(page, `!document.getElementById('screen-ballot').hidden`);
}

test('two tabs: a round saved to the log while another tab is starting keeps its recording', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await toSpeech(page);
    await toBallot(page);
    const roundId = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`);
    await putRecording(page, roundId);
    // The second tab has read the log and waits there, before it goes on starting.
    const tab = await chrome.openPage();
    await trapErrors(tab);
    await tab.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { const getAll = IDBObjectStore.prototype.getAll; let held = false; IDBObjectStore.prototype.getAll = function () {
        if (this.name === 'rounds' && !held) { held = true; const tx = this.transaction; tx.addEventListener('complete', (e) => { if (window.__goOn) return; e.stopImmediatePropagation(); window.__goOn = () => tx.oncomplete(e); }); }
        return getAll.apply(this, arguments);
      }; })();`,
    });
    await tab.goto(`${srv.url}app/`);
    await wait(tab, '!!window.__goOn');
    await click(page, '#ballot-save');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 1`);
    await tab.evaluate('window.__goOn()');
    await wait(tab, `document.documentElement.dataset.ready === 'true'`);
    assert.deepEqual(await page.evaluate(RECORDINGS), [`rec-${roundId}`]);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: with storage full, a new tab leaves the round of the open tab alone', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await toSpeech(page);
    const round = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`);
    // Fills the storage until a second copy of the round no longer fits.
    await page.evaluate(`(() => {
      const room = localStorage.getItem('prepdraw:v1:current').length / 2;
      let n = 0;
      for (let size = 2 ** 22; size > room; size /= 2) {
        for (;;) { try { localStorage.setItem('filler' + n, 'x'.repeat(size)); n += 1; } catch { break; } }
      }
    })()`);
    const tab = await openSecondTab(chrome);
    await wait(tab, `!document.getElementById('screen-setup').hidden`);
    assert.equal(await tab.evaluate(`sessionStorage.getItem('prepdraw:v1:round')`), null, 'it took no place');
    await reload(page);
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`), round);
    assert.equal(await page.evaluate(`document.getElementById('screen-speech').hidden`), false, 'the first tab goes on with its round');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
    // Once the first tab is closed, nobody holds the round and the next tab takes it up.
    await page.close();
    const later = await openSecondTab(chrome);
    await wait(later, `!document.getElementById('screen-speech').hidden`);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a recording that begins while another tab is starting is kept', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    // This page keeps the recordings busy, so the starting tab has asked for them and waits for the answer.
    await page.evaluate(`new Promise((ok) => { const r = indexedDB.open('prepdraw'); r.onsuccess = () => {
      const store = r.result.transaction('recordings', 'readwrite').objectStore('recordings');
      const spin = () => { if (window.__late) store.put(window.__late); else store.get('none').onsuccess = spin; };
      spin(); ok();
    }; })`);
    const tab = await chrome.openPage();
    await trapErrors(tab);
    await tab.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { const getAll = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function () { if (this.name === 'recordings') window.__asked = true; return getAll.apply(this, arguments); }; })();`,
    });
    await tab.goto(`${srv.url}app/`);
    await wait(tab, 'window.__asked');
    await page.evaluate(`(() => { localStorage.setItem('prepdraw:v1:current', JSON.stringify({ v: 1, id: 'late' })); window.__late = { id: 'rec-late', roundId: 'late', blob: new Blob(['made up']), mime: 'audio/webm', durationMs: 1 }; })()`);
    await wait(tab, `document.documentElement.dataset.ready === 'true'`);
    assert.deepEqual(await page.evaluate(RECORDINGS), ['rec-late']);
  } finally {
    await chrome.close();
  }
});

const notesIn = (page) => page.evaluate(`document.getElementById('b-notes').value`);
const typeNotes = (page, words) => page.evaluate(`(() => { const e = document.getElementById('b-notes'); e.value = ${JSON.stringify(words)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
const saveRound = async (page) => {
  await click(page, '#ballot-save');
  await wait(page, `!document.getElementById('view-log').hidden`);
};
/** How many rows of the log offer to play a recording. */
const listenButtons = (page) => page.evaluate(`[...document.querySelectorAll('#log-rows button')].filter((b) => b.textContent === 'Listen').length`);
/** What the log holds, read straight from the database. */
const LOGGED = `new Promise((ok, fail) => { const r = indexedDB.open('prepdraw'); r.onerror = () => fail(r.error); r.onsuccess = () => { const q = r.result.transaction('rounds').objectStore('rounds').getAll(); q.onsuccess = () => { r.result.close(); ok(q.result.map(({ id, notes }) => ({ id, notes }))); }; }; })`;

/** One round with a recording, on the ballot in two tabs, with the notes 'Shared.' in both. */
async function sameBallotTwice(chrome, page) {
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

test('two tabs: notes typed on a round that another tab has saved come back after a reload, and saving them keeps both', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab, roundId } = await sameBallotTwice(chrome, page);
    await typeNotes(page, 'Typed in the first tab.');
    await typeNotes(tab, 'Typed in the second tab.');
    await saveRound(tab);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-ballot').hidden`), false, 'the ballot is back');
    assert.equal(await notesIn(page), 'Typed in the first tab.');
    assert.equal(await text(page, 'toast-text'), 'This round is already in the Log, but this copy is different. Saving it keeps both.');
    await saveRound(page);
    const logged = await page.evaluate(LOGGED);
    assert.deepEqual(logged.map((r) => r.notes).sort(), ['Typed in the first tab.', 'Typed in the second tab.']);
    assert.equal(logged.find((r) => r.id === roundId).notes, 'Typed in the second tab.', 'the round saved first is as it was');
    assert.deepEqual(await page.evaluate(RECORDINGS), logged.map((r) => `rec-${r.id}`).sort(), 'and each has the recording');
    assert.equal(await listenButtons(page), 2);
    await reload(page);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 2);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: when both save the same round, the second is kept beside the first and says so', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab } = await sameBallotTwice(chrome, page);
    await typeNotes(tab, 'Typed in the second tab.');
    await saveRound(tab);
    await typeNotes(page, 'Typed in the first tab.');
    await saveRound(page);
    assert.deepEqual((await page.evaluate(LOGGED)).map((r) => r.notes).sort(), ['Typed in the first tab.', 'Typed in the second tab.']);
    assert.equal(await text(page, 'toast-text'), 'Another tab had already saved this round, so the Log now has both copies.');
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 2, 'both are on screen');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('the Log shows its rounds at once, while storage has not answered yet', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await toSpeech(page);
    await toBallot(page);
    await saveRound(page);
    await page.evaluate(`location.hash = '#round'`);
    await reload(page);
    await page.evaluate(`(() => { const getAll = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function () {
      this.transaction.addEventListener('complete', (e) => e.stopImmediatePropagation());
      return getAll.apply(this, arguments);
    }; })()`);
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden`);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 1);
    assert.equal(await text(page, 'log-count'), '1 round, kept on this device.');
  } finally {
    await chrome.close();
  }
});

test('two tabs: opening the Log shows rounds saved in another tab and drops deleted ones', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab } = await sameBallotTwice(chrome, page);
    await typeNotes(page, 'First tab round.');
    await saveRound(page);
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);

    await typeNotes(tab, 'Second tab round.');
    await saveRound(tab);
    await wait(tab, `document.querySelectorAll('#log-rows tr').length === 2`);

    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 2`);
    assert.equal(await text(page, 'log-count'), '2 rounds, kept on this device.');
    assert.equal(await listenButtons(page), 2, 'each round keeps its own recording');

    await click(tab, `#log-rows button[aria-label^="Delete the round"]`);
    await wait(tab, `document.querySelectorAll('#log-rows tr').length === 1`);

    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    assert.equal(await text(page, 'log-count'), '1 round, kept on this device.');
    assert.equal(await listenButtons(page), 1, 'each round keeps its own recording');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a copy with nothing in it that the log does not have is not brought back, and saving it adds nothing', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab, roundId } = await sameBallotTwice(chrome, page);
    await saveRound(tab);
    await saveRound(page);
    assert.deepEqual(await page.evaluate(LOGGED), [{ id: roundId, notes: 'Shared.' }], 'the same round twice is one entry');
    await click(page, `[data-nav="round"]`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    const third = await openSecondTab(chrome);
    await wait(page, `Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current')).length === 2`);
    await click(third, '.card[data-index="0"]');
    await wait(third, `!document.getElementById('screen-prep').hidden`);
    await click(third, '#prep-finish');
    await toBallot(third);
    await saveRound(third);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-setup').hidden`), false, 'cards nobody chose from are let go');
    assert.deepEqual(await page.evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current'))`), []);
  } finally {
    await chrome.close();
  }
});

test('a 1-minute custom speech shows "1 minute to go" on the time card', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await click(page, '#format-custom');
    await page.evaluate(`(() => { const e = document.getElementById('c-speech'); e.value = '1'; e.dispatchEvent(new Event('change')); })()`);
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    assert.equal(await text(page, 'timecard-big'), '1');
    assert.equal(await text(page, 'timecard-small'), 'minute to go');
  } finally {
    await chrome.close();
  }
});

/** Holds a key down: one press, then the repeats the keyboard sends until it is let go. */
async function hold(page, key, code, keyCode, text) {
  const base = { key, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode };
  for (let i = 0; i < 6; i += 1) await page.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, text, unmodifiedText: text, autoRepeat: i > 0 });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

test('a key held down counts as one press: Finish prep does not run on into the speech and the ballot', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const shown = () => page.evaluate(`[...document.querySelectorAll('[data-screen]')].find((s) => !s.hidden).dataset.screen`);
  try {
    await toSpeech(page);
    await click(page, '#speech-abandon');
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await page.evaluate(`document.getElementById('prep-finish').focus()`);
    await hold(page, 'Enter', 'Enter', 13, '\r');
    assert.equal(await shown(), 'speech');
    assert.equal(await page.evaluate(`document.getElementById('speech-start').hidden`), false, 'the speech has not started');
    // Space with the focus on the page starts the speech, and only that.
    await page.evaluate('document.activeElement.blur()');
    await hold(page, ' ', 'Space', 32, ' ');
    assert.equal(await shown(), 'speech');
    assert.equal(await page.evaluate(`document.getElementById('speech-stop').hidden`), false, 'the speech is running');
    await press(page, ' ');
    assert.equal(await shown(), 'ballot', 'a new press stops it');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('part of a minute in the Custom numbers is rounded, so the round is as long as the fields say', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#format-custom');
    for (const [id, value] of [['c-prep', '1.5'], ['c-speech', '2.5']]) await page.evaluate(`(() => { const e = document.getElementById('${id}'); e.value = '${value}'; e.dispatchEvent(new Event('change')); })()`);
    assert.deepEqual(await page.evaluate(`['c-prep', 'c-speech'].map((id) => document.getElementById(id).value)`), ['2', '3']);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    assert.equal(await text(page, 'prep-format'), 'Custom. 2:00 to prepare.');
    await click(page, '#prep-finish');
    assert.equal(await text(page, 'speech-clock'), '3:00');
    assert.equal(await text(page, 'timecard-big'), '3');
  } finally {
    await chrome.close();
  }
});

test('when the picked tag is gone from the bank, the deal draws from what the list shows', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const from = () => page.evaluate(`document.getElementById('draw-from').selectedOptions[0].text`);
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await page.evaluate(`document.getElementById('t-tags').value = 'mine'`);
    await addTopics(page, ['Is this the only one of mine?'], 41);
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);
    await page.evaluate(`(() => { const e = document.getElementById('draw-from'); e.value = 'mine'; e.dispatchEvent(new Event('change')); })()`);
    assert.equal(await from(), 'Tagged mine, 1 topic');
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    await page.evaluate(`[...document.querySelectorAll('#t-list li')].find((l) => l.textContent.includes('only one of mine')).querySelector('button').click()`);
    await wait(page, `document.querySelectorAll('#t-list li').length === 40`);
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);
    assert.match(await from(), /^Matched to the format: informative/);
    const strays = await page.evaluate(`(async () => {
      const { STARTER, starterTags } = await import(new URL('../js/engine/starter.js', location.href).href);
      const other = new Set(STARTER.topics.filter((q) => !starterTags(q).includes('informative')).map((q) => q.text));
      const found = [];
      for (let i = 0; i < 8; i += 1) {
        document.getElementById(i ? 'redeal' : 'deal').click();
        const until = Date.now() + 5000;
        while (document.querySelectorAll('.card:not(:disabled)').length < 5 || document.querySelector('#deal').offsetParent) {
          if (Date.now() > until) throw new Error('the deal did not finish');
          await new Promise((ok) => setTimeout(ok, 20));
        }
        await new Promise((ok) => setTimeout(ok, 20));
        for (const c of document.querySelectorAll('.card-text')) if (other.has(c.textContent)) found.push(c.textContent);
      }
      return found;
    })()`);
    assert.deepEqual(strays, []);
  } finally {
    await chrome.close();
  }
});

test('abandoning a speech leaves full screen, as Stop does', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await toSpeech(page);
    await mouseClick(page, '#speech-full');
    await wait(page, '!!document.fullscreenElement');
    await click(page, '#speech-abandon');
    await wait(page, `!document.getElementById('screen-setup').hidden`);
    await wait(page, '!document.fullscreenElement', 3000);
  } finally {
    await chrome.close();
  }
});

test('on a narrow phone a long word, a long tag and the Topics form stay inside the screen', { skip, timeout: 60000 }, async () => {
  // Every box and every line of text that ends past the edge of the screen, or of the Add topics panel.
  const PAST_THE_EDGE = `(() => {
    const out = [];
    const view = document.querySelector('[data-view]:not([hidden])');
    const panel = view.querySelector('.panel');
    for (const e of view.querySelectorAll('*')) {
      if (e.getClientRects().length === 0 || e.closest('.visually-hidden')) continue;
      const rects = [e.getBoundingClientRect()];
      for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) { const r = document.createRange(); r.selectNodeContents(n); rects.push(...r.getClientRects()); }
      const edge = panel && panel !== e && panel.contains(e) ? panel.getBoundingClientRect().right : document.documentElement.clientWidth;
      if (rects.some((r) => r.right > edge + 1)) out.push(view.id + ' ' + e.tagName.toLowerCase() + (e.id ? '#' + e.id : '.' + e.className));
    }
    return out;
  })()`;
  const { chrome, page } = await openRoom({ width: 320 });
  const LONG_TAG = 'w'.repeat(32);
  const problems = [];
  try {
    await page.evaluate(`document.getElementById('t-tags').value = '${LONG_TAG}'`);
    await addTopics(page, [`Is https://example.org/${'made-up'.repeat(12).replaceAll('-', '')} an invented address?`], 1);
    problems.push(...(await page.evaluate(PAST_THE_EDGE)));
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);
    await click(page, '#format-custom');
    await page.evaluate(`(() => { const e = document.getElementById('c-draw'); e.value = '1'; e.dispatchEvent(new Event('change')); const s = document.getElementById('draw-from'); s.value = '${LONG_TAG}'; s.dispatchEvent(new Event('change')); })()`);
    problems.push(...(await page.evaluate(PAST_THE_EDGE)));
    await toSpeech(page);
    problems.push(...(await page.evaluate(PAST_THE_EDGE)));
    await click(page, '#speech-start');
    await click(page, '#speech-stop');
    problems.push(...(await page.evaluate(PAST_THE_EDGE)));
    await page.evaluate(`(() => { const e = document.getElementById('b-notes'); e.value = 'n'.repeat(90); e.dispatchEvent(new Event('input')); })()`);
    await click(page, '#ballot-save');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 1`);
    problems.push(...(await page.evaluate(PAST_THE_EDGE)));
    assert.deepEqual(problems, []);
  } finally {
    await chrome.close();
  }
});

test('custom prep announces 40 minutes before the first preset milestone', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await click(page, '#format-custom');
    await page.evaluate(`(() => { const e = document.getElementById('c-prep'); e.value = '45'; e.dispatchEvent(new Event('change')); })()`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await shiftRound(page, 4 * 60 * 1000 + 58 * 1000);
    await advance(page, 4200);
    assert.ok(heard(await page.evaluate('window.__said'), '40 minutes left of prep.'));
  } finally {
    await chrome.close();
  }
});
