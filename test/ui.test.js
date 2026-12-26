// The practice room in headless Google Chrome, on the built site under the real headers:
//   - a full round on the real UIL preset, run on Chrome's virtual time so 30:00 of prep and 7:12 of speech take
//     seconds while the real ticker fires every cue at its moment
//   - the same round on the keyboard alone, with every control on every screen reached by Tab
//   - the draw's motion, and none of it under reduced motion
//   - refresh in the middle of prep restores the round; read dates follow the reader's time zone
//   - the topic file notice word for word, a file with no topics, refused storage, the nested 404 page
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { A11Y_CHECK } from '../tools/e2e/a11y.js';
import { click, goto, pageErrors, press, reload, shiftRound, trapErrors, wait } from '../tools/e2e/app.js';
import { FILE_NOTICES } from '../src/engine/bank.js';
import { active, advance, dir, get, heard, MOVING, openRoom, skip, srv, tabEverywhere, tabTo, tabUntil, text } from './helpers/room.js';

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

test('long topic lines explain how to fix a paste or file without changing the bank', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    const { root } = await page.send('DOM.getDocument');
    const { nodeId } = await page.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#t-file' });
    const long = 'x'.repeat(401);
    const bank = () => page.evaluate(`[...document.querySelectorAll('#t-list li span:first-child')].map((s) => s.textContent)`);
    const kept = [];
    for (const source of ['paste', 'file']) {
      const topic = `A question from the ${source}?`;
      const submit = async (input) => {
        if (source === 'paste') {
          await page.evaluate(`document.getElementById('t-paste').value = ${JSON.stringify(input)}`);
          await click(page, '#t-add');
          if (input.includes(topic)) await wait(page, `!document.getElementById('t-paste').value`);
          else assert.equal(await page.evaluate(`document.getElementById('t-paste').value`), input);
        } else {
          const file = join(dir, 'topics.txt');
          await writeFile(file, input, 'latin1');
          await page.send('DOM.setFileInputFiles', { nodeId, files: [file] });
          await wait(page, `!document.getElementById('t-file').value`);
        }
        return page.evaluate(`[...document.querySelectorAll('#t-result p')].map((p) => p.textContent)`);
      };
      const notice = source === 'file' ? [FILE_NOTICES['windows-1252']] : [];
      const advice = 'skipped for being too long. Put one topic per line, with at most 400 characters per topic.';
      assert.deepEqual(await submit(long), [`1 line ${advice}`]);
      assert.deepEqual(await bank(), kept);
      assert.deepEqual(await submit(`\n${long}\n  \n${long}\u00e9\n`), [...notice, `2 lines ${advice}`]);
      assert.deepEqual(await bank(), kept);
      assert.deepEqual(await submit('\n  \n'), [source === 'file'
        ? 'That file has no topics in it. Save it as plain text with one topic on each line, then open it again.'
        : 'There are no topics in that text. Put one topic on each line, then add them.']);
      assert.deepEqual(await bank(), kept);
      assert.deepEqual(await submit(`${long}\n${topic}`), ['1 topic added. 1 line longer than 400 characters skipped.']);
      kept.push(topic);
      assert.deepEqual(await bank(), kept);
    }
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
