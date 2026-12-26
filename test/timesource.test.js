import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTimer, pause, resume, start, view } from '../src/engine/clock.js';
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

test('a backward wall correction cannot rewind prep or hide the next sleep', () => {
  let perf = 0;
  let wall = 1_700_000_000_000;
  const src = makeTimeSource({ perfNow: () => perf, timeOrigin: wall, dateNow: () => wall });
  const prep = start(createTimer({ durationMs: 30 * 60 * 1000 }), src.now());
  perf += 60_000;
  wall += 60_000;
  assert.equal(view(prep, src.now()).countdown, '29:00');
  wall -= 3_600_000;
  perf += 1000;
  wall += 1000;
  assert.equal(view(prep, src.now()).countdown, '28:59');
  wall += 5 * 60_000;
  assert.equal(view(prep, src.now()).countdown, '23:59');
  const reload = makeTimeSource({ perfNow: () => 0, timeOrigin: wall + 3_600_000, dateNow: () => wall });
  assert.equal(view(src.forStorage({ phase: 'prep', prep }).prep, reload.now()).countdown, '23:59');
});

test('a clock that is set back and then right again costs no prep', () => {
  let perf = 0;
  let wall = 1_700_000_000_000;
  let stored;
  const round = { phase: 'prep', prep: start(createTimer({ durationMs: 30 * 60 * 1000 }), wall) };
  const src = makeTimeSource({
    perfNow: () => perf, timeOrigin: wall, dateNow: () => wall,
    onWallChange: () => { stored = src.forStorage(round); },
  });
  const pass = (ms, jump = 0) => {
    perf += ms;
    wall += ms + jump;
    return view(round.prep, src.now()).countdown;
  };
  assert.equal(pass(60_000), '29:00');
  assert.equal(pass(1000, -3_600_000), '28:59');
  assert.equal(stored.prep.startedAt, round.prep.startedAt - 3_600_000);
  assert.equal(pass(1000, 3_600_000 + 400), '28:58');
  assert.equal(stored.prep.startedAt, round.prep.startedAt, 'the saved timer follows the clock back');
  wall += 5 * 60_000;
  assert.equal(view(round.prep, src.now()).countdown, '23:58', 'a later sleep still counts');
});

test('a paused timer saved at a backward adjustment resumes correctly after reload', () => {
  let wall = 1_700_000_000_000;
  let saved;
  const prep = pause(start(createTimer({ durationMs: 60_000 }), wall - 10_000), wall);
  const src = makeTimeSource({
    perfNow: () => 0, timeOrigin: wall, dateNow: () => wall,
    onWallChange: () => { saved = src.forStorage({ phase: 'prep', prep }); },
  });
  src.now();
  wall -= 60_000;
  src.resync();
  assert.equal(view(resume(saved.prep, wall), wall + 1000).countdown, '0:49');
  assert.equal(prep.pausedAt, wall + 60_000);
});

test('a timer started before a sleep shows the wall-clock elapsed time after it', () => {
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
