#!/usr/bin/env node
// Measures the practice room as a person with a larger browser text size, a narrow phone, page zoom or only a
// keyboard meets it. This is a proof tool, not part of the app: it builds dist in a throwaway folder, drives the
// built site in headless Chrome, and writes one JSON result plus selected PNG pictures.

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.js';
import { startServer } from '../serve.js';
import { launchChrome } from './chrome.js';
import { click, goto, pageErrors, press, seedDemoRounds, shiftRound, trapErrors, wait } from './app.js';

const LANES = {
  w320: { width: 320, height: 640, fonts: [16, 24, 32], label: '320x640' },
  w360: { width: 360, height: 740, fonts: [16, 24, 32], label: '360x740' },
  w390: { width: 390, height: 844, fonts: [16, 24, 32], label: '390x844' },
  w768: { width: 768, height: 1024, fonts: [16, 24, 32], label: '768x1024' },
  w1024: { width: 1024, height: 768, fonts: [16, 24, 32], label: '1024x768' },
  w1440: { width: 1440, height: 900, fonts: [16, 24, 32], label: '1440x900' },
  z400: { width: 320, height: 256, dsf: 4, fonts: [16], label: '1280x1024 at 400% zoom', zoom: true },
};

function argValue(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : fallback;
}

const laneNames = argValue('--lane', 'all').split(',').filter(Boolean);
const outDir = argValue('--out', join(process.cwd(), 'reflow-artifacts'));

const AUDIT = `(() => {
  const html = document.documentElement;
  const vw = html.clientWidth;
  const vh = html.clientHeight;
  const problems = [];
  const notes = [];
  const seen = new Set();
  const problem = (kind, detail) => {
    const line = kind + ': ' + detail;
    if (!seen.has(line)) { seen.add(line); problems.push(line); }
  };
  const visible = (e) => {
    if (e.closest('.visually-hidden')) return false;
    const folded = e.closest('details');
    if (folded && !folded.open && !e.closest('summary')) return false;
    const r = e.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const describe = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '')) + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 70) + '"';
  const scrollW = Math.max(html.scrollWidth, document.body ? document.body.scrollWidth : 0);
  if (scrollW > vw + 1) problem('sideways scroll', scrollW + ' > ' + vw);

  const textHosts = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (t.textContent.trim() && t.parentElement && !['SCRIPT', 'STYLE'].includes(t.parentElement.tagName)) textHosts.add(t.parentElement);
  }
  const rectOfText = (e) => {
    const range = document.createRange();
    let out = null;
    for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim()) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (!out) out = { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
        else {
          out.left = Math.min(out.left, r.left);
          out.right = Math.max(out.right, r.right);
          out.top = Math.min(out.top, r.top);
          out.bottom = Math.max(out.bottom, r.bottom);
        }
      }
    }
    if (out) {
      out.width = out.right - out.left;
      out.height = out.bottom - out.top;
    }
    return out;
  };
  const boxes = [];
  for (const e of textHosts) {
    if (!visible(e)) continue;
    const tr = rectOfText(e);
    if (!tr || tr.width < 1 || tr.height < 1) continue;
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    if (tr.right > vw + 1 || tr.left < -1) problem('text outside the viewport', describe(e) + ' at ' + Math.round(tr.left) + ' to ' + Math.round(tr.right) + ' of ' + vw);
    if (tr.right > r.right + 3 || tr.left < r.left - 3) {
      const clipped = ['hidden', 'clip', 'auto', 'scroll'].includes(s.overflowX);
      problem(clipped ? 'text cut off' : 'text spills out of its box', describe(e) + ' text ' + Math.round(tr.left) + ' to ' + Math.round(tr.right) + ', box ' + Math.round(r.left) + ' to ' + Math.round(r.right));
    }
    boxes.push({ e, r: tr });
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
      if (a.e.closest('.card-inner') && a.e.closest('.card-inner') === b.e.closest('.card-inner')) continue;
      if (getComputedStyle(a.e).display === 'inline' || getComputedStyle(b.e).display === 'inline') continue;
      const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
      const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
      if (x <= 2 || y <= 2) continue;
      const small = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
      if (small > 0 && x * y / small > 0.2) notes.push('possible overlapping text: ' + describe(a.e) + ' over ' + describe(b.e));
    }
  }

  const brokenWords = [];
  const detailStates = [...document.querySelectorAll('details')].map((d) => [d, d.open]);
  for (const [d] of detailStates) d.open = true;
  void document.body.offsetHeight;
  const hostSelector = 'button, .btn, label, legend, h1, h2, h3, h4, h5, h6, .cue-label, .clock-label, .practice-label, .seg span, li, details';
  const measureCache = new Map();
  const measureWord = (node, word) => {
    const parent = node.parentElement || document.body;
    const st = getComputedStyle(parent);
    const props = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'fontStretch', 'letterSpacing', 'textTransform', 'fontVariantNumeric', 'fontFeatureSettings', 'fontKerning'];
    const key = word + '|' + props.map((x) => st[x]).join('|');
    if (!measureCache.has(key)) {
      const m = document.createElement('span');
      m.textContent = word;
      m.style.position = 'absolute';
      m.style.left = '-10000px';
      m.style.top = '0';
      m.style.visibility = 'hidden';
      m.style.whiteSpace = 'pre';
      m.style.padding = '0';
      m.style.margin = '0';
      m.style.border = '0';
      for (const x of props) m.style[x] = st[x];
      document.body.append(m);
      measureCache.set(key, m.getBoundingClientRect().width);
      m.remove();
    }
    return measureCache.get(key);
  };
  const allBreakHosts = [...document.querySelectorAll(hostSelector)];
  const breakHosts = allBreakHosts.filter((host) => !host.parentElement || !host.parentElement.closest(hostSelector));
  const contentWidth = (e) => {
    const st = getComputedStyle(e);
    return e.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
  };
  const wordRe = /[\\p{L}\\p{N}]+(?:['\\u2019][\\p{L}\\p{N}]+)?/gu;
  for (const host of breakHosts) {
    if (!visible(host) || host.closest('[hidden]')) continue;
    const hostWidth = contentWidth(host);
    if (hostWidth < 8) continue;
    const walker2 = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
    const local = new Set();
    for (let node = walker2.nextNode(); node; node = walker2.nextNode()) {
      if (!node.textContent.trim()) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest('.visually-hidden')) continue;
      wordRe.lastIndex = 0;
      for (let match = wordRe.exec(node.textContent); match; match = wordRe.exec(node.textContent)) {
        const word = match[0];
        if (word.length < 3) continue;
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + word.length);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0.5 && r.height > 0.5);
        const lines = [...new Set(rects.map((r) => Math.round(r.top / 2)))];
        if (lines.length < 2) continue;
        let lineHost = parent;
        if (!lineHost.clientWidth) lineHost = host;
        let available = contentWidth(lineHost);
        if (lineHost === host && parent === host && host.tagName === 'LABEL') {
          const control = host.querySelector('input');
          const st = getComputedStyle(host);
          if (control && st.display === 'grid') available -= control.getBoundingClientRect().width + parseFloat(st.columnGap);
        }
        if (available < 8) continue;
        const width = measureWord(node, word);
        const key = describe(host) + '|' + word + '|' + match.index + '|' + Math.round(rects[0].top);
        if (local.has(key)) continue;
        local.add(key);
        const fits = width <= available + 1;
        const item = {
          where: describe(host),
          word,
          width: Math.round(width * 10) / 10,
          available: Math.round(available * 10) / 10,
          lines: lines.length,
          custom: !!parent.closest('.cues') || word.length > 24,
          fitsAlone: fits,
        };
        brokenWords.push(item);
        const button = parent.closest('button');
        if (fits) problem('word broken in the middle although it fits', item.where + ' word "' + word + '" is ' + item.width + ' px in ' + item.available + ' px');
        if (!item.custom && button && button.id !== 'reflow-word-control') problem('word broken inside a button', item.where + ' word "' + word + '"');
      }
    }
  }
  for (const [d, wasOpen] of detailStates) d.open = wasOpen;

  const controls = [...document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea, summary')];
  let targetsChecked = 0;
  for (const e of controls) {
    if (e.disabled || !visible(e) || e.closest('[hidden]')) continue;
    let target = e;
    if ((e.type === 'radio' || e.type === 'checkbox') && e.closest('label')) target = e.closest('label');
    if ((e.type === 'radio' || e.type === 'checkbox') && e.labels && e.labels.length) target = e.labels[0];
    const r = target.getBoundingClientRect();
    targetsChecked += 1;
    if (r.width < 24 || r.height < 24) problem('target under 24 px', describe(e) + ' is ' + r.width.toFixed(1) + ' x ' + r.height.toFixed(1));
    if (r.right > vw + 1 || r.left < -1) problem('control outside the viewport', describe(e) + ' at ' + Math.round(r.left) + ' to ' + Math.round(r.right) + ' of ' + vw);
  }

  const wide = [];
  for (const e of document.querySelectorAll('body *')) {
    if (!visible(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) wide.push({ what: describe(e), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) });
  }
  wide.sort((a, b) => b.right - a.right);

  const timers = {};
  for (const id of ['prep-clock', 'speech-clock']) {
    const e = document.getElementById(id);
    if (!e || !visible(e) || e.closest('[hidden]')) continue;
    const r = e.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const y = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const ratio = r.width > 0 && r.height > 0 ? x * y / (r.width * r.height) : 0;
    timers[id] = { text: e.textContent, chars: e.dataset.clockChars || '', fontSize: parseFloat(getComputedStyle(e).fontSize), width: r.width, ratio, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    if (ratio < 0.98) notes.push('running time partly or fully outside the first viewport: ' + id + ' ' + Math.round(ratio * 100) + '%');
  }

  return {
    viewport: { width: vw, height: vh, scrollWidth: scrollW, scrollHeight: html.scrollHeight },
    rootFont: parseFloat(getComputedStyle(html).fontSize),
    bodyFont: parseFloat(getComputedStyle(document.body).fontSize),
    devicePixelRatio,
    media40: matchMedia('(max-width: 40rem)').matches,
    media60: matchMedia('(max-width: 60rem)').matches,
    targetsChecked,
    wide: wide.slice(0, 8),
    problems,
    notes,
    brokenWords,
    timers,
  };
})()`;

const MARK_FOCUSABLE = `(() => {
  for (const e of document.querySelectorAll('[data-reflow-k]')) delete e.dataset.reflowK;
  const shown = (e) => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const folded = (e) => { const d = e.closest('details'); return !!d && !d.open && !e.closest('summary'); };
  const all = [...document.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex="0"]')].filter((e) => !e.disabled && shown(e) && !e.closest('[hidden]') && !folded(e));
  const out = [];
  const groups = new Set();
  for (const e of all) {
    if (e.type === 'radio') {
      if (groups.has(e.name)) continue;
      groups.add(e.name);
      const checked = document.querySelector('input[type="radio"][name="' + e.name + '"]:checked');
      out.push(checked || e);
    } else out.push(e);
  }
  out.forEach((e, i) => { e.dataset.reflowK = String(i); });
  return out.length;
})()`;

const ACTIVE_INFO = `(() => {
  const e = document.activeElement;
  const html = document.documentElement;
  if (!e || !e.getBoundingClientRect) return { none: true };
  const r = e.getBoundingClientRect();
  const x = Math.max(0, Math.min(r.right, html.clientWidth) - Math.max(r.left, 0));
  const y = Math.max(0, Math.min(r.bottom, html.clientHeight) - Math.max(r.top, 0));
  const ratio = r.width > 0 && r.height > 0 ? x * y / (r.width * r.height) : 0;
  const xRatio = r.width > 0 ? x / r.width : 0;
  const yRatio = r.height > 0 ? y / r.height : 0;
  return {
    k: e.dataset ? e.dataset.reflowK : undefined,
    name: e.id || e.getAttribute('aria-label') || e.textContent.trim().replace(/\\s+/g, ' ').slice(0, 60) || e.tagName,
    ratio,
    xRatio,
    yRatio,
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
    viewportWidth: html.clientWidth,
    viewportHeight: html.clientHeight,
  };
})()`;

async function pressShiftTab(page) {
  const base = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, nativeVirtualKeyCode: 9, modifiers: 8 };
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

async function focusAudit(page) {
  await page.evaluate(`document.body.setAttribute('tabindex', '-1'); document.body.focus()`);
  const n = await page.evaluate(MARK_FOCUSABLE);
  const forwardHidden = [];
  const backwardHidden = [];
  const forwardSeen = new Set();
  const backwardSeen = new Set();
  for (let i = 0; i < n + 6; i += 1) {
    await press(page, 'Tab');
    const a = await page.evaluate(ACTIVE_INFO);
    if (a.k !== undefined) {
      forwardSeen.add(Number(a.k));
      if (a.xRatio < 0.98 || a.yRatio <= 0.05) forwardHidden.push(a);
    }
  }
  for (let i = 0; i < n + 6; i += 1) {
    await pressShiftTab(page);
    const a = await page.evaluate(ACTIVE_INFO);
    if (a.k !== undefined) {
      backwardSeen.add(Number(a.k));
      if (a.xRatio < 0.98 || a.yRatio <= 0.05) backwardHidden.push(a);
    }
  }
  await page.evaluate(`document.body.removeAttribute('tabindex'); document.activeElement && document.activeElement.blur()`);
  const missedForward = await page.evaluate(`[...document.querySelectorAll('[data-reflow-k]')].filter((e) => !${JSON.stringify([...forwardSeen])}.includes(Number(e.dataset.reflowK))).map((e) => e.id || e.outerHTML.slice(0, 90))`);
  const missedBackward = await page.evaluate(`[...document.querySelectorAll('[data-reflow-k]')].filter((e) => !${JSON.stringify([...backwardSeen])}.includes(Number(e.dataset.reflowK))).map((e) => e.id || e.outerHTML.slice(0, 90))`);
  return { count: n, forwardSeen: forwardSeen.size, backwardSeen: backwardSeen.size, missedForward, missedBackward, forwardHidden, backwardHidden };
}

async function setBrowserTextSize(page, font) {
  await page.send('Page.setFontSizes', { fontSizes: { standard: font, fixed: font } });
}

async function openRoom(srv, lane, font) {
  const chrome = await launchChrome({ width: lane.width, height: lane.height });
  const { page } = chrome;
  await trapErrors(page);
  await setBrowserTextSize(page, font);
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }, { name: 'prefers-color-scheme', value: 'light' }] });
  await page.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Chicago' });
  await page.send('Emulation.setLocaleOverride', { locale: 'en-US' });
  if (lane.dsf) await page.send('Emulation.setDeviceMetricsOverride', { width: lane.width, height: lane.height, deviceScaleFactor: lane.dsf, mobile: lane.width < 600 });
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `(() => { let seed = 0x2f6e2b1; Math.random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; const fixed = 1798826400000; Date.now = () => fixed; Object.defineProperty(performance, 'now', { value: () => 0 }); })()`,
  });
  await goto(page, `${srv.url}app/`);
  return { chrome, page };
}

async function takeShot(page, dir, name, dsf = 1, full = false) {
  const html = await page.evaluate(`({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight, sh: document.documentElement.scrollHeight })`);
  const scale = Math.min(1, 1180 / (html.w * (dsf || 1)));
  const height = full ? Math.max(html.h, html.sh) : html.h;
  const r = await page.send('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: full,
    clip: { x: 0, y: 0, width: html.w, height, scale },
  });
  const file = `${name}.png`;
  await writeFile(join(dir, file), Buffer.from(r.data, 'base64'));
  return file;
}

async function runCombo(srv, laneName, lane, font, out) {
  const result = { lane: laneName, label: lane.label, width: lane.width, height: lane.height, dsf: lane.dsf || 1, font, percent: Math.round(font / 16 * 100), states: [], error: null };
  let chrome;
  const shotDir = join(out, 'shots');
  await mkdir(shotDir, { recursive: true });
  try {
    ({ chrome } = await openRoom(srv, lane, font));
    const { page } = chrome;
    await page.evaluate(`(() => {
      const b = document.createElement('button');
      b.id = 'reflow-word-control';
      b.type = 'button';
      b.textContent = 'Extraordinary';
      b.style.cssText = 'display:block;width:34px;min-width:0;padding:0;border:0;font:16px sans-serif;overflow-wrap:anywhere;white-space:normal;line-height:20px;';
      document.body.append(b);
    })()`);
    const controlAudit = await page.evaluate(AUDIT);
    await page.evaluate(`document.getElementById('reflow-word-control').remove()`);
    const controlHits = controlAudit.brokenWords.filter((x) => x.word === 'Extraordinary');
    result.wordDetectorControl = { hits: controlHits.length, fitsAlone: controlHits[0] ? controlHits[0].fitsAlone : null };
    if (!controlHits.length) throw new Error('the broken-word check did not see its positive control');
    const capture = async (name) => {
      await page.evaluate('window.scrollTo(0, 0)');
      await new Promise((ok) => setTimeout(ok, 120));
      const audit = await page.evaluate(AUDIT);
      const state = { name, audit };
      const representative = lane.zoom || (lane.width === 390 && font !== 24) || ([320, 1024, 1440].includes(lane.width) && font === 32);
      const proofFull = ['prep-running', 'speech-running', 'speech-over', 'topics'].includes(name)
        && ((lane.width === 320 && (font === 24 || font === 32)) || (lane.width === 390 && font === 32)
          || (name === 'topics' && font === 16 && [320, 390].includes(lane.width)));
      const fullPage = proofFull || (['setup', 'prep-running', 'speech-running', 'speech-over', 'ballot', 'log', 'settings'].includes(name)
        && ((lane.width === 320 && (font === 24 || font === 32)) || (lane.width === 390 && font === 16)
          || (name === 'log' && font === 16 && [768, 1024, 1440].includes(lane.width))
          || (['setup', 'log', 'settings'].includes(name) && font === 16 && [390, 1024, 1440].includes(lane.width))
          || (['prep-running', 'speech-running', 'speech-over', 'ballot'].includes(name) && font === 16 && [390, 1024, 1440].includes(lane.width))));
      if (fullPage) state.picture = await takeShot(page, shotDir, `full-${laneName}-f${font}-${name}`, lane.dsf || 1, true);
      else if (representative || audit.problems.length) state.picture = await takeShot(page, shotDir, `${laneName}-f${font}-${String(result.states.length).padStart(2, '0')}-${name}`, lane.dsf || 1);
      state.focus = await focusAudit(page);
      state.errors = await pageErrors(page);
      result.states.push(state);
    };

    await capture('start-empty');
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await capture('setup');
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await capture('draw');
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await capture('prep-running');
    await shiftRound(page, 31 * 60 * 1000);
    await setBrowserTextSize(page, font);
    await wait(page, `!document.getElementById('prep-over').hidden`);
    await capture('prep-over');
    await click(page, '#prep-finish');
    await wait(page, `!document.getElementById('screen-speech').hidden`);
    await capture('speech-ready');
    await click(page, '#speech-start');
    await wait(page, `!document.getElementById('speech-stop').hidden`);
    await capture('speech-running');
    await shiftRound(page, 8 * 60 * 1000);
    await setBrowserTextSize(page, font);
    await wait(page, `!document.getElementById('speech-overtime').hidden`);
    await capture('speech-over');
    await click(page, '#speech-stop');
    await wait(page, `!document.getElementById('screen-ballot').hidden`);
    await capture('ballot');
    await page.evaluate(`Date.now = () => ${Date.UTC(2027,0,1,18,13,0)}`);
    await seedDemoRounds(page);
    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length >= 6`);
    await capture('log');
    await page.evaluate(`location.hash = '#topics'`);
    await wait(page, `!document.getElementById('view-topics').hidden`);
    await capture('topics');
    await page.evaluate(`location.hash = '#settings'`);
    await wait(page, `!document.getElementById('view-settings').hidden`);
    await capture('settings');
  } catch (error) {
    result.error = error && error.stack ? error.stack : String(error);
  } finally {
    if (chrome) await chrome.close();
  }
  await writeFile(join(out, `result-${laneName}-f${font}.json`), JSON.stringify(result, null, 2));
  return result;
}

function resultProblems(result) {
  const out = [];
  if (result.error) out.push(`driver error: ${result.error.split('\\n')[0]}`);
  for (const s of result.states) {
    for (const p of s.audit.problems) out.push(`${s.name}: ${p}`);
    for (const a of [...s.focus.forwardHidden, ...s.focus.backwardHidden]) out.push(`${s.name}: focus hidden or horizontally clipped: ${a.name} ${Math.round(a.ratio * 100)}% visible`);
    for (const a of s.focus.missedForward) out.push(`${s.name}: Tab never reached ${a}`);
    for (const a of s.focus.missedBackward) out.push(`${s.name}: Shift+Tab never reached ${a}`);
    for (const e of s.errors) out.push(`${s.name}: page error ${e}`);
  }
  return out;
}

async function main() {
  await mkdir(outDir, { recursive: true });
  const work = await mkdtemp(join(tmpdir(), 'prepdraw-reflow-'));
  let srv;
  const results = [];
  try {
    const { out } = await build({ outDir: join(work, 'dist') });
    srv = await startServer({ root: out, port: 0 });
    for (const laneName of laneNames) {
      const lane = LANES[laneName];
      if (!lane) throw new Error(`unknown lane ${laneName}`);
      const batch = await Promise.all(lane.fonts.map(async (font) => {
        try {
          return await runCombo(srv, laneName, lane, font, outDir);
        } catch (error) {
          return { lane: laneName, font, error: error && error.stack ? error.stack : String(error), states: [] };
        }
      }));
      results.push(...batch);
    }
  } finally {
    if (srv) await srv.close();
    await rm(work, { recursive: true, force: true });
  }

  const summary = [];
  let failures = 0;
  for (const r of results) {
    const problems = resultProblems(r);
    failures += problems.length;
    summary.push({ lane: r.lane, label: r.label, width: r.width, font: r.font, percent: Math.round(r.font / 16 * 100), states: r.states.length, problems });
  }
  await writeFile(join(outDir, 'summary.json'), JSON.stringify({ generatedAt: new Date().toISOString(), lanes: summary }, null, 2));
  for (const lane of summary) {
    console.log(`${lane.lane} text ${lane.percent}%: ${lane.states} states, ${lane.problems.length} problems`);
    for (const p of lane.problems) console.log(`  ${p}`);
  }
  if (failures) process.exitCode = 1;
}

await main();
