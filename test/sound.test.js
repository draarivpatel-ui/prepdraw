// Sound cues in Node (src/ui/sound.js): the page keeps working and the cues stay silent when Web Audio is
// missing or fails, and a working context plays the cue and end tones at their documented frequencies.

import { test } from 'node:test';
import assert from 'node:assert/strict';

// The context lives inside the module, so each scenario loads a fresh copy of it. The query string makes
// Node treat each import as a different module, which resets that state without a test-only export.
let loads = 0;
function loadSound() {
  loads += 1;
  return import(`../src/ui/sound.js?case=${loads}`);
}

function withWindow(win, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: win, configurable: true, writable: true });
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (had) Object.defineProperty(globalThis, 'window', had);
      else delete (/** @type {any} */ (globalThis)).window;
    });
}

// A fake AudioContext that records what tone() builds. `resume` may replace the default resolved promise,
// for example to reject, or to flip the state to running the way a browser does after a user press.
function fakeAudio({ state = 'running', resume } = {}) {
  const made = { constructions: 0, resumes: 0, oscillators: [], gains: [], context: null };
  class FakeAudioContext {
    constructor() {
      made.constructions += 1;
      this.state = state;
      this.currentTime = 10;
      this.destination = { kind: 'destination' };
      made.context = this;
    }
    resume() {
      made.resumes += 1;
      return resume ? resume(this) : Promise.resolve();
    }
    createOscillator() {
      const osc = {
        type: '',
        frequency: { value: 0 },
        connectedTo: null,
        startedAt: null,
        stoppedAt: null,
        connect(node) {
          this.connectedTo = node;
        },
        start(at) {
          this.startedAt = at;
        },
        stop(at) {
          this.stoppedAt = at;
        },
      };
      made.oscillators.push(osc);
      return osc;
    }
    createGain() {
      const gain = {
        gain: {
          calls: [],
          setValueAtTime(value, at) {
            this.calls.push(['set', value, at]);
          },
          exponentialRampToValueAtTime(value, at) {
            this.calls.push(['ramp', value, at]);
          },
        },
        connectedTo: null,
        connect(node) {
          this.connectedTo = node;
        },
      };
      made.gains.push(gain);
      return gain;
    }
  }
  return { AudioContext: FakeAudioContext, made };
}

test('no AudioContext: unlock and tone stay silent and do not throw', async () => {
  const sound = await loadSound();
  await withWindow({}, () => {
    assert.doesNotThrow(() => sound.unlock());
    assert.doesNotThrow(() => sound.tone());
    assert.doesNotThrow(() => sound.tone('cue'));
    assert.doesNotThrow(() => sound.tone('end'));
  });
  // No window at all, as in a worker or a very old browser, is silent too.
  const bare = await loadSound();
  await withWindow(undefined, () => {
    assert.doesNotThrow(() => bare.unlock());
    assert.doesNotThrow(() => bare.tone('end'));
  });
});

test('tone before unlock is silent and builds no context', async () => {
  const { AudioContext, made } = fakeAudio();
  const sound = await loadSound();
  await withWindow({ AudioContext }, () => {
    sound.tone('cue');
    sound.tone('end');
    assert.equal(made.constructions, 0, 'nothing is created before the user presses something');
    assert.deepEqual(made.oscillators, []);
  });
});

test('a constructor that throws is swallowed, and a later unlock still works', async () => {
  const { AudioContext, made } = fakeAudio();
  let attempts = 0;
  const win = {
    AudioContext: class {
      constructor() {
        attempts += 1;
        throw new Error('no audio device');
      }
    },
  };
  const sound = await loadSound();
  await withWindow(win, () => {
    assert.doesNotThrow(() => sound.unlock());
    assert.equal(attempts, 1);
    assert.doesNotThrow(() => sound.tone('cue'));
    assert.deepEqual(made.oscillators, [], 'the failed unlock left no context to play on');

    // The module must not stay broken after one failure: with a working constructor, unlock succeeds.
    win.AudioContext = AudioContext;
    sound.unlock();
    assert.equal(made.constructions, 1);
    sound.tone('cue');
    assert.equal(made.oscillators.length, 1);
    assert.equal(made.oscillators[0].frequency.value, 659.25);
  });
});

test('a suspended context whose resume rejects stays silent and does not throw', async () => {
  const { AudioContext, made } = fakeAudio({
    state: 'suspended',
    resume: () => Promise.reject(new Error('not allowed yet')),
  });
  const sound = await loadSound();
  await withWindow({ AudioContext }, async () => {
    assert.doesNotThrow(() => sound.unlock());
    // Let the rejected resume settle. An unhandled rejection would fail this test run.
    await new Promise((ok) => setImmediate(ok));
    assert.equal(made.resumes, 1);
    assert.doesNotThrow(() => sound.tone('cue'));
    assert.doesNotThrow(() => sound.tone('end'));
    assert.deepEqual(made.oscillators, [], 'a context that never runs plays nothing');

    // The next press tries to resume again instead of giving up for good.
    assert.doesNotThrow(() => sound.unlock());
    await new Promise((ok) => setImmediate(ok));
    assert.equal(made.resumes, 2);
    assert.equal(made.constructions, 1, 'the same context is reused');
  });
});

test('a suspended context that resumes starts playing', async () => {
  const { AudioContext, made } = fakeAudio({
    state: 'suspended',
    resume: (ctx) => {
      ctx.state = 'running';
      return Promise.resolve();
    },
  });
  const sound = await loadSound();
  await withWindow({ AudioContext }, async () => {
    sound.unlock();
    await new Promise((ok) => setImmediate(ok));
    sound.tone('cue');
    assert.equal(made.oscillators.length, 1);
    assert.equal(made.oscillators[0].frequency.value, 659.25);
  });
});

test('a working context plays the cue and end tones and stops them', async () => {
  const { AudioContext, made } = fakeAudio();
  const sound = await loadSound();
  await withWindow({ AudioContext }, () => {
    sound.unlock();
    sound.unlock();
    assert.equal(made.constructions, 1, 'unlocking twice keeps one context');
    assert.equal(made.resumes, 0, 'a running context is not resumed');

    sound.tone('cue');
    sound.tone('end');
    sound.tone();

    assert.deepEqual(
      made.oscillators.map((osc) => osc.frequency.value),
      [659.25, 523.25, 659.25],
      'cue, end, and the default cue frequencies'
    );
    assert.deepEqual(
      made.oscillators.map((osc) => [osc.type, osc.startedAt, osc.stoppedAt]),
      [
        ['sine', 10, 10 + 0.65],
        ['sine', 10, 10 + 1.25],
        ['sine', 10, 10 + 0.65],
      ]
    );
    for (const [index, osc] of made.oscillators.entries()) {
      assert.equal(osc.connectedTo, made.gains[index], 'each oscillator feeds its own gain');
      assert.equal(made.gains[index].connectedTo, made.context.destination);
    }
    assert.deepEqual(made.gains[0].gain.calls, [
      ['set', 0.0001, 10],
      ['ramp', 0.16, 10 + 0.02],
      ['ramp', 0.0001, 10 + 0.6],
    ]);
    assert.deepEqual(made.gains[1].gain.calls, [
      ['set', 0.0001, 10],
      ['ramp', 0.16, 10 + 0.02],
      ['ramp', 0.0001, 10 + 1.2],
    ]);
  });
});
