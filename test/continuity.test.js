// Browser checks for a running round across screens, tabs and reloads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, pageErrors, reload, wait } from '../tools/e2e/app.js';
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
    assert.deepEqual(await pageErrors(page), []);
  } finally {
    await chrome.close();
  }
});
