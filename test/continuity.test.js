// Browser checks for a running round across screens, tabs and reloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, mouseClick, pageErrors, press, reload, wait } from '../tools/e2e/app.js';
import { fakeMicScript } from '../tools/e2e/fake-mic.js';
import { addTopics, listed, openRoom, openSecondTab, RECORDINGS, saveRound, skip, text, toSpeech } from './helpers/room.js';

async function visit(page, name) {
  await click(page, `[data-nav="${name}"]`);
  await wait(page, `!document.getElementById('view-${name}').hidden`);
}

async function record(page) {
  await visit(page, 'settings');
  await click(page, '#s-record');
  await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record`);
  await visit(page, 'round');
  await toSpeech(page);
  await click(page, '#speech-start');
  await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`);
}

test('turning recording off during speech releases the microphone and keeps the audio on the ballot', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: fakeMicScript() });
  try {
    await record(page);
    await visit(page, 'settings');
    const indicated = await page.evaluate(`document.getElementById('speech-rec').getClientRects().length > 0`);
    await click(page, '#s-record');
    assert.equal(await page.evaluate('window.__mic.open'), 0);
    assert.ok(indicated, 'the recording line stays visible while the microphone is open');
    assert.match(await text(page, 's-record-problem'), /stopped/i);
    await visit(page, 'round');
    assert.match(await text(page, 'speech-rec'), /stopped/i);
    await click(page, '#speech-stop');
    await wait(page, `document.getElementById('ballot-audio').src.startsWith('blob:')`);
    await visit(page, 'settings');
    assert.equal(await page.evaluate(`document.getElementById('s-record-problem').hidden`), true);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

async function wipe(page) {
  await visit(page, 'log');
  await click(page, '#wipe');
  await wait(page, `!document.getElementById('wipe-confirm').hidden`);
  await click(page, '#wipe-yes');
  await wait(page, `!document.getElementById('wipe-result').hidden`, 15000);
  return text(page, 'wipe-result');
}

// Move the two clocks together, without changing the browser's own timer queue.
const clock = `(() => {
  let ms = 0;
  const start = Date.now();
  Date.now = () => start + ms;
  Object.defineProperties(performance, { timeOrigin: { value: start }, now: { value: () => ms } });
  window.advance = (by) => { ms += by; document.dispatchEvent(new Event('resume')); };
})();`;

async function prep(page) {
  await click(page, '#empty-starter');
  await wait(page, `!document.getElementById('deal').disabled`);
  await click(page, '#deal');
  await wait(page, `document.querySelector('.card:enabled') !== null`);
  await click(page, '.card:enabled');
  await wait(page, `!document.getElementById('screen-prep').hidden`);
}

test('Delete all in a second tab stops prep before the next cue can save the outline again', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: clock });
  try {
    const tab = await openSecondTab(chrome);
    await prep(page);
    await page.evaluate(`const answer = document.getElementById('o-answer'); answer.value = 'First point'; answer.dispatchEvent(new Event('input'))`);
    await wipe(tab);
    await page.evaluate('advance(300000)');
    assert.deepEqual(await tab.evaluate(`Object.keys(localStorage).filter(k => k.startsWith('prepdraw:'))`), []);
    assert.equal(await page.evaluate(`document.getElementById('screen-setup').hidden`), false);
    assert.match(await text(page, 'toast-text'), /deleted in another tab/i);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Delete all in a second tab closes the microphone and discards the final slice', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: fakeMicScript() });
  try {
    const tab = await openSecondTab(chrome);
    await record(page);
    await wipe(tab);
    await new Promise((resolve) => setTimeout(resolve, 2200));
    assert.deepEqual(await tab.evaluate(RECORDINGS), []);
    assert.equal(await page.evaluate('window.__mic.open'), 0);
    assert.match(await text(page, 'toast-text'), /deleted in another tab/i);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('prep cues and the end of prep still sound after a reload in Settings', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: clock });
  try {
    await prep(page);
    await visit(page, 'settings');
    await reload(page);
    await page.evaluate('advance(300000)');
    await wait(page, `window.__said.some(s => s.includes('Prep cue:'))`, 3000);
    await page.evaluate('advance(1500000)');
    await wait(page, `window.__said.some(s => s.includes('Prep is over.'))`, 3000);
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).prepEnded`), true);
    assert.equal(await page.evaluate(`document.getElementById('view-settings').hidden`), false);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

const refuse = (name) => `Object.defineProperty(window, '${name}', { get() { throw new DOMException('Refused', 'SecurityError'); } });`;

test('when only local storage is refused the room warns before the first draft', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: refuse('localStorage') });
  try {
    assert.equal(await page.evaluate(`document.getElementById('storage-warning').hidden`), false);
    assert.match(await text(page, 'storage-warning'), /round in progress/i);
    await prep(page);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('deal').disabled`), false, 'the bank still saves');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

for (const name of ['localStorage', 'indexedDB']) {
  test(`Delete all reports incomplete deletion when ${name} becomes inaccessible`, { skip, timeout: 60000 }, async () => {
    const { chrome, page } = await openRoom();
    try {
      await prep(page);
      await page.send('Page.addScriptToEvaluateOnNewDocument', { source: refuse(name) });
      await reload(page);
      const message = await wipe(page);
      if (name === 'indexedDB') {
        assert.match(message, /cannot reach the browser database, so cannot tell what is there/i);
        assert.match(message, /clear this site's data to be sure/i);
        assert.doesNotMatch(message, /press Delete all again/i);
      } else assert.match(message, /could not be deleted/);
      assert.deepEqual(await pageErrors(page), []);
    } finally {
      await chrome.close();
    }
  });
}

test('Topics and its download follow additions and removals in another tab', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, ['First?'], 1);
    await visit(page, 'round');
    const tab = await openSecondTab(chrome);
    await addTopics(tab, ['Second?'], 2);
    await visit(page, 'topics');
    await wait(page, `document.querySelectorAll('#t-list li').length === 2`, 3000);
    await click(tab, '#t-list button[aria-label="Remove topic: First?"]');
    await wait(tab, `document.querySelectorAll('#t-list li').length === 1`);
    await page.evaluate(`URL.createObjectURL = (blob) => { window.downloaded = blob.text(); return 'about:blank'; };
      HTMLAnchorElement.prototype.click = () => {};`);
    await click(page, '#t-download');
    await wait(page, 'window.downloaded');
    assert.equal(await page.evaluate('window.downloaded'), 'Second?\n');
    assert.deepEqual(await listed(page), ['Second?']);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Download shown topics never widens a vanished tag to all topics', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, ['Stay out of this list?'], 1);
    await page.evaluate(`document.getElementById('t-tags').value = 'chosen'`);
    await addTopics(page, ['Selected?'], 2);
    const tab = await openSecondTab(chrome);
    await visit(tab, 'topics');
    await tab.evaluate(`const filter = document.getElementById('t-filter');
      filter.value = 'chosen'; filter.dispatchEvent(new Event('change'));
      window.downloads = []; HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); }`);
    await click(page, '#t-list button[aria-label="Remove topic: Selected?"]');
    await wait(page, `document.querySelectorAll('#t-list li').length === 1`);
    assert.deepEqual(await listed(tab), ['Selected?']);
    await click(tab, '#t-download');
    await wait(tab, `document.getElementById('t-list').textContent.includes('Stay out')`);
    assert.deepEqual(await tab.evaluate('window.downloads'), []);
    assert.match(await text(tab, 't-result'), /No topics are tagged chosen now, so nothing was downloaded\./);
    assert.deepEqual(await pageErrors(tab), []);
  } finally {
    await chrome.close();
  }
});

test('Undo replacing a new speech with earlier prep closes the microphone and retires the new recording', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: fakeMicScript() });
  try {
    await visit(page, 'settings');
    await click(page, '#s-record');
    await wait(page, `JSON.parse(localStorage.getItem('prepdraw:v1:settings') || '{}').record`);
    await visit(page, 'round');
    await prep(page);
    await page.evaluate(`const answer = document.getElementById('o-answer'); answer.value = 'Original'; answer.dispatchEvent(new Event('input'))`);
    await click(page, '#prep-abandon');
    await toSpeech(page);
    await click(page, '#speech-start');
    await wait(page, `document.getElementById('speech-rec').dataset.state === 'recording'`);
    assert.equal(await page.evaluate('window.__mic.open'), 1);
    const id = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`);
    await click(page, '#toast-undo');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    assert.equal(await page.evaluate(`document.getElementById('o-answer').value`), 'Original');
    assert.equal(await page.evaluate('window.__mic.open'), 0);
    await page.evaluate(`window.saved = []; const check = async () => {
      window.saved = await ${RECORDINGS};
      if (!window.saved.length) setTimeout(check, 40);
    }; check()`);
    await wait(page, 'window.saved.length > 0');
    assert.deepEqual(await page.evaluate('window.saved'), [`rec-${id}`]);
    await reload(page);
    assert.deepEqual(await page.evaluate(RECORDINGS), [], 'the abandoned speech does not belong to the restored prep');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Undo after abandoning a recorded speech explains why the microphone is off', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: fakeMicScript() });
  try {
    await record(page);
    await click(page, '#speech-abandon');
    await wait(page, 'window.__mic.open === 0');
    await click(page, '#toast-undo');
    assert.match(await text(page, 'speech-rec'), /abandoned/i);
    assert.equal(await page.evaluate('window.__mic.open'), 0);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('exactly 7:30 is still within grace on screen, on the ballot and in the log', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom({ init: clock });
  try {
    await click(page, '#format-nsda-usx');
    await toSpeech(page);
    await click(page, '#speech-start');
    await page.evaluate('advance(450000)');
    assert.match(await text(page, 'speech-standing'), /^Grace period/);
    await click(page, '#speech-stop');
    assert.match(await text(page, 'ballot-summary'), /In the grace period/);
    await saveRound(page);
    const record = await page.evaluate(`(async () => {
      const { openStore } = await import(new URL('../js/engine/store.js', location.href).href);
      const store = await openStore({ storage: localStorage, indexedDB });
      const [round] = await store.rounds.list();
      store.close();
      return [round.speechMs, round.overLimit];
    })()`);
    assert.deepEqual(record, [450000, false]);
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('a missing main script can start with the older cached offline module', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
    assert.equal(await page.evaluate(`(async () => {
      const cache = await caches.open((await caches.keys())[0]);
      const url = new URL('../js/ui/offline.js', location.href);
      const old = 'export const OFFLINE_TEXT = {}, keepOffline = async () => "ready", forget = async () => true;';
      await cache.put(url, new Response(old, { headers: { 'Content-Type': 'text/javascript' } }));
      return cache.delete(new URL('../js/ui/main.js', location.href));
    })()`), true);
    await reload(page);
    await visit(page, 'settings');
    assert.equal(await page.evaluate('document.documentElement.dataset.ready'), 'true');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

test('Settings detects a missing offline page and an online visit repairs it', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
    assert.equal(await page.evaluate(`(async () => {
      const [name] = await caches.keys();
      return (await caches.open(name)).delete(new URL('./', location.href));
    })()`), true);
    await visit(page, 'settings');
    await wait(page, `document.documentElement.dataset.offline === 'failed'`, 4000);
    await reload(page);
    await wait(page, `document.documentElement.dataset.offline === 'ready'`, 20000);
    assert.ok(await page.evaluate(`caches.match(new URL('./', location.href)).then(Boolean)`));
    await page.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await reload(page);
    assert.equal(await page.evaluate('document.documentElement.dataset.ready'), 'true');
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});

// Count actual Web Audio starts, not just the announcement that goes with a cue.
const tones = `(() => {
  window.tones = [];
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...args) {
    window.tones.push(this.context.state);
    return start.apply(this, args);
  };
})();`;

for (const input of ['key', 'press', 'muted']) {
  test(`restored prep waits for a first ${input} before playing tones`, { skip, timeout: 60000 }, async () => {
    const { chrome, page } = await openRoom({ init: clock + tones });
    try {
      await prep(page);
      await visit(page, 'settings');
      if (input !== 'muted') await click(page, '#s-sound');
      await reload(page);
      const waiting = () => page.evaluate(`/first press/i.test(document.body.innerText)`);
      await page.evaluate('advance(300000)');
      assert.deepEqual(await page.evaluate('window.tones'), []);
      // Escape is a real key that gives no right to play sound, so the notice stays.
      await press(page, 'Escape');
      const before = await waiting();
      if (input === 'press') await mouseClick(page, '#s-cues');
      else await press(page, 'Tab');
      await page.evaluate('advance(420000)');
      assert.deepEqual(await page.evaluate('window.tones'), input === 'muted' ? [] : ['running']);
      assert.equal(before, input !== 'muted');
      assert.equal(await waiting(), false);
      assert.deepEqual(await pageErrors(page), []);
    } finally {
      await chrome.close();
    }
  });
}

for (const outcome of ['done', 'partial']) {
  test(`a tab that missed the start of Delete all forgets its round on ${outcome}`, { skip, timeout: 60000 }, async () => {
    const { chrome, page } = await openRoom({ init: clock });
    try {
      await prep(page);
      const tab = await openSecondTab(chrome);
      // The receiving page has a running round but never saw the start notice.
      await tab.evaluate(`localStorage.clear(); localStorage.setItem('prepdraw:v1:wipe', JSON.stringify('${outcome}:late')); localStorage.removeItem('prepdraw:v1:wipe')`);
      await wait(page, `!document.getElementById('toast').hidden && /another tab/i.test(document.getElementById('toast-text').textContent)`);
      await page.evaluate('advance(300000)');
      assert.equal(await page.evaluate(`document.getElementById('screen-setup').hidden`), false);
      assert.equal(await page.evaluate(`sessionStorage.getItem('prepdraw:v1:round')`), null);
      assert.deepEqual(await tab.evaluate(`Object.keys(localStorage).filter(k => k.startsWith('prepdraw:v1:current'))`), []);
      assert.deepEqual(await pageErrors(page), []);
    } finally {
      await chrome.close();
    }
  });
}
