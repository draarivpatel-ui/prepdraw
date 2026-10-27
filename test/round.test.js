import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPreset, prepCuesFor } from '../src/engine/formats.js';
import { setScore } from '../src/engine/ballot.js';
import { takeCues, view } from '../src/engine/clock.js';
import { normalizeRound } from '../src/engine/ballot.js';
import * as R from '../src/ui/round.js';
import { STARTER, starterTags } from '../src/engine/starter.js';
import { loadFormats } from './helpers/formats.js';

const formats = loadFormats();
const uil = getPreset(formats, 'uil-informative');
const cards = STARTER.topics.slice(0, 5).map((t) => ({ id: t.id, text: t.text }));
const T0 = 1_800_000_000_000;

function playRound(preset = uil) {
  let r = R.dealRound({ preset, cards: cards.slice(0, preset.draw), now: T0, decisionSeconds: 60, startedAt: '2026-10-27T01:00:00.000Z' });
  assert.equal(r.phase, 'draw');
  r = R.chooseCard(r, 1, T0 + 20_000, prepCuesFor(formats, preset));
  return r;
}

test('a full round runs as data: draw, choose, prep to 0:00 with every cue, speech into overtime, ballot, record', () => {
  let r = playRound();
  assert.equal(r.phase, 'prep');
  assert.equal(R.chosenTopic(r), cards[1].text);
  assert.equal(r.decision.status, 'stopped');
  const prepStart = T0 + 20_000;
  // Every milestone fires at its second: 5:00, 12:00, 22:00, 27:00.
  const fired = [];
  for (let s = 1; s <= 1800; s += 1) {
    const out = takeCues(r.prep, prepStart + s * 1000);
    r = { ...r, prep: out.timer };
    for (const c of out.fired) fired.push([c.id, s, c.lateMs]);
  }
  assert.deepEqual(fired, [
    ['prep-answer', 300, 0],
    ['prep-points', 720, 0],
    ['prep-frame', 1320, 0],
    ['prep-run', 1620, 0],
  ]);
  assert.equal(view(r.prep, prepStart + 1_800_000).countdown, '0:00');
  r = R.markPrepEnded(r);
  r = R.finishPrep(r, prepStart + 1_805_000, formats);
  assert.equal(r.phase, 'speech');
  assert.equal(r.speech.status, 'idle');
  r = R.startSpeech(r, prepStart + 1_810_000);
  const speechStart = prepStart + 1_810_000;
  const signals = [];
  for (let s = 1; s <= 432; s += 1) {
    const out = takeCues(r.speech, speechStart + s * 1000);
    r = { ...r, speech: out.timer };
    for (const c of out.fired) signals.push(`${s}:${c.label}`);
  }
  assert.deepEqual(signals, ['60:6 minutes left', '120:5 minutes left', '180:4 minutes left', '240:3 minutes left', '300:2 minutes left', '360:1 minute left', '390:30 seconds left', '420:Time']);
  assert.equal(view(r.speech, speechStart + 432_000).overtimeText, '+0:12');
  r = R.stopSpeech(r, speechStart + 432_000, formats.ballot.categories);
  assert.equal(r.phase, 'ballot');
  r = R.setBallot(r, setScore(r.ballot, 'analysis', 4, formats.ballot.scale));
  const rec = R.toRecord(r, { id: 'r1test', now: speechStart + 500_000 });
  assert.equal(rec.topic, cards[1].text);
  assert.equal(rec.prepUsedMs, 1_800_000, 'prep used is capped at the prep time');
  assert.equal(rec.speechMs, 432_000);
  assert.equal(rec.overtimeMs, 12_000);
  assert.equal(rec.scores.analysis, 4);
  assert.equal(rec.drawn.length, 4);
  assert.deepEqual(normalizeRound(rec), rec);
});

test('a round survives JSON (a refresh) at every phase, and a damaged one is refused', () => {
  let r = playRound();
  const back = R.restoreRound(JSON.parse(JSON.stringify(r)));
  assert.deepEqual(back, r);
  r = R.setOutline(r, { answer: 'An answer', points: ['a', 'b', 'c'], sources: 'one\n\n two \n' });
  assert.equal(R.sourceCount(r.outline), 2);
  assert.deepEqual(R.restoreRound(JSON.parse(JSON.stringify(r))).outline, r.outline);
  r = R.finishPrep(r, T0 + 100_000, formats);
  r = R.startSpeech(r, T0 + 110_000);
  assert.deepEqual(R.restoreRound(JSON.parse(JSON.stringify(r))), r);
  for (const bad of [null, 'x', { ...r, v: 2 }, { ...r, phase: 'nope' }, { ...r, chosen: 9 }, { ...r, speech: { v: 1 } }, { ...r, cards: [] }, { ...r, startedAt: 'never' }]) {
    assert.equal(R.restoreRound(bad), null, JSON.stringify(bad).slice(0, 60));
  }
});

test('pause and resume move the prep clock and never apply after prep is over', () => {
  let r = playRound();
  const t = T0 + 20_000;
  r = R.togglePrep(r, t + 60_000);
  assert.equal(r.prep.status, 'paused');
  r = R.togglePrep(r, t + 120_000);
  assert.equal(r.prep.status, 'running');
  assert.equal(view(r.prep, t + 180_000).countdown, '28:00', 'one minute of pause did not count');
  r = R.markPrepEnded(r);
  assert.equal(R.togglePrep(r, t + 200_000), r);
});

test('steps out of order change nothing', () => {
  const r = playRound();
  assert.equal(R.chooseCard(r, 0, T0, []), r);
  assert.equal(R.startSpeech(r, T0), r);
  assert.equal(R.stopSpeech(r, T0, formats.ballot.categories), r);
  assert.throws(() => R.toRecord(r, { id: 'x', now: T0 }), /only a scored round/);
  assert.throws(() => R.dealRound({ preset: { ...uil, runnable: false }, cards, now: T0 }), /cannot run/);
  assert.throws(() => R.chooseCard(R.dealRound({ preset: uil, cards, now: T0 }), 7, T0, []), /no card/);
});

test('the starter pack has 40 questions, half persuasive and half international, all distinct and tagged', () => {
  assert.equal(STARTER.topics.length, 40);
  assert.equal(STARTER.topics.filter((t) => t.event === 'persuasive').length, 20);
  assert.equal(STARTER.topics.filter((t) => t.scope === 'international').length, 20);
  assert.equal(new Set(STARTER.topics.map((t) => t.text.toLowerCase())).size, 40);
  assert.match(STARTER.label, /not official/);
  for (const t of STARTER.topics) {
    assert.ok(t.text.length > 20 && t.text.length <= 400 && t.text.endsWith('?'), t.id);
    assert.deepEqual(starterTags(t), ['starter', t.event, t.scope]);
  }
});
