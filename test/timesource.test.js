import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTimeSource } from '../src/ui/timesource.js';

test('the page clock is steady while the wall clock is nudged by less than 2 seconds', () => {
  let perf = 1000;
  let wall = 1_700_000_001_000;
  const src = makeTimeSource({ perfNow: () => perf, timeOrigin: 1_700_000_000_000, dateNow: () => wall });
  assert.equal(src.now(), 1_700_000_001_000);
  perf += 5000;
  wall += 5000 + 1500; // a small correction of the system clock
  assert.equal(src.now(), 1_700_000_006_000, 'small corrections are ignored');
});

test('after a laptop sleep (performance.now stood still) the clock re-anchors to the wall clock', () => {
  let perf = 1000;
  let wall = 1_700_000_001_000;
  const src = makeTimeSource({ perfNow: () => perf, timeOrigin: 1_700_000_000_000, dateNow: () => wall });
  src.now();
  wall += 5 * 60 * 1000; // five minutes asleep: the wall clock moved, performance.now did not
  perf += 10;
  assert.equal(src.now(), wall, 'the clock now matches the wall clock');
  perf += 1000;
  wall += 1000;
  assert.equal(src.now(), wall, 'and stays steady from there');
  assert.equal(src.resync(), false);
});

test('a timer started before a sleep shows the wall-clock elapsed time after it', async () => {
  const { createTimer, start, view } = await import('../src/engine/clock.js');
  let perf = 0;
  let wall = 1_700_000_000_000;
  const src = makeTimeSource({ perfNow: () => perf, timeOrigin: wall, dateNow: () => wall });
  const t = start(createTimer({ durationMs: 30 * 60 * 1000 }), src.now());
  perf += 60_000;
  wall += 60_000;
  assert.equal(view(t, src.now()).countdown, '29:00');
  wall += 10 * 60 * 1000; // asleep for ten minutes
  assert.equal(view(t, src.now()).countdown, '19:00');
});
