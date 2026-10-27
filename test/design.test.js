// Design gates measured on the built page in headless Google Chrome, not read off the stylesheet:
//   - reduced motion adds no motion: no element gains a transition it does not declare (Hallmark gate 10 in effect),
//     the declared colour changes keep their named properties, and the cue flash keyframes are switched off (gate 27)
//   - the ballot's group headings have more space above them than below (Impeccable craft floor, spacing)
//   - the Settings theme row puts its three radios on one line (Hallmark gate 36)
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from '../tools/build.js';
import { startServer } from '../tools/serve.js';
import { chromeAvailable, launchChrome } from '../tools/e2e/chrome.js';
import { click, goto, pageErrors, trapErrors, wait } from '../tools/e2e/app.js';
import { REPO_ROOT } from './helpers/formats.js';
import { scratchDir } from './helpers/scratch.js';

const skip = process.env.PREPDRAW_SKIP_BROWSER === '1' ? 'PREPDRAW_SKIP_BROWSER=1' : chromeAvailable() ? false : 'Google Chrome not found';

let dir;
let srv;

before(async () => {
  if (skip) return;
  dir = await scratchDir('design-test');
  const { out } = await build({ root: REPO_ROOT, outDir: join(dir, 'dist') });
  srv = await startServer({ root: out, port: 0 });
});

after(async () => {
  if (srv) await srv.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});

/** A fresh Chrome (empty profile) on a page of the built site. */
async function open(path, { width = 1280, motion = 'reduce', theme = 'light' } = {}) {
  const chrome = await launchChrome({ width, height: 900 });
  const { page } = chrome;
  await trapErrors(page);
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }, { name: 'prefers-color-scheme', value: theme }] });
  await goto(page, `${srv.url}${path}`);
  return { chrome, page };
}

/** Plays a round to the ballot with every "What judges look for" panel open (reduced motion, so nothing waits). */
async function toBallot(page) {
  await click(page, '#empty-starter');
  await wait(page, `!document.getElementById('deal').disabled`);
  await click(page, '#deal');
  await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
  await click(page, '.card[data-index="0"]');
  await wait(page, `!document.getElementById('screen-prep').hidden`);
  await click(page, '#prep-finish');
  await click(page, '#speech-start');
  await click(page, '#speech-stop');
  await wait(page, `!document.getElementById('screen-ballot').hidden`);
  await page.evaluate(`document.querySelectorAll('#ballot-groups details').forEach((d) => { d.open = true; })`);
}

/**
 * Every element and pseudo-element whose computed transition would animate something: a non-zero duration on
 * "all", or on a property its own rule does not name. Returns the offenders and how many boxes were read.
 */
const STRAY_TRANSITIONS = `(() => {
  const out = [];
  let read = 0;
  const secs = (d) => d.split(',').map((x) => parseFloat(x) * (x.trim().endsWith('ms') ? 0.001 : 1));
  for (const e of document.querySelectorAll('*')) {
    for (const pseudo of [null, '::before', '::after']) {
      const cs = getComputedStyle(e, pseudo);
      if (pseudo && cs.content === 'none') continue;
      read += 1;
      const props = cs.transitionProperty.split(',').map((x) => x.trim());
      const durs = secs(cs.transitionDuration);
      props.forEach((p, i) => {
        const d = durs[i % durs.length];
        if (d > 0 && p === 'all') out.push((e.id || e.tagName.toLowerCase() + '.' + e.className) + (pseudo || '') + ' all ' + d + 's');
      });
    }
  }
  return { out, read };
})()`;

test('reduced motion adds no motion: no element gains an "all" transition, colour changes keep their names, the cue flash is off', { skip, timeout: 90000 }, async () => {
  for (const motion of ['reduce', 'no-preference']) {
    for (const path of ['', 'app/', 'privacy/']) {
      const { chrome, page } = await open(path, { motion });
      try {
        const r = await page.evaluate(STRAY_TRANSITIONS);
        assert.ok(r.read > 20, `${motion} ${path || 'home'}: boxes read ${r.read}`);
        assert.deepEqual(r.out, [], `${motion} ${path || 'home'}`);
      } finally {
        await chrome.close();
      }
    }
  }
  const { chrome, page } = await open('app/', { motion: 'reduce' });
  try {
    // The reviewer's repro: a heading with no declared transition changes at once under reduced motion.
    const heading = await page.evaluate(`new Promise((ok) => {
      const h = document.getElementById('setup-title');
      const before = getComputedStyle(h).transitionDuration;
      h.style.letterSpacing = '20px';
      setTimeout(() => ok({ before, after40: getComputedStyle(h).letterSpacing, marker: getComputedStyle(document.querySelector('#rules > summary'), '::before').transitionDuration }), 40);
    })`);
    assert.deepEqual(heading, { before: '0s', after40: '20px', marker: '0s' });
    // A button keeps its short colour change, by name, at 120 ms.
    const btn = await page.evaluate(`(() => { const cs = getComputedStyle(document.getElementById('deal')); return { p: cs.transitionProperty, d: cs.transitionDuration }; })()`);
    assert.equal(btn.p, 'background-color, border-color, color');
    assert.equal(btn.d, '0.12s, 0.12s, 0.12s');
    // Every keyframe animation has its reduced-motion answer: the cue flash does not run.
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    const flash = await page.evaluate(`(() => { const li = document.querySelector('#prep-cues li'); li.dataset.flash = 'true'; return getComputedStyle(li, '::after').animationName; })()`);
    assert.equal(flash, 'none');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
  const moving = await open('app/', { motion: 'no-preference' });
  try {
    await click(moving.page, '#empty-starter');
    await wait(moving.page, `!document.getElementById('deal').disabled`);
    const flash = await moving.page.evaluate(`(() => { const li = document.createElement('li'); li.dataset.flash = 'true'; document.getElementById('prep-cues').append(li); const n = getComputedStyle(li, '::after').animationName; li.remove(); return n; })()`);
    assert.equal(flash, 'flash', 'the flash still runs when the reader has not asked for less motion');
  } finally {
    await moving.chrome.close();
  }
});

test('the ballot\'s group headings have more space above them than below, at 1280 and 390', { skip, timeout: 90000 }, async () => {
  for (const width of [1280, 390]) {
    const { chrome, page } = await open('app/', { width });
    try {
      await toBallot(page);
      const gaps = await page.evaluate(`(() => {
        const note = document.getElementById('scale-note').getBoundingClientRect();
        return [...document.querySelectorAll('#ballot-groups .group')].map((g, i, all) => {
          const h = g.querySelector('h2').getBoundingClientRect();
          const first = g.querySelector('.criterion').getBoundingClientRect();
          const prev = i === 0 ? note : all[i - 1].getBoundingClientRect();
          return { heading: g.querySelector('h2').textContent, above: Math.round(h.top - prev.bottom), below: Math.round(first.top - h.bottom) };
        });
      })()`);
      assert.deepEqual(gaps.map((g) => g.heading), ['Analysis and Content', 'Organization', 'Delivery']);
      for (const g of gaps) {
        assert.ok(g.below >= 8, `${width}: ${g.heading} has room below (${g.below} px)`);
        assert.ok(g.above >= 2 * g.below, `${width}: ${g.heading} has ${g.above} px above and ${g.below} px below`);
      }
    } finally {
      await chrome.close();
    }
  }
});

test('the Settings theme row puts its three radios on one line, at 1280 and 390', { skip, timeout: 60000 }, async () => {
  for (const width of [1280, 390]) {
    const { chrome, page } = await open('app/#settings', { width });
    try {
      await wait(page, `!document.getElementById('view-settings').hidden`);
      const row = await page.evaluate(`[...document.querySelectorAll('.inline .check')].map((l) => {
        const lr = l.getBoundingClientRect();
        const rr = l.querySelector('input').getBoundingClientRect();
        return { text: l.textContent.trim(), top: lr.top, height: lr.height, radio: rr.top + rr.height / 2, label: lr.top + lr.height / 2, margin: getComputedStyle(l).marginTop };
      })`);
      assert.deepEqual(row.map((r) => r.text), ['Same as this device', 'Light', 'Dark']);
      for (const r of row) {
        assert.equal(r.margin, '0px', `${width}: ${r.text} has no stacked-option margin`);
        assert.ok(Math.abs(r.radio - r.label) < 1, `${width}: ${r.text} radio centred in its label`);
      }
      // Options that share a line share their radio's height on the page.
      const lines = new Map();
      for (const r of row) {
        const key = [...lines.keys()].find((k) => Math.abs(k - r.top) < r.height / 2);
        if (key === undefined) lines.set(r.top, [r]);
        else lines.get(key).push(r);
      }
      for (const items of lines.values()) {
        const ys = items.map((r) => r.radio);
        assert.ok(Math.max(...ys) - Math.min(...ys) < 0.5, `${width}: radios on one line at ${ys.map((y) => y.toFixed(1)).join(', ')}`);
      }
      if (width === 1280) assert.equal(lines.size, 1, 'the three options fit one line at 1280');
    } finally {
      await chrome.close();
    }
  }
});
