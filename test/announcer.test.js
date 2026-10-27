// The live-region queue (src/ui/announcer.js) on a fake clock: two things said in the same moment both reach the
// region together, nothing is replaced before it has been shown for the hold time, and keyed messages supersede.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAnnouncer } from '../src/ui/announcer.js';

/** A fake clock and timer queue. `run(ms)` moves time forward and fires what falls due, in order. */
function fakeTime() {
  let t = 0;
  /** @type {{at: number, fn: () => void, n: number}[]} */
  let timers = [];
  let n = 0;
  return {
    now: () => t,
    setTimer: (fn, ms) => {
      timers.push({ at: t + Math.max(0, ms), fn, n: n++ });
      return n;
    },
    run(ms) {
      const end = t + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.n - b.n);
        const next = timers[0];
        if (!next || next.at > end) break;
        timers = timers.slice(1);
        t = next.at;
        next.fn();
      }
      t = end;
    },
  };
}

function rig(options = {}) {
  const clock = fakeTime();
  /** @type {{at: number, text: string}[]} */
  const writes = [];
  const a = makeAnnouncer({ write: (text) => writes.push({ at: clock.now(), text }), now: clock.now, setTimer: clock.setTimer, ...options });
  return { a, clock, writes, region: () => (writes.length ? writes[writes.length - 1].text : '') };
}

test('a milestone cue and the clock line said in the same moment reach the region together (M1 review F1)', () => {
  const { a, clock, writes, region } = rig();
  a.say('Prep cue: Answer chosen and three points named.');
  a.say('25 minutes left of prep.');
  clock.run(100);
  assert.equal(region(), 'Prep cue: Answer chosen and three points named. 25 minutes left of prep.');
  // The region was emptied first, so the same words said again are read again, and nothing else was ever written.
  assert.deepEqual(writes.map((w) => w.text), ['', 'Prep cue: Answer chosen and three points named. 25 minutes left of prep.']);
});

test('a text stays in the region for the hold time before the next replaces it', () => {
  const { a, clock, writes, region } = rig({ holdMs: 1000 });
  a.say('Prep started. 30 minutes left.');
  clock.run(60);
  const first = writes.find((w) => w.text === 'Prep started. 30 minutes left.');
  assert.ok(first);
  a.say('Prep paused.');
  clock.run(300);
  assert.equal(region(), 'Prep started. 30 minutes left.', 'still shown 300 ms later');
  clock.run(1000);
  assert.equal(region(), 'Prep paused.');
  const second = writes.find((w) => w.text === 'Prep paused.');
  assert.ok(/** @type {any} */ (second).at - first.at >= 1000, `held ${/** @type {any} */ (second).at - first.at} ms`);
});

test('messages that arrive while a text is held are joined, and a keyed message replaces the one waiting', () => {
  const { a, clock, region } = rig();
  a.say('Speech started. 7 minutes left.');
  clock.run(60);
  a.say('Prep paused.', 'prep-status');
  a.say('Prep resumed.', 'prep-status');
  a.say('Prep paused.', 'prep-status');
  a.say('6 minutes left.');
  clock.run(2000);
  assert.equal(region(), 'Prep paused. 6 minutes left.');
});

test('the same words said twice are written twice, with the region emptied between', () => {
  const { a, clock, writes } = rig();
  a.say('Time.');
  clock.run(100);
  clock.run(2000);
  a.say('Time.');
  clock.run(2000);
  assert.deepEqual(writes.map((w) => w.text), ['', 'Time.', '', 'Time.']);
});

test('empty messages are ignored', () => {
  const { a, clock, writes } = rig();
  a.say('');
  a.say('   ');
  clock.run(500);
  assert.deepEqual(writes, []);
});
