import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTimer,
  cuesFrom,
  elapsed,
  formatClock,
  isOver,
  isTimer,
  nextTickDelay,
  overtime,
  pause,
  remaining,
  reset,
  resume,
  start,
  stop,
  takeCues,
  view,
} from '../src/engine/clock.js';
import { prepCuesFor, speechCuesFor, getPreset } from '../src/engine/formats.js';
import { loadFormats } from './helpers/formats.js';

const formats = loadFormats();
const T0 = 1_000_000;

test('a new timer is idle with nothing elapsed', () => {
  const t = createTimer({ durationMs: 60_000 });
  assert.equal(t.status, 'idle');
  assert.equal(elapsed(t, T0 + 5000), 0);
  assert.equal(remaining(t, T0), 60_000);
});

test('createTimer rejects a bad duration', () => {
  assert.throws(() => createTimer({ durationMs: 0 }), RangeError);
  assert.throws(() => createTimer({ durationMs: -5 }), RangeError);
  assert.throws(() => createTimer({ durationMs: Number.NaN }), RangeError);
  assert.throws(() => createTimer({ durationMs: 5 * 3600 * 1000 }), RangeError);
});

test('elapsed counts from start on the injected clock', () => {
  const t = start(createTimer({ durationMs: 60_000 }), T0);
  assert.equal(elapsed(t, T0), 0);
  assert.equal(elapsed(t, T0 + 1234), 1234);
  assert.equal(remaining(t, T0 + 1234), 58_766);
});

test('functions never change the timer they are given', () => {
  const t = createTimer({ durationMs: 60_000 });
  const frozen = JSON.stringify(t);
  const s = start(t, T0);
  pause(s, T0 + 10);
  stop(s, T0 + 20);
  takeCues(s, T0 + 30);
  assert.equal(JSON.stringify(t), frozen);
  assert.notEqual(s, t);
});

test('pause freezes elapsed time and resume continues from it', () => {
  let t = start(createTimer({ durationMs: 60_000 }), T0);
  t = pause(t, T0 + 10_000);
  assert.equal(elapsed(t, T0 + 50_000), 10_000);
  t = resume(t, T0 + 50_000);
  assert.equal(elapsed(t, T0 + 55_000), 15_000);
  t = pause(t, T0 + 56_000);
  t = resume(t, T0 + 60_000);
  assert.equal(elapsed(t, T0 + 61_000), 17_000);
});

test('start, pause and resume in the wrong state are harmless no-ops', () => {
  const idle = createTimer({ durationMs: 60_000 });
  assert.equal(pause(idle, T0), idle);
  assert.equal(resume(idle, T0), idle);
  const running = start(idle, T0);
  assert.equal(start(running, T0 + 5), running);
  assert.equal(resume(running, T0 + 5), running);
  const paused = pause(running, T0 + 10);
  assert.equal(pause(paused, T0 + 20), paused);
});

test('stop freezes elapsed time for good', () => {
  let t = start(createTimer({ durationMs: 60_000 }), T0);
  t = stop(t, T0 + 42_000);
  assert.equal(t.status, 'stopped');
  assert.equal(elapsed(t, T0 + 999_999), 42_000);
  assert.equal(start(t, T0 + 1), t, 'a stopped timer must be reset before it starts again');
});

test('stopping a paused timer keeps the paused time', () => {
  let t = start(createTimer({ durationMs: 60_000 }), T0);
  t = pause(t, T0 + 8_000);
  t = stop(t, T0 + 30_000);
  assert.equal(elapsed(t, T0 + 40_000), 8_000);
});

test('reset returns to idle and clears fired cues', () => {
  let t = start(createTimer({ durationMs: 10_000, cues: [{ id: 'a', atMs: 1000, label: 'A' }] }), T0);
  t = takeCues(t, T0 + 2000).timer;
  assert.equal(t.fired, 1);
  t = reset(t);
  assert.equal(t.status, 'idle');
  assert.equal(t.fired, 0);
  assert.equal(elapsed(t, T0 + 5000), 0);
});

test('a clock that moves backwards never gives negative elapsed time', () => {
  const t = start(createTimer({ durationMs: 60_000 }), T0);
  assert.equal(elapsed(t, T0 - 5000), 0);
  const p = pause(t, T0 - 5000);
  assert.equal(elapsed(p, T0), 0);
});

test('overtime is zero until the limit and counts after it', () => {
  const t = start(createTimer({ durationMs: 420_000 }), T0);
  assert.equal(overtime(t, T0 + 419_999), 0);
  assert.equal(isOver(t, T0 + 419_999), false);
  assert.equal(isOver(t, T0 + 420_000), true);
  assert.equal(overtime(t, T0 + 427_000), 7000);
  assert.equal(remaining(t, T0 + 427_000), 0);
});

test('cuesFrom counts from the start or back from the end', () => {
  const cues = cuesFrom(
    [
      { id: 'late', label: '1 minute left', remainingSeconds: 60 },
      { id: 'early', label: 'five in', atSeconds: 300 },
      { id: 'end', label: 'Time', remainingSeconds: 0 },
      { id: 'over', label: 'grace over', atSeconds: 450 },
    ],
    420_000,
  );
  assert.deepEqual(
    cues.map((c) => [c.id, c.atMs]),
    [
      ['early', 300_000],
      ['late', 360_000],
      ['end', 420_000],
      ['over', 450_000],
    ],
  );
});

test('cuesFrom drops cues at or before the start and rejects bad specs', () => {
  const cues = cuesFrom(
    [
      { id: 'seven-left', label: '7 left', remainingSeconds: 420 },
      { id: 'eight-left', label: '8 left', remainingSeconds: 480 },
      { id: 'zero', label: 'now', atSeconds: 0 },
    ],
    420_000,
  );
  assert.equal(cues.length, 0);
  assert.throws(() => cuesFrom([{ id: 'x', label: 'x' }], 1000), TypeError);
  assert.throws(() => cuesFrom([{ id: 'x', label: 'x', atSeconds: 1, remainingSeconds: 1 }], 1000), TypeError);
  assert.throws(() => cuesFrom([{ id: 'x', label: 'x', atSeconds: -1 }], 1000), RangeError);
  assert.throws(() => cuesFrom([{ id: 'x', label: 'x', atSeconds: 1 }, { id: 'x', label: 'y', atSeconds: 2 }], 5000), TypeError);
});

test('takeCues fires each cue once, in order, and reports lateness', () => {
  let t = start(createTimer({ durationMs: 10_000, cues: cuesFrom([{ id: 'a', label: 'A', atSeconds: 2 }, { id: 'b', label: 'B', atSeconds: 5 }], 10_000) }), T0);
  let r = takeCues(t, T0 + 1999);
  assert.equal(r.fired.length, 0);
  assert.equal(r.timer, t, 'nothing fired, same object');
  r = takeCues(t, T0 + 2000);
  assert.deepEqual(r.fired.map((c) => [c.id, c.lateMs]), [['a', 0]]);
  t = r.timer;
  assert.equal(takeCues(t, T0 + 2500).fired.length, 0, 'never twice');
  r = takeCues(t, T0 + 9000);
  assert.deepEqual(r.fired.map((c) => [c.id, c.lateMs]), [['b', 4000]]);
});

test('a sleeping tab that wakes late gets every missed cue at once', () => {
  const t = start(createTimer({ durationMs: 1_800_000, cues: prepCuesFor(formats, getPreset(formats, 'uil-informative')) }), T0);
  const r = takeCues(t, T0 + 25 * 60_000);
  assert.deepEqual(
    r.fired.map((c) => c.id),
    ['prep-answer', 'prep-points', 'prep-frame'],
  );
  assert.equal(r.fired[0].lateMs, 20 * 60_000);
});

test('paused time does not count toward cues', () => {
  let t = start(createTimer({ durationMs: 60_000, cues: [{ id: 'a', atMs: 10_000, label: 'A' }] }), T0);
  t = pause(t, T0 + 5000);
  assert.equal(takeCues(t, T0 + 60_000).fired.length, 0);
  t = resume(t, T0 + 60_000);
  assert.equal(takeCues(t, T0 + 64_999).fired.length, 0);
  assert.equal(takeCues(t, T0 + 65_000).fired.length, 1);
});

test('simulated 30:00 prep on a fake clock fires every cue at the right second and reports overtime', () => {
  const preset = getPreset(formats, 'uil-informative');
  assert.equal(preset.prepSeconds, 1800);
  let t = start(createTimer({ durationMs: preset.prepSeconds * 1000, cues: prepCuesFor(formats, preset) }), T0);
  /** @type {Record<string, number>} */
  const firedAt = {};
  let endedAt = null;
  // One tick a second, the way the screen updates, for 30:00 and then 15 seconds more.
  for (let s = 0; s <= 1815; s += 1) {
    const now = T0 + s * 1000;
    const r = takeCues(t, now);
    t = r.timer;
    for (const c of r.fired) {
      assert.equal(firedAt[c.id], undefined, `${c.id} fired twice`);
      firedAt[c.id] = s;
    }
    if (endedAt === null && isOver(t, now)) endedAt = s;
    const v = view(t, now);
    if (s === 0) assert.equal(v.countdown, '30:00');
    if (s === 1) assert.equal(v.countdown, '29:59');
    if (s === 1799) assert.equal(v.countdown, '0:01');
    if (s === 1800) {
      assert.equal(v.countdown, '0:00');
      assert.equal(v.over, true);
      assert.equal(v.overtimeMs, 0);
    }
    if (s === 1807) {
      assert.equal(v.overtimeMs, 7000);
      assert.equal(v.overtimeText, '+0:07');
    }
  }
  assert.deepEqual(firedAt, { 'prep-answer': 300, 'prep-points': 720, 'prep-frame': 1320, 'prep-run': 1620 });
  assert.equal(endedAt, 1800);
  assert.equal(overtime(t, T0 + 1815 * 1000), 15_000);
});

test('simulated prep with uneven ticks still fires each cue in the tick that crosses it', () => {
  const preset = getPreset(formats, 'nsda-usx');
  let t = start(createTimer({ durationMs: preset.prepSeconds * 1000, cues: prepCuesFor(formats, preset) }), T0);
  let now = T0;
  let seed = 7;
  const firedAt = {};
  while (now < T0 + 1_800_000) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    const step = 200 + (seed % 1900);
    const before = now;
    now += step;
    const r = takeCues(t, now);
    t = r.timer;
    for (const c of r.fired) {
      firedAt[c.id] = [before - T0, now - T0];
      assert.ok(c.atMs > before - T0 && c.atMs <= now - T0, `${c.id} fired in the wrong tick`);
    }
  }
  assert.deepEqual(Object.keys(firedAt), ['prep-answer', 'prep-points', 'prep-frame', 'prep-run']);
});

test('simulated 7:00 speech gives every practice signal and the grace end for NSDA', () => {
  const preset = getPreset(formats, 'nsda-usx');
  let t = start(createTimer({ durationMs: preset.speechMaxSeconds * 1000, cues: speechCuesFor(formats, preset) }), T0);
  const fired = [];
  for (let s = 0; s <= 460; s += 1) {
    const r = takeCues(t, T0 + s * 1000);
    t = r.timer;
    for (const c of r.fired) fired.push([c.label, s]);
  }
  assert.deepEqual(fired, [
    ['6 minutes left', 60],
    ['5 minutes left', 120],
    ['4 minutes left', 180],
    ['3 minutes left', 240],
    ['2 minutes left', 300],
    ['1 minute left', 360],
    ['30 seconds left', 390],
    ['Time', 420],
    ['Grace period over', 450],
  ]);
  assert.equal(overtime(t, T0 + 460_000), 40_000);
});

test('nextTickDelay wakes on whole seconds, cues and the limit', () => {
  const t = start(createTimer({ durationMs: 10_000, cues: [{ id: 'a', atMs: 2500, label: 'A' }] }), T0);
  assert.equal(nextTickDelay(t, T0), 1000);
  assert.equal(nextTickDelay(t, T0 + 300), 700);
  assert.equal(nextTickDelay(t, T0 + 2100), 400, 'the cue at 2.5 s comes before the next second');
  assert.equal(nextTickDelay(t, T0 + 9700), 300);
  assert.equal(nextTickDelay(t, T0 + 10_300), 700, 'overtime keeps whole-second wakes');
  assert.equal(nextTickDelay(createTimer({ durationMs: 1000 }), T0), null);
  assert.equal(nextTickDelay(pause(t, T0 + 10), T0 + 20), null);
});

test('formatClock rounds a countdown up and a count-up down', () => {
  assert.equal(formatClock(1_800_000, { round: 'up' }), '30:00');
  assert.equal(formatClock(1_799_001, { round: 'up' }), '30:00');
  assert.equal(formatClock(1_799_000, { round: 'up' }), '29:59');
  assert.equal(formatClock(1, { round: 'up' }), '0:01');
  assert.equal(formatClock(0, { round: 'up' }), '0:00');
  assert.equal(formatClock(59_999), '0:59');
  assert.equal(formatClock(3_600_000), '60:00');
  assert.equal(formatClock(-50), '0:00');
  assert.throws(() => formatClock(Number.NaN), TypeError);
});

test('a timer survives JSON and isTimer accepts it', () => {
  let t = start(createTimer({ durationMs: 60_000, cues: [{ id: 'a', atMs: 1000, label: 'A' }] }), T0);
  t = takeCues(t, T0 + 1500).timer;
  const back = JSON.parse(JSON.stringify(t));
  assert.equal(isTimer(back), true);
  assert.equal(elapsed(back, T0 + 30_000), 30_000);
  assert.equal(back.fired, 1);
});

test('isTimer rejects damaged saved timers', () => {
  const good = start(createTimer({ durationMs: 60_000 }), T0);
  assert.equal(isTimer(null), false);
  assert.equal(isTimer({ ...good, v: 99 }), false);
  assert.equal(isTimer({ ...good, status: 'flying' }), false);
  assert.equal(isTimer({ ...good, startedAt: null }), false);
  assert.equal(isTimer({ ...good, fired: 3 }), false);
  assert.equal(isTimer({ ...good, durationMs: -1 }), false);
  assert.equal(isTimer({ ...good, pausedMs: Number.NaN }), false);
});
