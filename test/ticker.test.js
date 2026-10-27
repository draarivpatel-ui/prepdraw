import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimer, cuesFrom, pause, resume, start } from '../src/engine/clock.js';
import { runTicker } from '../src/ui/ticker.js';

/** A fake clock and timer queue: run() advances time to each scheduled wake in order. */
function fakeTime(t0 = 5_000_000) {
  let now = t0;
  /** @type {{at: number, fn: () => void, id: number}[]} */
  let queue = [];
  let nextId = 1;
  return {
    now: () => now,
    setTimer: (fn, ms) => {
      const id = nextId++;
      queue.push({ at: now + ms, fn, id });
      return id;
    },
    clearTimer: (id) => {
      queue = queue.filter((q) => q.id !== id);
    },
    /** Runs wakes until `until` (absolute), optionally late by `lateMs` each. */
    run(until, lateMs = 0) {
      for (;;) {
        queue.sort((a, b) => a.at - b.at);
        const q = queue[0];
        if (!q || q.at > until) break;
        queue.shift();
        now = q.at + lateMs;
        q.fn();
      }
      now = Math.max(now, until);
    },
    get pending() {
      return queue.length;
    },
  };
}

test('the ticker shows every second of a countdown once and ends at the limit', () => {
  const clock = fakeTime();
  const timer = start(createTimer({ durationMs: 10_000 }), clock.now());
  const shown = [];
  let endedAt = null;
  runTicker(timer, {
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onTick: (v) => shown.push(v.countdown),
    onEnd: () => {
      endedAt = clock.now();
    },
  });
  clock.run(clock.now() + 20_000);
  assert.deepEqual(shown, ['0:10', '0:09', '0:08', '0:07', '0:06', '0:05', '0:04', '0:03', '0:02', '0:01', '0:00']);
  assert.equal(endedAt, 5_000_000 + 10_000);
  assert.equal(clock.pending, 0, 'a prep ticker stops at the limit');
});

test('the speech ticker keeps counting overtime after the limit', () => {
  const clock = fakeTime();
  const timer = start(createTimer({ durationMs: 3000 }), clock.now());
  const over = [];
  let ends = 0;
  const tk = runTicker(timer, {
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    continueAfterEnd: true,
    onTick: (v) => v.over && over.push(v.overtimeText),
    onEnd: () => {
      ends += 1;
    },
  });
  clock.run(clock.now() + 6000);
  assert.equal(ends, 1);
  assert.deepEqual(over, ['+0:00', '+0:01', '+0:02', '+0:03']);
  tk.stop();
  assert.equal(clock.pending, 0);
});

test('cues fire from the ticker at their moment, each once', () => {
  const clock = fakeTime();
  const cues = cuesFrom([{ id: 'a', label: 'A', atSeconds: 2.5 }, { id: 'b', label: 'B', remainingSeconds: 1 }], 5000);
  const timer = start(createTimer({ durationMs: 5000, cues }), clock.now());
  const fired = [];
  let saved = null;
  runTicker(timer, {
    now: clock.now,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
    onCue: (c) => fired.push([c.id, clock.now() - 5_000_000]),
    onChange: (t) => {
      saved = t;
    },
  });
  clock.run(clock.now() + 10_000);
  assert.deepEqual(fired, [
    ['a', 2500],
    ['b', 4000],
  ]);
  assert.equal(saved.fired, 2);
});

test('late wakes (a busy page) still end on the right display', () => {
  const clock = fakeTime();
  const timer = start(createTimer({ durationMs: 5000 }), clock.now());
  let last = null;
  runTicker(timer, { now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onTick: (v) => (last = v) });
  clock.run(clock.now() + 9000, 37);
  assert.equal(last.countdown, '0:00');
  assert.equal(last.over, true);
});

test('pause through update() stops waking, resume carries on', () => {
  const clock = fakeTime();
  let timer = start(createTimer({ durationMs: 10_000 }), clock.now());
  const shown = [];
  const tk = runTicker(timer, { now: clock.now, setTimer: clock.setTimer, clearTimer: clock.clearTimer, onTick: (v) => shown.push(v.countdown) });
  clock.run(clock.now() + 3000);
  timer = pause(tk.timer, clock.now());
  tk.update(timer);
  assert.equal(clock.pending, 0, 'nothing scheduled while paused');
  clock.run(clock.now() + 60_000);
  timer = resume(tk.timer, clock.now());
  tk.update(timer);
  clock.run(clock.now() + 8000);
  assert.equal(shown.at(-1), '0:00');
  assert.equal(shown.filter((s) => s === '0:07').length, 3, 'shown at the pause, on pause and on resume');
});

test('runTicker needs a clock', () => {
  assert.throws(() => runTicker(createTimer({ durationMs: 1000 }), /** @type {any} */ ({})), TypeError);
});
