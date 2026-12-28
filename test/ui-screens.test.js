// The practice room in headless Google Chrome, continued from ui.test.js: how the screens look and read, and what the
// controls do. It is a file of its own so that CI can run it beside the others.
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { A11Y_CHECK } from '../tools/e2e/a11y.js';
import { click, goto, mouseClick, pageErrors, press, reload, seedDemoRounds, shiftRound, wait } from '../tools/e2e/app.js';
import { active, addTopics, advance, heard, hold, listed, LOGGED, openRoom, openSecondTab, putRecording, SAME_ID, saveRound, skip, srv, tabTo, text, toBallot, toSpeech, typeNotes } from './helpers/room.js';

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

test('Undo of a removed topic brings that topic back and keeps the topics added in between', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, ['Invented topic A?', 'Invented topic B?', 'Invented topic C?'], 3);
    await click(page, '#t-list li:nth-child(2) button');
    await wait(page, `document.querySelectorAll('#t-list li').length === 2 && !document.getElementById('toast').hidden`);
    await addTopics(page, ['Invented topic D?'], 3);
    await page.evaluate(`document.getElementById('toast-undo').focus()`);
    await press(page, 'Enter');
    await wait(page, `[...document.querySelectorAll('#t-list li')].some((li) => li.textContent.includes('Invented topic B?'))`);
    assert.equal(await page.evaluate(`document.activeElement.closest('li')?.querySelector('span').textContent`), 'Invented topic B?');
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
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 1`);
    assert.equal(await page.evaluate(`document.querySelector('.card-text').textContent`), SAME_ID[0]);
  } finally {
    await chrome.close();
  }
});

test('long Log notes expand one at a time without losing focus or changing saved notes', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const exact = 'a'.repeat(160);
    const first = 'b'.repeat(160) + ' Slow down.';
    const second = 'c'.repeat(161);
    for (const note of [exact, first, second]) {
      await click(page, '[data-nav="round"]');
      await wait(page, `!document.getElementById('view-round').hidden`);
      await toSpeech(page);
      await toBallot(page);
      await typeNotes(page, note);
      await saveRound(page);
    }
    const saved = await page.evaluate(LOGGED);
    assert.deepEqual(saved.map((r) => r.notes).sort(), [exact, first, second]);
    const notes = () => page.evaluate(`[...document.querySelectorAll('#log-rows .topic p')].map((p) => p.textContent)`);
    const preview = (s) => s.slice(0, 157) + '...';
    assert.deepEqual(await notes(), [preview(second), preview(first), exact]);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows .topic button').length`), 2);
    const selector = '#log-rows tr:nth-child(2) .topic button';
    const check = async (expanded) => {
      const label = expanded ? 'Show less' : 'Show full note';
      const state = await page.evaluate(`(() => {
        const b = document.querySelector('${selector}');
        return [b.textContent, b.getAttribute('aria-expanded'), b.getAttribute('aria-label'), b.closest('tr').querySelector('time').textContent];
      })()`);
      assert.deepEqual(state, [label, String(expanded), label + ' for the round on ' + state[3], state[3]]);
      assert.deepEqual(await notes(), [preview(second), expanded ? first : preview(first), exact]);
    };
    await check(false);
    await page.evaluate(`document.querySelector('${selector}').focus()`);
    await press(page, 'Enter');
    await check(true);
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('${selector}')`), true);
    await click(page, '[data-nav="topics"]');
    await wait(page, `!document.getElementById('view-topics').hidden`);
    await click(page, '[data-nav="log"]');
    await wait(page, `!document.getElementById('view-log').hidden`);
    await check(true);
    await mouseClick(page, selector);
    await check(false);
    assert.equal(await page.evaluate(`document.activeElement === document.querySelector('${selector}')`), true);
    assert.deepEqual(await page.evaluate(LOGGED), saved);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Log redraw keeps keyboard focus on the same round and control during Undo', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await seedDemoRounds(page);
    await putRecording(page, 'demo4');
    await click(page, '[data-nav="log"]');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 6`);
    const controls = ['button[aria-label^="Delete"]', 'button[aria-label^="Listen"]', 'summary'];
    const focused = [];
    for (const selector of controls) {
      await click(page, '#log-rows button[aria-label^="Delete the round"]');
      await wait(page, `document.querySelectorAll('#log-rows tr').length === 5`);
      // Move focus before the asynchronous Undo puts the newest round back above this one.
      await page.evaluate(`document.getElementById('toast-undo').click(); document.querySelector('#log-rows tr:first-child ${selector}').focus()`);
      await wait(page, `document.querySelectorAll('#log-rows tr').length === 6`);
      focused.push(await page.evaluate(`document.activeElement === document.querySelector('#log-rows tr:nth-child(2) ${selector}')`));
    }
    assert.deepEqual(focused, [true, true, true]);
    await click(page, '#log-delete-demo4');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 5`);
    await page.evaluate(`document.getElementById('toast-undo').focus()`);
    await press(page, 'Enter');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 6`);
    assert.equal(await active(page), 'log-delete-demo4');
    assert.deepEqual(await pageErrors(page), []);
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

test('compare category averages on a phone by keyboard and read the table through the accessibility tree', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ width: 320 });
  try {
    await seedDemoRounds(page);
    await click(page, '[data-nav="log"]');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 6`);
    const panel = `document.getElementById('category-trend')`;
    assert.equal(await page.evaluate(`!!${panel} && !${panel}.hidden && !${panel}.open`), true);
    await tabTo(page, 'compare-scores');
    await press(page, 'Enter');
    assert.equal(await page.evaluate(`${panel}.open`), true);
    const row = (n) => page.evaluate(`[...${panel}.querySelectorAll('tbody tr:nth-child(${n}) > *')].map(e => e.innerText)`);
    assert.deepEqual(await row(1), ['Analysis and Content', '3.3', '4.0']);
    assert.deepEqual(await row(6), ['Vocal Delivery', '3.0', '3.7']);
    assert.deepEqual((await page.evaluate(A11Y_CHECK)).failures, []);
    const { nodes } = await page.send('Accessibility.getFullAXTree');
    const names = (role) => nodes.filter((n) => !n.ignored && n.role.value === role).map((n) => n.name.value);
    assert.ok(names('table').includes('Average self-scores by category, older and newer scored rounds'));
    assert.ok(names('columnheader').includes('Older 3'));
    assert.ok(names('columnheader').includes('Newer 3'));
    assert.ok(names('rowheader').includes('Vocal Delivery'));
    assert.ok(names('cell').includes('3.7'));

    await click(page, '#log-delete-demo5');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 5`);
    assert.equal(await page.evaluate(`${panel}.open`), true);
    assert.deepEqual(await row(1), ['Analysis and Content', '3.0', '4.0']);
    await page.evaluate(`document.getElementById('toast-undo').click(); document.getElementById('compare-scores').focus()`);
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 6`);
    assert.equal(await active(page), 'compare-scores');
    assert.deepEqual(await row(1), ['Analysis and Content', '3.3', '4.0']);
    await press(page, ' ');
    assert.equal(await page.evaluate(`${panel}.open`), false);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Log scores after a reload show the full ballot behind the average on a phone', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ width: 320 });
  try {
    await toSpeech(page);
    await toBallot(page);
    await click(page, '#score-body-3');
    await click(page, '#score-vocal-5');
    await saveRound(page);
    await click(page, '[data-nav="round"]');
    await wait(page, `!document.getElementById('view-round').hidden`);
    await toSpeech(page);
    await toBallot(page);
    await saveRound(page);
    // Older ballots may lack current categories and keep scores under other ids.
    await page.evaluate(`(async () => {
      const { openStore } = await import(new URL('../js/engine/store.js', location.href).href);
      const store = await openStore({ storage: localStorage, indexedDB });
      const [round] = await store.rounds.list();
      await store.rounds.add({ ...round, id: 'older', at: '2020-01-01T00:00:00Z', scores: { timing: 2, body: 3 } });
      store.close();
    })()`);
    await reload(page);
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 3`);
    await click(page, '#compare-scores');
    const rows = await page.evaluate(`[...document.querySelectorAll('#category-rows tr')].map(r => [...r.cells].map(c => c.innerText))`);
    assert.deepEqual(rows[5], ['Vocal Delivery', 'Not scored', '5.0']);
    assert.deepEqual(rows.at(-1), ['timing', '2.0', 'Not scored']);
    assert.deepEqual((await page.evaluate(A11Y_CHECK)).failures, []);
    const cells = `document.querySelectorAll('#log-rows td[data-label="Score"] .cell')`;
    assert.deepEqual(await page.evaluate(`[...${cells}].map((c) => [c.firstChild.textContent, c.querySelector('summary')?.textContent ?? null, c.querySelector('details')?.open ?? null])`),
      [['Not scored', null, null], ['4.0', 'Scores', false], ['2.5', 'Scores', false]]);
    await click(page, '#log-rows summary');
    const ballot = [
      'Analysis and Content: Not scored', 'Introduction: Not scored', 'Body: 3 out of 5', 'Conclusion: Not scored',
      'Language Style: Not scored', 'Vocal Delivery: 5 out of 5', 'Physical Delivery: Not scored',
    ];
    const shown = () => page.evaluate(`[...document.querySelectorAll('#log-rows details[open] li')].map((li) => li.innerText)`);
    assert.deepEqual(await shown(), ballot);
    assert.equal(await page.evaluate(`${cells}[1].firstChild.textContent`), '4.0');
    assert.equal(await page.evaluate(`${cells}[1].scrollWidth <= ${cells}[1].clientWidth + 1`), true);
    await click(page, '#log-rows summary');
    await click(page, '#log-rows tr:last-child summary');
    ballot[5] = 'Vocal Delivery: Not scored';
    assert.deepEqual(await shown(), [...ballot, 'timing: 2 out of 5']);
    // With two scored rounds in each half, a category scored in only one of them says so.
    await page.evaluate(`(async () => {
      const { openStore } = await import(new URL('../js/engine/store.js', location.href).href);
      const store = await openStore({ storage: localStorage, indexedDB });
      const [round] = await store.rounds.list();
      await store.rounds.add({ ...round, id: 'oldest', at: '2019-01-01T00:00:00Z', scores: { body: 1 } });
      await store.rounds.add({ ...round, id: 'middle', at: '2021-01-01T00:00:00Z', scores: { body: 4 } });
      store.close();
    })()`);
    await reload(page);
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 5`);
    await click(page, '#compare-scores');
    assert.deepEqual(await page.evaluate(`[...document.querySelectorAll('#category-trend tr')].map(r => [...r.cells].map(c => c.innerText))`).then((r) => [r[0], r[6], r.at(-1)]),
      [['Category', 'Older 2', 'Newer 2'], ['Vocal Delivery', 'Not scored', '5.0\n1 score'], ['timing', '2.0\n1 score', 'Not scored']]);
    assert.deepEqual(await pageErrors(page), []);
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
    await wait(page, `!document.getElementById('deal').disabled`);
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

test('a card is called what it shows, so voice control finds it', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    const cards = await page.evaluate(`[...document.querySelectorAll('.card')].map((c) => [
      c.getAttribute('aria-label'),
      c.querySelector('.card-meta span').textContent + ': ' + c.querySelector('.card-text').textContent,
    ])`);
    assert.ok(cards.length > 1);
    for (const [name, shown] of cards) assert.equal(name, shown);
  } finally {
    await chrome.close();
  }
});
