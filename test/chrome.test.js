// How the browser tests find Chrome (tools/e2e/chrome.js), on a Mac, Windows, and Linux, and when they may be skipped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { delimiter, join } from 'node:path';
import { browserSkip, findChrome, launchChrome } from '../tools/e2e/chrome.js';
import { realClockRun } from '../tools/e2e/real-clock.js';
import { REPO_ROOT } from './helpers/formats.js';

const only = (...paths) => (path) => paths.includes(path);
const MAC = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

test('Chrome is found at the Mac path, in Windows folders, and by command name on PATH', () => {
  const env = { PATH: ['/usr/local/bin', '/usr/bin'].join(delimiter) };
  assert.equal(findChrome({ env, exists: only(MAC) }), MAC);
  const googleChrome = join('/usr/bin', 'google-chrome');
  const chromium = join('/usr/bin', 'chromium');
  const localChromium = join('/usr/local/bin', 'chromium');
  assert.equal(findChrome({ env, exists: only(googleChrome) }), googleChrome);
  assert.equal(findChrome({ env, exists: only(chromium) }), chromium);
  assert.equal(findChrome({ env, exists: only(localChromium, googleChrome) }), googleChrome, 'Google Chrome is preferred');
  const winEnv = {
    PROGRAMFILES: 'C:\\Program Files',
    'PROGRAMFILES(X86)': 'C:\\Program Files (x86)',
    LOCALAPPDATA: 'C:\\Users\\test\\AppData\\Local',
  };
  const winPf = join(winEnv.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe');
  const winX86 = join(winEnv['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe');
  const winLocal = join(winEnv.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe');
  assert.equal(findChrome({ env: winEnv, exists: only(winPf) }), winPf);
  assert.equal(findChrome({ env: winEnv, exists: only(winX86) }), winX86);
  assert.equal(findChrome({ env: winEnv, exists: only(winLocal) }), winLocal);
  assert.equal(findChrome({ env, exists: () => false }), null);
  assert.equal(findChrome({ env: {}, exists: () => false }), null, 'no PATH at all');
});

test('PREPDRAW_CHROME decides on its own, and a wrong path there is not replaced by another Chrome', () => {
  const googleChrome = join('/usr/bin', 'google-chrome');
  assert.equal(findChrome({ env: { PREPDRAW_CHROME: '/opt/chrome', PATH: '/usr/bin' }, exists: only('/opt/chrome', googleChrome) }), '/opt/chrome');
  assert.equal(findChrome({ env: { PREPDRAW_CHROME: '/opt/none', PATH: '/usr/bin' }, exists: only(googleChrome) }), null);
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
    const event = assert.rejects(chrome.page.waitFor('Page.loadEventFired'), /Page\.loadEventFired: Chrome stopped/);
    await assert.rejects(Promise.all([waiting, chrome.cdp.send('Browser.crash')]), /Chrome stopped/);
    const t0 = performance.now();
    await assert.rejects(chrome.page.evaluate('1 + 1'), /Runtime\.evaluate: Chrome stopped/);
    await assert.rejects(chrome.page.goto('about:blank'), /Chrome stopped/);
    await event;
    assert.ok(performance.now() - t0 < 2000, 'no waiting for a time limit');
    assert.ok(!process.getActiveResourcesInfo().includes('Timeout'), 'and no time limit is left running, which would keep the tests from ending');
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

test('the clock check closes Chrome when its server cannot start', { skip: browserSkip(), timeout: 30000 }, async () => {
  const taken = createServer();
  await new Promise((ok) => taken.listen(0, '127.0.0.1', () => ok(undefined)));
  const running = () => process.getActiveResourcesInfo().filter((x) => x === 'ProcessWrap').length;
  try {
    await assert.rejects(realClockRun({ seconds: 1, port: /** @type {any} */ (taken.address()).port }), /EADDRINUSE/);
    assert.equal(running(), 0, 'no Chrome is left');
  } finally {
    taken.close();
  }
});

test('the offline test fails at once, and ends, when Chrome is required and missing', { timeout: 60000 }, () => {
  const env = { ...process.env, PREPDRAW_CHROME: join(REPO_ROOT, 'no-chrome-here'), PREPDRAW_REQUIRE_BROWSER: '1' };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, [join(REPO_ROOT, 'test', 'offline.test.js')], { env, encoding: 'utf8', timeout: 20000 });
  assert.equal(r.signal, null, 'it ended by itself');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Google Chrome not found/);
});
