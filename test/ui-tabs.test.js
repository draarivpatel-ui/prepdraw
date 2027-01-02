// The practice room open in two tabs at once, continued from ui.test.js.
// Skipped when Chrome is missing or PREPDRAW_SKIP_BROWSER=1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, pageErrors, reload, trapErrors, wait } from '../tools/e2e/app.js';
import { addTopics, listed, listenButtons, LOGGED, notesIn, openRoom, openSecondTab, putRecording, RECORDINGS, SAME_ID, sameBallotTwice, saveRound, skip, srv, text, toBallot, toSpeech, typeNotes } from './helpers/room.js';

test('two tabs: changing one setting keeps the choices saved in the other tab', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const tab = await openSecondTab(chrome);
    for (const p of [page, tab]) {
      await p.evaluate(`location.hash = '#settings'`);
      await wait(p, `!document.getElementById('view-settings').hidden`);
    }
    await click(page, '#s-sound');
    await click(tab, '#s-motion');
    const settings = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:settings'))`);
    assert.equal(settings.sound, true, 'the second tab kept sound on');
    assert.equal(settings.motion, 'reduce');

    // Save again from the first tab without reloading its older copy.
    await click(page, '#s-sound');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
    await reload(tab);
    assert.equal(await tab.evaluate(`document.getElementById('s-sound').checked`), false);
    assert.equal(await tab.evaluate(`document.getElementById('s-motion').checked`), true, 'the first tab kept less motion on');
  } finally {
    await chrome.close();
  }
});

test('two tabs: removing a topic in one keeps the topics added in the other', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await addTopics(page, ['Invented topic A?', 'Invented topic B?'], 2);
    const tab = await openSecondTab(chrome);
    await addTopics(page, ['Invented topic C?'], 3);
    await tab.evaluate(`location.hash = '#topics'`);
    await wait(tab, `document.querySelectorAll('#t-list li').length === 3`);
    await click(tab, `#t-list button[aria-label="Remove topic: Invented topic A?"]`);
    await wait(tab, `![...document.querySelectorAll('#t-list li')].some((li) => li.textContent.includes('Invented topic A?'))`);
    await reload(page);
    assert.deepEqual((await listed(page)).sort(), ['Invented topic B?', 'Invented topic C?']);
    assert.deepEqual(await listed(tab), ['Invented topic B?', 'Invented topic C?'], 'the tab that made the change now shows both');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: Remove takes out the topic on screen, never another one that has its id now, and Undo returns the same row', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const [one, two] = SAME_ID;
  const remove = (p, words) => click(p, `#t-list button[aria-label="Remove topic: ${words}"]`);
  const stored = (p) => p.evaluate(`(async () => { const S = await import(new URL('../js/engine/store.js', location.href).href); const s = await S.openStore({ storage: localStorage, indexedDB }); const t = await s.topics.list(); s.close(); return t.map((x) => [x.text, ...x.tags]).sort(); })()`);
  try {
    await addTopics(page, [one, 'Kept?'], 2);
    const tab = await openSecondTab(chrome);
    await tab.evaluate(`location.hash = '#topics'`);
    await wait(tab, `document.querySelectorAll('#t-list li').length === 2`);
    // Here the topic goes and another takes over its id; the other tab still shows the first one.
    await remove(page, one);
    await wait(page, `document.querySelectorAll('#t-list li').length === 1`);
    await addTopics(page, [two], 2);
    await remove(tab, one);
    await wait(tab, `!document.getElementById('toast').hidden`);
    assert.deepEqual(await stored(page), [[two], ['Kept?']]);
    assert.equal(await text(tab, 'toast-text'), 'That topic was already gone.');
    assert.equal(await tab.evaluate(`document.getElementById('toast-undo').hidden`), true, 'there is nothing to undo');
    assert.deepEqual((await listed(tab)).sort(), [two, 'Kept?'], 'the list is up to date now');
    // The same question added again with a tag: that is the row removed, and the one Undo brings back.
    await page.evaluate(`document.getElementById('t-tags').value = 'economy'`);
    await addTopics(page, ['Kept?'], 2);
    await remove(tab, 'Kept?');
    await wait(tab, `document.getElementById('toast-text').textContent === 'Topic removed.'`);
    await click(tab, '#toast-undo');
    await wait(tab, `document.querySelectorAll('#t-list li').length === 2`);
    assert.deepEqual(await stored(page), [[two], ['Kept?', 'economy']]);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: each keeps its own round across a reload, and its outline, whatever the other tab does', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const cards = `[...document.querySelectorAll('.card-text')].map((e) => e.textContent)`;
  const type = (p, words) => p.evaluate(`(() => { const e = document.getElementById('o-answer'); e.value = ${JSON.stringify(words)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    const tab = await openSecondTab(chrome);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    const first = await page.evaluate(cards);
    await click(tab, '#format-nsda-usx');
    await click(tab, '#deal');
    await wait(tab, `document.querySelectorAll('.card:not(:disabled)').length === 3`);
    const second = await tab.evaluate(cards);
    await reload(page);
    assert.deepEqual(await page.evaluate(cards), first, 'the first tab has its own cards back');
    await reload(tab);
    assert.deepEqual(await tab.evaluate(cards), second, 'and so has the second');
    await click(tab, '#change-format');
    await tab.close();

    // A third tab opens while the round is on screen here: it shows the same round, and pausing or abandoning it there
    // takes nothing from this tab.
    await click(page, '.card[data-index="0"]');
    await wait(page, `!document.getElementById('screen-prep').hidden`);
    await type(page, 'Yes, for two reasons');
    const third = await openSecondTab(chrome);
    assert.equal(await third.evaluate(`document.getElementById('o-answer').value`), 'Yes, for two reasons');
    await type(page, 'Yes, for three reasons');
    await click(third, '#prep-pause');
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('o-answer').value`), 'Yes, for three reasons');
    await click(third, '#prep-abandon');
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-prep').hidden`), false, 'the round is still here');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(third))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a round waiting in this tab is still saved when another tab opens it and lets it go', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await click(page, '#empty-starter');
    await wait(page, `!document.getElementById('deal').disabled`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length === 5`);
    const tab = await openSecondTab(chrome);
    await wait(tab, `!document.getElementById('screen-draw').hidden`);
    await click(tab, '#change-format');
    await wait(tab, `!document.getElementById('screen-setup').hidden`);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-draw').hidden`), false, 'the cards are still on the table here');
    // Delete all in the other tab removes every saved round, this tab's too.
    await click(tab, '#wipe');
    await wait(tab, `!document.getElementById('wipe-confirm').hidden`);
    await click(tab, '#wipe-yes');
    await wait(tab, `!document.getElementById('wipe-result').hidden && document.getElementById('wipe-result').textContent !== ''`, 15000);
    assert.deepEqual(await tab.evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:'))`), []);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-setup').hidden`), false);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: starting or abandoning in another tab does not delete the recording of a round that is still open here', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  const recordings = `(async () => { const S = await import(new URL('../js/engine/store.js', location.href).href); const s = await S.openStore({ storage: localStorage, indexedDB }); const ids = (await s.recordings.list()).map((r) => r.id); s.close(); return ids; })()`;
  try {
    await toSpeech(page);
    const roundId = await page.evaluate(`(async () => {
      const S = await import(new URL('../js/engine/store.js', location.href).href);
      const s = await S.openStore({ storage: localStorage, indexedDB });
      const roundId = JSON.parse(localStorage.getItem('prepdraw:v1:current')).id;
      await s.recordings.put({ id: 'rec-' + roundId, roundId, blob: new Blob(['made up'], { type: 'audio/webm' }), mime: 'audio/webm', durationMs: 1000 });
      s.close();
      return roundId;
    })()`);
    // A second tab lets this round go and deals its own; a third tab then starts up and tidies the recordings.
    const second = await openSecondTab(chrome);
    await click(second, '#speech-abandon');
    await wait(second, `!document.getElementById('screen-setup').hidden`);
    await page.evaluate(`document.getElementById('speech-start').click()`);
    await click(second, '#deal');
    await wait(second, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    await openSecondTab(chrome);
    assert.deepEqual(await page.evaluate(recordings), [`rec-${roundId}`], 'after the third tab started');
    await new Promise((ok) => setTimeout(ok, 9500));
    assert.deepEqual(await page.evaluate(recordings), [`rec-${roundId}`], 'after the Undo time of the second tab ran out');
  } finally {
    await chrome.close();
  }
});

test('two tabs: a round saved to the log while another tab is starting keeps its recording', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await toSpeech(page);
    await toBallot(page);
    const roundId = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`);
    await putRecording(page, roundId);
    // The second tab has read the log and waits there, before it goes on starting.
    const tab = await chrome.openPage();
    await trapErrors(tab);
    await tab.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { const getAll = IDBObjectStore.prototype.getAll; let held = false; IDBObjectStore.prototype.getAll = function () {
        if (this.name === 'rounds' && !held) { held = true; const tx = this.transaction; tx.addEventListener('complete', (e) => { if (window.__goOn) return; e.stopImmediatePropagation(); window.__goOn = () => tx.oncomplete(e); }); }
        return getAll.apply(this, arguments);
      }; })();`,
    });
    await tab.goto(`${srv.url}app/`);
    await wait(tab, '!!window.__goOn');
    await click(page, '#ballot-save');
    await wait(page, `document.querySelectorAll('#log-rows tr').length === 1`);
    await tab.evaluate('window.__goOn()');
    await wait(tab, `document.documentElement.dataset.ready === 'true'`);
    assert.deepEqual(await page.evaluate(RECORDINGS), [`rec-${roundId}`]);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: with storage full, a new tab leaves the round of the open tab alone', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    await toSpeech(page);
    const round = await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`);
    // Fills the storage until a second copy of the round no longer fits.
    await page.evaluate(`(() => {
      const room = localStorage.getItem('prepdraw:v1:current').length / 2;
      let n = 0;
      for (let size = 2 ** 22; size > room; size /= 2) {
        for (;;) { try { localStorage.setItem('filler' + n, 'x'.repeat(size)); n += 1; } catch { break; } }
      }
    })()`);
    const tab = await openSecondTab(chrome);
    await wait(tab, `!document.getElementById('screen-setup').hidden`);
    assert.equal(await tab.evaluate(`sessionStorage.getItem('prepdraw:v1:round')`), null, 'it took no place');
    await reload(page);
    assert.equal(await page.evaluate(`JSON.parse(localStorage.getItem('prepdraw:v1:current')).id`), round);
    assert.equal(await page.evaluate(`document.getElementById('screen-speech').hidden`), false, 'the first tab goes on with its round');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
    // Once the first tab is closed, nobody holds the round and the next tab takes it up.
    await page.close();
    const later = await openSecondTab(chrome);
    await wait(later, `!document.getElementById('screen-speech').hidden`);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a recording that begins while another tab is starting is kept', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    // This page keeps the recordings busy, so the starting tab has asked for them and waits for the answer.
    await page.evaluate(`new Promise((ok) => { const r = indexedDB.open('prepdraw'); r.onsuccess = () => {
      const store = r.result.transaction('recordings', 'readwrite').objectStore('recordings');
      const spin = () => { if (window.__late) store.put(window.__late); else store.get('none').onsuccess = spin; };
      spin(); ok();
    }; })`);
    const tab = await chrome.openPage();
    await trapErrors(tab);
    await tab.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { const getAll = IDBObjectStore.prototype.getAll; IDBObjectStore.prototype.getAll = function () { if (this.name === 'recordings') window.__asked = true; return getAll.apply(this, arguments); }; })();`,
    });
    await tab.goto(`${srv.url}app/`);
    await wait(tab, 'window.__asked');
    await page.evaluate(`(() => { localStorage.setItem('prepdraw:v1:current', JSON.stringify({ v: 1, id: 'late' })); window.__late = { id: 'rec-late', roundId: 'late', blob: new Blob(['made up']), mime: 'audio/webm', durationMs: 1 }; })()`);
    await wait(tab, `document.documentElement.dataset.ready === 'true'`);
    assert.deepEqual(await page.evaluate(RECORDINGS), ['rec-late']);
  } finally {
    await chrome.close();
  }
});

test('two tabs: notes typed on a round that another tab has saved come back after a reload, and saving them keeps both', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab, roundId } = await sameBallotTwice(chrome, page);
    await typeNotes(page, 'Typed in the first tab.');
    await typeNotes(tab, 'Typed in the second tab.');
    await saveRound(tab);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-ballot').hidden`), false, 'the ballot is back');
    assert.equal(await notesIn(page), 'Typed in the first tab.');
    assert.equal(await text(page, 'toast-text'), 'This round is already in the Log, but this copy is different. Saving it keeps both.');
    await saveRound(page);
    const logged = await page.evaluate(LOGGED);
    assert.deepEqual(logged.map((r) => r.notes).sort(), ['Typed in the first tab.', 'Typed in the second tab.']);
    assert.equal(logged.find((r) => r.id === roundId).notes, 'Typed in the second tab.', 'the round saved first is as it was');
    assert.deepEqual(await page.evaluate(RECORDINGS), logged.map((r) => `rec-${r.id}`).sort(), 'and each has the recording');
    assert.equal(await listenButtons(page), 2);
    await reload(page);
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 2);
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: when both save the same round, the second is kept beside the first and says so', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab } = await sameBallotTwice(chrome, page);
    await typeNotes(tab, 'Typed in the second tab.');
    await saveRound(tab);
    await typeNotes(page, 'Typed in the first tab.');
    await saveRound(page);
    assert.deepEqual((await page.evaluate(LOGGED)).map((r) => r.notes).sort(), ['Typed in the first tab.', 'Typed in the second tab.']);
    assert.equal(await text(page, 'toast-text'), 'Another tab had already saved this round, so the Log now has both copies.');
    assert.equal(await page.evaluate(`document.querySelectorAll('#log-rows tr').length`), 2, 'both are on screen');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: opening the Log shows rounds saved in another tab and drops deleted ones', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab } = await sameBallotTwice(chrome, page);
    await click(page, '#score-analysis-4');
    await typeNotes(page, 'First tab round.');
    await saveRound(page);
    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);

    await click(tab, '#score-analysis-3');
    await typeNotes(tab, 'Second tab round.');
    await saveRound(tab);
    await wait(tab, `document.querySelectorAll('#log-rows tr').length === 2`);

    await page.evaluate(`location.hash = '#log'`);
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 2`);
    assert.equal(await text(page, 'log-count'), '2 rounds, kept on this device.');
    assert.equal(await listenButtons(page), 2, 'each round keeps its own recording');

    await click(tab, `#log-rows button[aria-label^="Delete the round"]`);
    await wait(tab, `document.querySelectorAll('#log-rows tr').length === 1`);

    await page.evaluate(`location.hash = '#round'`);
    await wait(page, `!document.getElementById('view-round').hidden`);
    // Reach the cached comparison before the database read picks up the deletion in the other tab.
    const focused = await page.evaluate(`new Promise((resolve) => {
      window.addEventListener('hashchange', () => {
        document.getElementById('compare-scores').focus();
        resolve(document.activeElement.id);
      }, { once: true });
      location.hash = '#log';
    })`);
    assert.equal(focused, 'compare-scores');
    await wait(page, `!document.getElementById('view-log').hidden && document.querySelectorAll('#log-rows tr').length === 1`);
    assert.equal(await page.evaluate(`document.activeElement.id`), 'log-title');
    assert.equal(await text(page, 'log-count'), '1 round, kept on this device.');
    assert.equal(await listenButtons(page), 1, 'each round keeps its own recording');
    assert.deepEqual([...(await pageErrors(page)), ...(await pageErrors(tab))], []);
  } finally {
    await chrome.close();
  }
});

test('two tabs: a copy with nothing in it that the log does not have is not brought back, and saving it adds nothing', { skip, timeout: 60000 }, async () => {
  const { chrome, page } = await openRoom();
  try {
    const { tab, roundId } = await sameBallotTwice(chrome, page);
    await saveRound(tab);
    await saveRound(page);
    assert.deepEqual(await page.evaluate(LOGGED), [{ id: roundId, notes: 'Shared.' }], 'the same round twice is one entry');
    await click(page, `[data-nav="round"]`);
    await click(page, '#deal');
    await wait(page, `document.querySelectorAll('.card:not(:disabled)').length > 0`);
    const third = await openSecondTab(chrome);
    await wait(page, `Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current')).length === 2`);
    await click(third, '.card[data-index="0"]');
    await wait(third, `!document.getElementById('screen-prep').hidden`);
    await click(third, '#prep-finish');
    await toBallot(third);
    await saveRound(third);
    await reload(page);
    assert.equal(await page.evaluate(`document.getElementById('screen-setup').hidden`), false, 'cards nobody chose from are let go');
    assert.deepEqual(await page.evaluate(`Object.keys(localStorage).filter((k) => k.startsWith('prepdraw:v1:current'))`), []);
  } finally {
    await chrome.close();
  }
});
