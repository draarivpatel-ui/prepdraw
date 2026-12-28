import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockWords, count, droppedWords, graceWords, localDate, localDateTime, localIsoDate, mmss, prepCueListKey, presetFacts, settingsStatus, shouldAnnouncePrep, speechOutcome } from '../src/ui/text.js';
import { LIMITS, mergeTopics, parseTopics } from '../src/engine/bank.js';
import { customPreset, getPreset, prepCuesFor } from '../src/engine/formats.js';
import { loadFormats } from './helpers/formats.js';

const formats = loadFormats();

test('read dates are shown in the reader\'s own time zone, not as the UTC date', () => {
  // The UIL rules were read at 04:01:15 UTC on 27 October, which is the evening of 26 October in Texas.
  const read = formats.sources['uil-ccr'].read;
  assert.equal(read, '2026-10-27T04:01:15Z');
  assert.equal(localDate(read, { timeZone: 'America/Chicago', locale: 'en-US' }), 'October 26, 2026');
  assert.equal(localIsoDate(read, { timeZone: 'America/Chicago' }), '2026-10-26');
  assert.equal(localDate(read, { timeZone: 'UTC', locale: 'en-US' }), 'October 27, 2026');
  assert.match(localDateTime('2026-10-27T01:30:00Z', { timeZone: 'America/Chicago', locale: 'en-US' }), /^Oct 26, 2026, 8:30[ \u202f]PM$/);
  assert.equal(localDate('not a date'), 'an unknown date');
});

test('a finish-the-sentence format says "Over 7:00", never that the speech broke a rule', () => {
  const uil = { speechMaxSeconds: 420, graceSeconds: 0 };
  assert.deepEqual(speechOutcome({ speechMs: 419_000, format: uil }), { text: 'Within 7:00', tone: 'within' });
  assert.deepEqual(speechOutcome({ speechMs: 420_000, format: uil }), { text: 'Within 7:00', tone: 'within' });
  assert.deepEqual(speechOutcome({ speechMs: 423_000, format: uil }), { text: 'Over 7:00 by 0:03', tone: 'over' });
  assert.deepEqual(speechOutcome({ speechMs: 432_600, format: uil }), { text: 'Over 7:00 by 0:12', tone: 'over' });
  assert.deepEqual(speechOutcome({ speechMs: 420_400, format: uil }), { text: 'Over 7:00 by under a second', tone: 'over' });
  const nsda = { speechMaxSeconds: 420, graceSeconds: 30 };
  assert.deepEqual(speechOutcome({ speechMs: 440_000, format: nsda }), { text: 'In the grace period, 0:20 over', tone: 'grace' });
  assert.deepEqual(speechOutcome({ speechMs: 455_000, format: nsda }), { text: 'Past the grace period, 0:35 over 7:00', tone: 'past' });
});

test('preset facts and counts read as plain sentences', () => {
  assert.equal(presetFacts(getPreset(formats, 'uil-informative')), 'Draw 5, choose 1. 30:00 prep, 7:00 to speak, then finish the sentence.');
  assert.equal(presetFacts(getPreset(formats, 'nsda-usx')), 'Draw 3, choose 1. 30:00 prep, 7:00 to speak, then 30 seconds grace.');
  assert.equal(presetFacts(customPreset(formats, { prepSeconds: 1200, speechMaxSeconds: 300, graceSeconds: 15 })), 'Draw 3, choose 1. 20:00 prep, 5:00 to speak, then 15 seconds grace.');
  assert.equal(presetFacts(customPreset(formats, { prepSeconds: 1200, speechMaxSeconds: 300, graceSeconds: 1 })), 'Draw 3, choose 1. 20:00 prep, 5:00 to speak, then 1 second grace.');
  assert.equal(graceWords(1), 'then 1 second grace');
  assert.equal(graceWords(30), 'then 30 seconds grace');
  assert.equal(count(1, 'source'), '1 source');
  assert.equal(count(3, 'source'), '3 sources');
  assert.equal(mmss(1800), '30:00');
  assert.equal(mmss(90), '1:30');
});

test('clocks are read aloud in words', () => {
  assert.equal(clockWords(1_800_000), '30 minutes left');
  assert.equal(clockWords(61_000), '1 minute 1 second left');
  assert.equal(clockWords(30_000), '30 seconds left');
  assert.equal(clockWords(0), '0 seconds left');
});

test('prep announces every five-minute mark and the final minute', () => {
  for (const mark of ['1:00', '5:00', '25:00', '30:00', '40:00', '45:00', '60:00']) {
    assert.equal(shouldAnnouncePrep(mark), true, mark);
  }
  for (const other of ['0:00', '0:59', '2:00', '24:00', '29:59', '45:01']) {
    assert.equal(shouldAnnouncePrep(other), false, other);
  }
});

test('Settings confirms a device save only when the write succeeded in persistent storage', () => {
  assert.equal(settingsStatus('localstorage', {}), 'Saved on this device.');
  assert.equal(settingsStatus('localstorage', { sound: false }), 'Not saved. Keep this page open and try again.');
  assert.equal(settingsStatus('memory', {}), 'Changed for this visit only.');
});

test('a new round refreshes the prep list when only the milestone words changed', () => {
  const preset = getPreset(formats, 'uil-informative');
  const timer = { fired: 0, durationMs: preset.prepSeconds * 1000, cues: prepCuesFor(formats, preset) };
  const edited = structuredClone(formats.practice.prepCues);
  edited[0].label = 'Name the key issue';
  const next = { ...timer, cues: prepCuesFor(formats, preset, edited) };
  assert.notEqual(prepCueListKey(next), prepCueListKey(timer));
  assert.equal(prepCueListKey({ ...next, startedAt: 5000 }), prepCueListKey(next));
});

test('skipped topic summary counts singular and plural and names the limit that was reached', () => {
  const none = { duplicate: 0, tooLong: 0, overLimit: 0 };
  assert.equal(droppedWords(none, { duplicate: 0, overLimit: 0 }, LIMITS), '');
  assert.equal(
    droppedWords({ ...none, overLimit: 1 }, { duplicate: 0, overLimit: 0 }, LIMITS),
    '1 topic skipped because one list can hold 1,000 topics.',
  );
  assert.equal(
    droppedWords({ ...none, overLimit: 3 }, { duplicate: 0, overLimit: 0 }, LIMITS),
    '3 topics skipped because one list can hold 1,000 topics.',
  );
  assert.equal(
    droppedWords(none, { duplicate: 0, overLimit: 1 }, LIMITS),
    '1 topic skipped because your bank is full at 5,000 topics.',
  );
  assert.equal(
    droppedWords(none, { duplicate: 0, overLimit: 4 }, LIMITS),
    '4 topics skipped because your bank is full at 5,000 topics.',
  );
  assert.equal(
    droppedWords({ duplicate: 1, tooLong: 2, overLimit: 1 }, { duplicate: 2, overLimit: 3 }, LIMITS),
    '2 topics were already in your bank, 1 repeat skipped, 2 lines longer than 400 characters skipped, 1 topic skipped because one list can hold 1,000 topics, 3 topics skipped because your bank is full at 5,000 topics.',
  );

  const list = (n) => Array.from({ length: n }, (_, i) => `Topic number ${i}?`).join('\n');
  const overOne = parseTopics(list(LIMITS.topicsPerImport + 1));
  assert.equal(droppedWords(overOne.dropped, { duplicate: 0, overLimit: 0 }, LIMITS), '1 topic skipped because one list can hold 1,000 topics.');
  const overThree = parseTopics(list(LIMITS.topicsPerImport + 3));
  assert.equal(droppedWords(overThree.dropped, { duplicate: 0, overLimit: 0 }, LIMITS), '3 topics skipped because one list can hold 1,000 topics.');
  const fullBank = Array.from({ length: LIMITS.bankTopics }, (_, i) => ({ id: `b${i}`, text: `Existing ${i}?`, tags: [] }));
  const fullMerge = mergeTopics(fullBank, parseTopics('Extra one?\nExtra two?').topics);
  assert.equal(droppedWords(none, fullMerge, LIMITS), '2 topics skipped because your bank is full at 5,000 topics.');
});
