// How the browser tests find Chrome (tools/e2e/chrome.js), on a Mac and on Linux, and when they may be skipped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { browserSkip, findChrome, launchChrome } from '../tools/e2e/chrome.js';
import { REPO_ROOT } from './helpers/formats.js';

const only = (...paths) => (path) => paths.includes(path);
const MAC = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('Chrome is found at the Mac path and, on Linux, by its command name on PATH', () => {
  const env = { PATH: '/usr/local/bin:/usr/bin' };
  assert.equal(findChrome({ env, exists: only(MAC) }), MAC);
  assert.equal(findChrome({ env, exists: only('/usr/bin/google-chrome') }), '/usr/bin/google-chrome');
  assert.equal(findChrome({ env, exists: only('/usr/bin/chromium') }), '/usr/bin/chromium');
  assert.equal(findChrome({ env, exists: only('/usr/local/bin/chromium', '/usr/bin/google-chrome') }), '/usr/bin/google-chrome', 'Google Chrome is preferred');
  assert.equal(findChrome({ env, exists: () => false }), null);
  assert.equal(findChrome({ env: {}, exists: () => false }), null, 'no PATH at all');
});

test('PREPDRAW_CHROME decides on its own, and a wrong path there is not replaced by another Chrome', () => {
  assert.equal(findChrome({ env: { PREPDRAW_CHROME: '/opt/chrome', PATH: '/usr/bin' }, exists: only('/opt/chrome', '/usr/bin/google-chrome') }), '/opt/chrome');
  assert.equal(findChrome({ env: { PREPDRAW_CHROME: '/opt/none', PATH: '/usr/bin' }, exists: only('/usr/bin/google-chrome') }), null);
});

test('a missing Chrome skips the browser tests, except where they are required', () => {
  assert.equal(browserSkip({ env: {}, chrome: '/usr/bin/google-chrome' }), false);
  assert.match(String(browserSkip({ env: {}, chrome: null })), /not found; set PREPDRAW_CHROME/);
  assert.equal(browserSkip({ env: { PREPDRAW_SKIP_BROWSER: '1' }, chrome: '/usr/bin/google-chrome' }), 'PREPDRAW_SKIP_BROWSER=1');
  assert.equal(browserSkip({ env: { PREPDRAW_REQUIRE_BROWSER: '1' }, chrome: null }), false, 'the online checks fail instead');
});

test('when Chrome stops in the middle of a test, every later command says so at once instead of waiting', { skip: browserSkip(), timeout: 30000 }, async () => {
  const chrome = await launchChrome();
  try {
    const waiting = chrome.page.evaluate('new Promise(() => undefined)');
    await assert.rejects(Promise.all([waiting, chrome.cdp.send('Browser.crash')]), /Chrome stopped/);
    const t0 = performance.now();
    await assert.rejects(chrome.page.evaluate('1 + 1'), /Runtime\.evaluate: Chrome stopped/);
    await assert.rejects(chrome.page.goto('about:blank'), /Chrome stopped/);
    assert.ok(performance.now() - t0 < 2000, 'no waiting for a time limit');
  } finally {
    await chrome.close();
  }
});

test('the clock check ends with the reason when there is no Chrome', { timeout: 30000 }, () => {
  const r = spawnSync(process.execPath, [join(REPO_ROOT, 'tools', 'e2e', 'real-clock.js')], { env: { ...process.env, PREPDRAW_CHROME: join(REPO_ROOT, 'no-chrome-here') }, encoding: 'utf8', timeout: 10000 });
  assert.equal(r.signal, null, 'it ended by itself');
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Google Chrome not found/);
});
