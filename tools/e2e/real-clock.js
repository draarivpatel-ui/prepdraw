#!/usr/bin/env node
// The real-clock check (milestone M0 acceptance): runs a timer on the real engine and the real ticker inside
// headless Chrome, on the built site, under the real Content-Security-Policy, and checks that it ends within
// 100 ms of the wall clock. Three witnesses are reported:
//   page performance.now()   the monotonic clock the app uses
//   page Date.now()          the wall clock inside the page
//   Node process.hrtime      measured outside the browser, from the start call to the end reply (this one also
//                            includes the DevTools round trip, so it is an upper bound)
// It also checks that the countdown showed every second from the start down to 0:00 exactly once, in order.
//
// Usage: node tools/e2e/real-clock.js [--seconds 60] [--tolerance 100]
// Builds dist/ first. Exit code 0 on pass, 1 on fail.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from '../build.js';
import { startServer } from '../serve.js';
import { launchChrome, watchPage } from './chrome.js';

/**
 * @param {{seconds?: number, toleranceMs?: number, port?: number, log?: (s: string) => void}} [options]
 */
export async function realClockRun({ seconds = 60, toleranceMs = 100, port = 0, log = () => {} } = {}) {
  const { out } = await build();
  // Chrome first: when it is missing, a server already listening would keep this script from ending.
  const chrome = await launchChrome();
  let server = null;
  try {
    server = await startServer({ root: out, port });
    const { page } = chrome;
    const watch = await watchPage(page);
    await page.goto(`${server.url}app/`);
    log(`page loaded at ${server.url}app/, running a ${seconds}-second timer`);
    const expression = `(async () => {
      const clock = await import(new URL('../js/engine/clock.js', location.href).href);
      const { runTicker } = await import(new URL('../js/ui/ticker.js', location.href).href);
      const now = () => performance.timeOrigin + performance.now();
      const durationMs = ${Math.round(seconds * 1000)};
      return await new Promise((resolve) => {
        const shown = [];
        const p0 = performance.now();
        const d0 = Date.now();
        const timer = clock.start(clock.createTimer({ durationMs }), now());
        runTicker(timer, {
          now,
          onTick: (v) => { if (shown[shown.length - 1] !== v.countdown) shown.push(v.countdown); },
          onEnd: (v) => {
            resolve({ perfMs: performance.now() - p0, dateMs: Date.now() - d0, display: v.countdown, shown });
          },
        });
      });
    })()`;
    const h0 = process.hrtime.bigint();
    const result = await page.evaluate(expression);
    const nodeMs = Number(process.hrtime.bigint() - h0) / 1e6;
    const targetMs = seconds * 1000;
    const expected = [];
    for (let s = seconds; s >= 0; s -= 1) expected.push(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    const sequenceOk = JSON.stringify(result.shown) === JSON.stringify(expected);
    const offPerf = result.perfMs - targetMs;
    const offDate = result.dateMs - targetMs;
    const offNode = nodeMs - targetMs;
    const pass =
      Math.abs(offPerf) <= toleranceMs && Math.abs(offDate) <= toleranceMs && Math.abs(offNode) <= toleranceMs && result.display === '0:00' && sequenceOk && watch.errors.length === 0;
    const outside = watch.requests.filter((u) => !u.startsWith(server.url));
    return {
      pass: pass && outside.length === 0,
      targetMs,
      perfMs: result.perfMs,
      dateMs: result.dateMs,
      nodeMs,
      offPerf,
      offDate,
      offNode,
      display: result.display,
      sequenceOk,
      shownCount: result.shown.length,
      errors: watch.errors,
      outsideRequests: outside,
    };
  } finally {
    await chrome.close();
    if (server) await server.close();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const val = (name, d) => {
    const i = args.indexOf(name);
    return i >= 0 ? Number(args[i + 1]) : d;
  };
  const seconds = val('--seconds', 60);
  const toleranceMs = val('--tolerance', 100);
  try {
    const r = await realClockRun({ seconds, toleranceMs, log: (s) => console.log(s) });
    const f = (n) => `${n >= 0 ? '+' : ''}${n.toFixed(1)} ms`;
    console.log(`page performance.now: ${r.perfMs.toFixed(1)} ms (${f(r.offPerf)})`);
    console.log(`page Date.now:        ${r.dateMs.toFixed(1)} ms (${f(r.offDate)})`);
    console.log(`node hrtime:          ${r.nodeMs.toFixed(1)} ms (${f(r.offNode)}, includes the DevTools round trip)`);
    console.log(`display at end: ${r.display}; every second shown once in order: ${r.sequenceOk ? 'yes' : 'no'} (${r.shownCount} values)`);
    if (r.errors.length) console.log(`page errors: ${r.errors.join(' | ')}`);
    if (r.outsideRequests.length) console.log(`requests outside the preview server: ${r.outsideRequests.join(', ')}`);
    console.log(`real-clock: ${r.pass ? 'PASS' : 'FAIL'}, a ${seconds}-second run ended within ${toleranceMs} ms of the wall clock: ${r.pass ? 'yes' : 'no'}`);
    process.exitCode = r.pass ? 0 : 1;
  } catch (e) {
    console.error(`real-clock: FAIL, ${/** @type {Error} */ (e).message}`);
    process.exitCode = 1;
  }
}
