import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clockWords, count, graceWords, localDate, localDateTime, localIsoDate, mmss, presetFacts, settingsStatus, shouldAnnouncePrep, speechOutcome } from '../src/ui/text.js';
import { customPreset, getPreset } from '../src/engine/formats.js';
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
