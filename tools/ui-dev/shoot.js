#!/usr/bin/env node
// Screenshots of every step of a round, at 1280 and 390 pixels wide, in light and dark, saved to docs/screenshots/
// as <nn>-<step>-<width>-<theme>.png (full page). Each width and theme gets a fresh headless Chrome with an empty
// profile, so every set starts from a first visit. The built-in accessibility pass (tools/e2e/a11y.js) runs on
// every step and any failure is printed and makes the exit code 1, as do page errors and outside requests.
//
// Clock jumps (minute 12 of prep, overtime) use the app's own refresh-restore: the saved round's clocks are moved
// back and the page reloads. The log's earlier rounds are invented and marked "Demo data".
//
// Usage: node tools/ui-dev/shoot.js [--only <step>] [--widths 1280,390] [--themes light,dark]
// The PNG files are build output (gitignored); docs/screenshots/INDEX.md lists what one run makes.

import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, REPO_ROOT } from '../build.js';
import { startServer } from '../serve.js';
import { launchChrome, watchPage } from '../e2e/chrome.js';
import { A11Y_CHECK } from '../e2e/a11y.js';
import { click, goto, pageErrors, reload, screenshot, seedDemoRounds, shiftRound, trapErrors, wait } from '../e2e/app.js';
import { SITE_BASE } from '../lib/site.js';
import { fakeMicScript } from '../e2e/fake-mic.js';

const OUT = join(REPO_ROOT, 'docs', 'screenshots');
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** The steps, in order. Each gets the page, the server URL and a capture function. */
export const STEPS = [
  ['home', 'Home page', async (p, url) => goto(p, url)],
  ['round-empty', 'Practice room on a first visit, empty topic bank', async (p, url) => goto(p, `${url}app/`)],
  [
    'topics',
    'Topic bank after adding the starter questions',
    async (p) => {
      await p.evaluate(`location.hash = '#topics'`);
      await click(p, '#t-starter');
      await wait(p, `!document.getElementById('t-result').hidden`);
    },
  ],
  [
    'setup',
    'Draw screen: format chosen, rules and sources open',
    async (p) => {
      await p.evaluate(`location.hash = '#round'`);
      await wait(p, `!document.getElementById('screen-setup').hidden`);
      await p.evaluate(`document.getElementById('rules').open = true`);
    },
  ],
  [
    'dealing',
    'The deal, cards in flight and face down',
    async (p) => {
      await p.evaluate(`document.getElementById('rules').open = false; scrollTo(0, 0)`);
      await click(p, '#deal');
      await sleep(330);
    },
  ],
  [
    'cards',
    'Cards face up, choosing, with the decision cue',
    async (p) => {
      await wait(p, `[...document.querySelectorAll('.card')].every((c) => c.dataset.face === 'up' && !c.disabled)`);
      await sleep(700);
    },
  ],
  [
    'prep-start',
    'Prep begins: the chosen card is the topic and the clock is running',
    async (p) => {
      await click(p, '.card[data-index="1"]');
      await wait(p, `!document.getElementById('screen-prep').hidden`);
      await sleep(1300);
    },
  ],
  [
    'prep-cues',
    'Prep at minute 12 with the outline filled and two milestones done',
    async (p) => {
      await p.evaluate(`(() => {
        const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
        set('o-answer', 'Global treaties stall because each country weighs its own industry first.');
        set('o-p1', 'What the current agreements already cover');
        set('o-p2', 'Why the largest economies disagree');
        set('o-p3', 'What would have to change for a binding treaty');
        set('o-sources', 'A news magazine survey of national policies\\nA research institute report on standards\\nA newspaper analysis of trade talks');
      })()`);
      await shiftRound(p, 12 * 60 * 1000 + 30 * 1000);
      await sleep(300);
    },
  ],
  [
    'prep-over',
    'Prep over: the clock at 0:00 and the next step offered',
    async (p) => {
      await shiftRound(p, 18 * 60 * 1000);
      await sleep(300);
    },
  ],
  [
    'speech-ready',
    'Speech screen before the speaker starts',
    async (p) => {
      await click(p, '#prep-finish');
      await wait(p, `!document.getElementById('screen-speech').hidden`);
    },
  ],
  [
    'speech-signals',
    'Speech at 3:20 with the 4 minutes left practice signal',
    async (p) => {
      await click(p, '#speech-start');
      await shiftRound(p, 3 * 60 * 1000 + 20 * 1000);
      await sleep(300);
    },
  ],
  [
    'speech-overtime',
    'Speech past 7:00: overtime in red, finish the sentence (UIL)',
    async (p) => {
      await shiftRound(p, 3 * 60 * 1000 + 52 * 1000);
      await sleep(300);
    },
  ],
  [
    'ballot',
    'Self-ballot with scores and notes',
    async (p) => {
      await click(p, '#speech-stop');
      await wait(p, `!document.getElementById('screen-ballot').hidden`);
      await p.evaluate(`(() => {
        const pick = { analysis: 4, introduction: 3, body: 4, conclusion: 3, language: 4, vocal: 3, physical: 4 };
        for (const [id, n] of Object.entries(pick)) document.getElementById('score-' + id + '-' + n).click();
        const notes = document.getElementById('b-notes');
        notes.value = 'Ran 12 seconds over. Cut the third example and land the conclusion sooner.';
        notes.dispatchEvent(new Event('input', { bubbles: true }));
        document.querySelector('.criterion details').open = true;
      })()`);
    },
  ],
  [
    'log',
    'Log with the new round and invented demo rounds',
    async (p) => {
      await seedDemoRounds(p);
      await click(p, '#ballot-save');
      await wait(p, `!document.getElementById('view-log').hidden`);
      await reload(p);
    },
  ],
  [
    'settings',
    'Settings, with recording just turned on and the offline copy saved',
    async (p) => {
      await p.evaluate(`location.hash = '#settings'`);
      await wait(p, `!document.getElementById('view-settings').hidden`);
      await wait(p, `document.documentElement.dataset.offline === 'ready'`, 20000);
      await click(p, '#s-record');
      await wait(p, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record === true`);
    },
  ],
  [
    'rec-speech',
    'A second round: the speech being recorded',
    async (p) => {
      await p.evaluate(`location.hash = '#round'; scrollTo(0, 0)`);
      await wait(p, `!document.getElementById('screen-setup').hidden`);
      await p.evaluate(`document.getElementById('format-nsda-ix').click()`);
      await click(p, '#deal');
      await wait(p, `[...document.querySelectorAll('.card')].every((c) => c.dataset.face === 'up' && !c.disabled)`);
      await click(p, '.card[data-index="0"]');
      await wait(p, `!document.getElementById('screen-prep').hidden`);
      await sleep(900);
      await click(p, '#prep-finish');
      await wait(p, `!document.getElementById('screen-speech').hidden`);
      await click(p, '#speech-start');
      await wait(p, `document.getElementById('speech-rec').dataset.state === 'recording'`, 10000);
      await sleep(3700);
    },
  ],
  [
    'rec-ballot',
    'The ballot with the recording to play, download or delete',
    async (p) => {
      await click(p, '#speech-stop');
      await wait(p, `!document.getElementById('screen-ballot').hidden && !document.getElementById('ballot-audio').hidden`, 10000);
      await p.evaluate(`document.getElementById('score-analysis-4').click(); document.getElementById('ballot-rec').scrollIntoView({ block: 'center' })`);
    },
  ],
  [
    'rec-log',
    'The Log playing a recording, with Listen on its round',
    async (p) => {
      await click(p, '#ballot-save');
      await wait(p, `!document.getElementById('view-log').hidden`);
      const listen = `[...document.querySelectorAll('#log-rows button')].find((b) => b.textContent === 'Listen')`;
      await wait(p, listen);
      await p.evaluate(`${listen}.click()`);
      await wait(p, `!document.getElementById('log-player').hidden`);
    },
  ],
  [
    'log-tools',
    'Keep a copy and Delete all, with the one confirmation open',
    async (p) => {
      await click(p, '#log-player-close');
      await click(p, '#export-csv');
      await wait(p, `!document.getElementById('export-result').hidden`);
      await click(p, '#wipe');
      await wait(p, `!document.getElementById('wipe-confirm').hidden`);
      await p.evaluate(`document.getElementById('wipe-confirm').scrollIntoView({ block: 'center' })`);
    },
  ],
  ['privacy', 'What Prepdraw stores', async (p, url) => goto(p, `${url}privacy/`)],
  ['not-found', 'Page not found, at a nested address under the site base', async (p, url) => goto(p, `${url}${SITE_BASE.slice(1)}no/such/page`)],
];

function argList(args, name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1].split(',') : fallback;
}

/**
 * @param {{widths?: number[], themes?: string[], only?: string | null, outDir?: string, log?: (s: string) => void}} [options]
 */
export async function shoot({ widths = [1280, 390], themes = ['light', 'dark'], only = null, outDir = OUT, log = console.log } = {}) {
  await mkdir(outDir, { recursive: true });
  if (!only) for (const f of await readdir(outDir)) if (f.endsWith('.png')) await rm(join(outDir, f));
  const { out } = await build();
  const server = await startServer({ root: out, port: 0 });
  const problems = [];
  const files = [];
  try {
    for (const width of widths) {
      for (const theme of themes) {
        const chrome = await launchChrome({ width, height: width < 600 ? 844 : 900 });
        try {
          const { page } = chrome;
          await trapErrors(page);
          // The recording screens use the stand-in microphone (headless Chrome's own never answers here, D39).
          // A 4-second stand-in file and a 4-second speech, so the length the room reports matches the file.
          await page.send('Page.addScriptToEvaluateOnNewDocument', { source: fakeMicScript({ seconds: 4 }) });
          await chrome.cdp.send('Browser.setDownloadBehavior', { behavior: 'deny' });
          await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
          await page.send('Emulation.setTimezoneOverride', { timezoneId: 'America/Chicago' });
          await page.send('Emulation.setLocaleOverride', { locale: 'en-US' });
          const watch = await watchPage(page);
          for (let i = 0; i < STEPS.length; i += 1) {
            const [name, , run] = STEPS[i];
            await run(page, server.url);
            if (only && only !== name) continue;
            await page.evaluate('document.fonts.ready.then(() => 1)');
            const file = `${String(i + 1).padStart(2, '0')}-${name}-${width}-${theme}.png`;
            await writeFile(join(outDir, file), await screenshot(page));
            files.push(file);
            const a11y = await page.evaluate(A11Y_CHECK);
            for (const f of a11y.failures) problems.push(`${file}: ${f}`);
            const errs = await pageErrors(page);
            for (const e of errs) problems.push(`${file}: page error ${e}`);
            log(`${file}  (${a11y.checked} checks, ${a11y.failures.length} failures)`);
          }
          const outside = watch.requests.filter((u) => !u.startsWith(server.url) && !u.startsWith('data:') && !u.startsWith('blob:'));
          for (const u of outside) problems.push(`${width}-${theme}: request outside the site: ${u}`);
          for (const e of watch.errors) if (!/status of 404/.test(e)) problems.push(`${width}-${theme}: ${e}`);
        } finally {
          await chrome.close();
        }
      }
    }
  } finally {
    await server.close();
  }
  return { files, problems };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--only');
  const { files, problems } = await shoot({
    widths: argList(args, '--widths', ['1280', '390']).map(Number),
    themes: argList(args, '--themes', ['light', 'dark']),
    only: i >= 0 ? args[i + 1] : null,
  });
  console.log(`shoot: ${files.length} screenshots in docs/screenshots/`);
  if (problems.length) {
    console.log(`shoot: ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`);
    process.exitCode = 1;
  } else console.log('shoot: no accessibility failures, no page errors, no request outside the site');
}
