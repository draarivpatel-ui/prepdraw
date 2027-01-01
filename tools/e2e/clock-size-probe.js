#!/usr/bin/env node
// Proof-only check that a ten-minute speech clock keeps one size through the countdown and overtime at large text.

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.js';
import { startServer } from '../serve.js';
import { launchChrome } from './chrome.js';
import { click, goto, shiftRound, trapErrors, wait } from './app.js';

const combos = [
  { name: 'w320-f24', width: 320, height: 640, font: 24 },
  { name: 'w320-f32', width: 320, height: 640, font: 32 },
  { name: 'w390-f32', width: 390, height: 844, font: 32 },
];

async function open(url, { width, height, font }) {
  const chrome = await launchChrome({ width, height });
  const { page } = chrome;
  await trapErrors(page);
  await page.send('Page.setFontSizes', { fontSizes: { standard: font, fixed: font } });
  await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await goto(page, url);
  return { chrome, page };
}

async function main() {
  const work = await mkdtemp(join(tmpdir(), 'prepdraw-clock-proof-'));
  let srv;
  const results = [];
  try {
    const { out } = await build({ outDir: join(work, 'dist') });
    srv = await startServer({ root: out, port: 0 });
    for (const combo of combos) {
      const { chrome, page } = await open(`${srv.url}app/`, combo);
      const fontAgain = async () => {
        await page.send('Page.setFontSizes', { fontSizes: { standard: combo.font, fixed: combo.font } });
        await wait(page, `parseFloat(getComputedStyle(document.documentElement).fontSize) === ${combo.font}`);
      };
      try {
        await click(page, '#empty-starter');
        await click(page, '#format-custom');
        await page.evaluate(`(() => { const e = document.getElementById('c-speech'); e.value = '10'; e.dispatchEvent(new Event('change')); })()`);
        await wait(page, `!document.getElementById('deal').disabled`);
        await click(page, '#deal');
        await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
        await click(page, '.card[data-index="0"]');
        await wait(page, `!document.getElementById('screen-prep').hidden`);
        await click(page, '#prep-finish');
        await wait(page, `!document.getElementById('screen-speech').hidden`);
        const read = () => page.evaluate(`(() => {
          const e = document.getElementById('speech-clock');
          const size = parseFloat(getComputedStyle(e).fontSize);
          const height = e.getBoundingClientRect().height;
          return {
            text: e.textContent,
            chars: e.dataset.clockChars,
            size,
            height,
            lines: height > size * 1.2 ? 2 : 1,
            scrollWidth: document.documentElement.scrollWidth,
            clientWidth: document.documentElement.clientWidth,
          };
        })()`);
        const initial = await read();
        await click(page, '#speech-start');
        await wait(page, `!document.getElementById('speech-stop').hidden`);
        await shiftRound(page, 1000);
        await fontAgain();
        await wait(page, `document.getElementById('speech-clock').textContent === '9:59'`);
        const countdown = await read();
        await shiftRound(page, 10 * 60 * 1000 + 1000);
        await fontAgain();
        await wait(page, `document.getElementById('speech-clock').textContent.startsWith('+0:')`);
        const firstOvertime = await read();
        await shiftRound(page, 58 * 1000);
        await fontAgain();
        await wait(page, `document.getElementById('speech-clock').textContent === '+1:00'`);
        const minuteOvertime = await read();
        results.push({ combo: combo.name, initial, countdown, firstOvertime, minuteOvertime });
      } finally {
        await chrome.close();
      }
    }
  } finally {
    if (srv) await srv.close();
    await rm(work, { recursive: true, force: true });
  }
  const failures = [];
  for (const r of results) {
    const sizes = [r.initial, r.countdown, r.firstOvertime, r.minuteOvertime].map((x) => x.size);
    if (new Set(sizes).size !== 1) failures.push(`${r.combo}: clock size changes ${sizes.join(', ')}`);
    for (const [name, x] of Object.entries({ initial: r.initial, countdown: r.countdown, firstOvertime: r.firstOvertime, minuteOvertime: r.minuteOvertime })) {
      if (x.lines !== 1) failures.push(`${r.combo} ${name}: ${x.lines} clock lines`);
      if (x.scrollWidth > x.clientWidth + 1) failures.push(`${r.combo} ${name}: sideways scroll ${x.scrollWidth} > ${x.clientWidth}`);
    }
    console.log(r.combo, JSON.stringify({ initial: r.initial, countdown: r.countdown, firstOvertime: r.firstOvertime, minuteOvertime: r.minuteOvertime }));
  }
  if (failures.length) {
    for (const f of failures) console.error(f);
    process.exitCode = 1;
  }
}

await main();
