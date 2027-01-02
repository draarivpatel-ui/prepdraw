import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, press, seedDemoRounds, shiftRound, wait } from '../tools/e2e/app.js';
import { openRoom, skip } from './helpers/room.js';

const REFLOW_CHECK = `(() => {
  const html = document.documentElement;
  const problems = [];
  const visible = (e) => {
    if (e.closest('.visually-hidden')) return false;
    const folded = e.closest('details');
    if (folded && !folded.open && !e.closest('summary')) return false;
    if (e.getClientRects().length === 0) return false;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const name = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '')) + ' "' + (e.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 50) + '"';
  const scrollW = Math.max(html.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (scrollW > html.clientWidth + 1) problems.push('sideways scroll ' + scrollW + ' > ' + html.clientWidth);
  for (const e of document.querySelectorAll('.stages li')) {
    if (visible(e) && e.scrollWidth > e.clientWidth + 1) problems.push('stage step overflows: ' + e.textContent.trim());
  }
  for (const e of document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary')) {
    if (e.disabled || !visible(e) || e.closest('[hidden]')) continue;
    const r = e.getBoundingClientRect();
    if (r.right > html.clientWidth + 1 || r.left < -1) problems.push('control outside viewport: ' + name(e) + ' at ' + Math.round(r.left) + ' to ' + Math.round(r.right));
  }
  for (const e of document.querySelectorAll('.foot a, .sources-list a')) {
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 24 || r.height < 24) problems.push('target under 24 px: ' + name(e) + ' is ' + r.width.toFixed(1) + ' x ' + r.height.toFixed(1));
  }
  return { problems, scrollWidth: html.scrollWidth, clientWidth: html.clientWidth };
})()`;

test('phone headers keep four separate 44 px links beside the wordmark', { skip }, async () => {
  const { chrome, page } = await openRoom({ width: 320, height: 640 });
  try {
    for (const [width, height] of [[320, 844], [390, 844], [844, 390]]) {
      await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
      await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      const links = await page.evaluate(`[...document.querySelectorAll('.bar a')].map(a => {
        const { top, left, right, width, height } = a.getBoundingClientRect();
        return { name: a.textContent, top, left, right, width, height };
      })`);
      assert.deepEqual(links.map((a) => a.name), ['Prepdraw', 'Round', 'Topics', 'Log', 'Settings']);
      for (const [i, a] of links.entries()) {
        assert.ok(a.width >= 44 && a.height >= 44, `${width}: ${JSON.stringify(a)}`);
        assert.ok(a.top === links[0].top && a.right <= width && a.left >= (links[i - 1]?.right ?? 0), JSON.stringify(links));
      }
      await page.evaluate(`document.querySelector('[data-nav="topics"]').focus()`);
      await press(page, 'Tab');
      assert.ok(await page.evaluate(`(() => {
        const a = document.activeElement;
        return a.matches('[data-nav="log"]:focus-visible') && getComputedStyle(a).outlineStyle !== 'none';
      })()`));
    }
  } finally {
    await chrome.close();
  }
});

test('standalone links keep a 24 px target at ordinary browser text', { skip }, async () => {
  const { chrome, page } = await openRoom({ width: 320, height: 640 });
  try {
    const smallTargets = async () => await page.evaluate(`[...document.querySelectorAll('.foot a, .sources-list a')]
      .filter((e) => e.getClientRects().length && !e.closest('.visually-hidden'))
      .map((e) => ({ text: e.textContent.trim(), width: e.getBoundingClientRect().width, height: e.getBoundingClientRect().height }))
      .filter((r) => r.width < 24 || r.height < 24)`);
    const start = await smallTargets();
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    const topics = await smallTargets();
    assert.deepEqual({ start, topics }, { start: [], topics: [] });
  } finally {
    await chrome.close();
  }
});

test('at 150% browser text and 320 px the fitting clocks and topic keep their full size', { skip }, async () => {
  const { chrome, page } = await openRoom({ width: 320, height: 640, fontSize: 24 });
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    const measure = () => page.evaluate(`(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      prepClock: parseFloat(getComputedStyle(document.getElementById('prep-clock')).fontSize),
      topic: parseFloat(getComputedStyle(document.getElementById('prep-topic')).fontSize),
      speechClock: parseFloat(getComputedStyle(document.getElementById('speech-clock')).fontSize),
    }))()`);
    const prep = await measure();
    assert.equal(prep.scrollWidth, prep.clientWidth);
    assert.ok(prep.prepClock >= 101.5, `prep clock ${prep.prepClock}`);
    assert.ok(prep.topic >= 37.4, `topic ${prep.topic}`);
    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    const speech = await measure();
    assert.equal(speech.scrollWidth, speech.clientWidth);
    assert.ok(speech.speechClock >= 131.5, `speech clock ${speech.speechClock}`);
  } finally {
    await chrome.close();
  }
});

test('at 200% browser text and 320 px the round, Log, Topics and Settings stay inside the screen', { skip, timeout: 120000 }, async () => {
  const { chrome, page } = await openRoom({ width: 320, height: 640, fontSize: 32 });
  const problems = [];
  const check = async (where) => {
    await page.evaluate('window.scrollTo(0, 0)');
    await new Promise((ok) => setTimeout(ok, 80));
    const r = await page.evaluate(REFLOW_CHECK);
    for (const p of r.problems) problems.push(`${where}: ${p}`);
  };
  const fontAgain = () => page.send('Page.setFontSizes', { fontSizes: { standard: 32, fixed: 32 } });
  try {
    await check('start-empty');
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await check('setup');
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await check('draw');
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await check('prep-running');
    await shiftRound(page, 31 * 60 * 1000);
    await fontAgain();
    await wait(page, `!document.getElementById('prep-over').hidden`);
    await check('prep-over');
    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    await check('speech-ready');
    await click(page, '#speech-start');
    await wait(page, `!document.getElementById('speech-stop').hidden`);
    await check('speech-running');
    await shiftRound(page, 8 * 60 * 1000);
    await fontAgain();
    await wait(page, `!document.getElementById('speech-overtime').hidden`);
    await check('speech-over');
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await check('ballot');
    await seedDemoRounds(page);
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length >= 6`);
    await check('log');
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    await check('topics');
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    await check('settings');
    assert.deepEqual(problems, []);
  } finally {
    await chrome.close();
  }
});
