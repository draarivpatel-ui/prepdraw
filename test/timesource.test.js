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

for (const [name, jumps, countdown] of [
  ['three seconds too far', [-3_600_000, 3_603_000], '28:55'],
  ['four seconds short', [-3_600_000, 3_596_000], '28:58'],
  ['half a minute short after an hour', [-3_600_000, 3_570_000], '28:58'],
  ['only one of two steps', [-3_600_000, -3_600_000, 3_600_000], '28:57'],
  ['the first of two different steps', [-3_600_000, -300_000, 3_600_000], '28:57'],
  ['two steps at once', [-3_600_000, -3_600_000, 7_200_000], '28:57'],
  ['during ten minutes of sleep', [-3_600_000, 4_200_000], '18:58'],
  ['short, then the rest', [-3_600_000, 3_596_000, 4000], '28:57'],
]) {
  test(`a clock put right by hand keeps the prep: ${name}`, () => {
    let perf = 0;
    let wall = 1_700_000_000_000;
    const src = makeTimeSource({ perfNow: () => perf, timeOrigin: wall, dateNow: () => wall });
    const prep = start(createTimer({ durationMs: 30 * 60 * 1000 }), src.now());
    const pass = (ms, jump = 0) => {
      perf += ms;
      wall += ms + jump;
      return view(prep, src.now()).countdown;
    };
    assert.equal(pass(60_000), '29:00');
    let shown;
    for (const jump of jumps) shown = pass(1000, jump);
    assert.equal(shown, countdown);
    // The saved timer reads the same on a page that opens on the clock as it is now.
    const reload = makeTimeSource({ perfNow: () => 0, timeOrigin: wall, dateNow: () => wall });
    assert.equal(view(src.forStorage({ phase: 'prep', prep }).prep, reload.now()).countdown, countdown);
  });
}

test('a sleep that is a little shorter than an earlier backward step still counts', () => {
  let wall = 1_700_000_000_000;
  const src = makeTimeSource({ perfNow: () => 0, timeOrigin: wall, dateNow: () => wall });
  const prep = start(createTimer({ durationMs: 30 * 60 * 1000 }), src.now());
  wall -= 5 * 60_000;
  assert.equal(view(prep, src.now()).countdown, '30:00');
  wall += 4 * 60_000 + 40_000;
  assert.equal(view(prep, src.now()).countdown, '25:20');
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


test('a clock put right after a reload does not count as sleep', () => {
  let perf = 0;
  let wall = 1_700_000_000_000;
  const src = makeTimeSource({ perfNow: () => perf, timeOrigin: wall, dateNow: () => wall });
  const prep = start(createTimer({ durationMs: 120_000 }), src.now());
  const pass = (ms, jump = 0) => {
    perf += ms;
    wall += ms + jump;
    return view(prep, src.now()).countdown;
  };
  assert.equal(pass(3000), '1:57');
  assert.equal(pass(1000, -3_600_000), '1:56');
  const stored = src.forStorage({ phase: 'prep', prep });
  assert.equal(stored.clockShiftMs, 3_600_000);
  assert.equal(stored.prep.startedAt, prep.startedAt - 3_600_000);

  // A real reload while the clock is still back starts with a time origin on the shifted clock.
  let perf2 = 0;
  const reload = makeTimeSource({
    perfNow: () => perf2,
    timeOrigin: wall,
    dateNow: () => wall,
    initialBackStepsMs: [3_600_000],
  });
  const passReloaded = (ms, jump = 0) => {
    perf2 += ms;
    wall += ms + jump;
    return view(stored.prep, reload.now()).countdown;
  };
  assert.equal(passReloaded(1000), '1:55');
  const fresh = start(createTimer({ durationMs: 120_000 }), reload.now());
  assert.equal(reload.forStorage({ phase: 'prep', prep: fresh }).prep.startedAt, fresh.startedAt, 'a round begun on the shifted clock is not moved again');
  assert.equal(passReloaded(1000, 3_600_000), '1:54');
  const again = reload.forStorage(stored);
  assert.equal(again.prep.startedAt, prep.startedAt, 'the stored timer returns to the corrected clock');
  assert.equal(again.clockShiftMs, undefined);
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
