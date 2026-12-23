// How the browser tests find Chrome (tools/e2e/chrome.js), on a Mac and on Linux, and when they may be skipped.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browserSkip, findChrome } from '../tools/e2e/chrome.js';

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
