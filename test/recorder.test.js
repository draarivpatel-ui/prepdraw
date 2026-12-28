// The recording helpers in Node (src/ui/recorder.js): the words for each microphone problem, the feature check, and
// the microphone request that gives up when the browser never answers and lets a late stream go at once.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkMicrophone, extensionFor, micProblem, recordingProblem, startRecording } from '../src/ui/recorder.js';

function withMediaDevices(md, fn) {
  const had = Object.getOwnPropertyDescriptor(globalThis.navigator, 'mediaDevices');
  Object.defineProperty(globalThis.navigator, 'mediaDevices', { value: md, configurable: true });
  return Promise.resolve(fn()).finally(() => {
    if (had) Object.defineProperty(globalThis.navigator, 'mediaDevices', had);
    else delete (/** @type {any} */ (globalThis.navigator)).mediaDevices;
  });
}

test('every microphone problem names what happened and what to do', () => {
  const named = (name) => micProblem(Object.assign(new Error('x'), { name }));
  assert.match(named('NotAllowedError'), /^The browser did not allow the microphone, so recording is off\. To record, allow the microphone for this site/);
  assert.equal(named('SecurityError'), named('NotAllowedError'));
  assert.equal(named('NotFoundError'), 'No microphone was found, so recording is off. Connect one, then turn recording on again.');
  assert.match(named('NotReadableError'), /busy or could not start.*Close any other app using it/);
  assert.match(named('TimeoutError'), /did not answer the request for the microphone.*permission prompt/);
  assert.match(named('WeirdError'), /could not be started \(WeirdError\), so recording is off\. Turn recording on again to retry\./);
  assert.match(micProblem(null), /could not be started, so recording is off/);
});

test('recording is refused with a reason when the browser cannot record or cannot keep a recording', () => {
  assert.match(String(recordingProblem({ canKeep: true })), /cannot record audio/, 'Node has no MediaRecorder');
  const saved = globalThis.MediaRecorder;
  /** @type {any} */ (globalThis).MediaRecorder = class {};
  return withMediaDevices({ getUserMedia: async () => ({}) }, () => {
    assert.equal(recordingProblem({ canKeep: true }), null);
    assert.match(String(recordingProblem({ canKeep: false })), /not letting Prepdraw use its database/);
  }).finally(() => {
    if (saved === undefined) delete (/** @type {any} */ (globalThis)).MediaRecorder;
    else globalThis.MediaRecorder = saved;
  });
});

test('a microphone request the browser never answers gives up, and a late stream is let go at once', async () => {
  let resolveLate;
  let stopped = 0;
  await withMediaDevices({ getUserMedia: () => new Promise((ok) => (resolveLate = ok)) }, async () => {
    await assert.rejects(checkMicrophone(40), (e) => e.name === 'TimeoutError');
    resolveLate({ getTracks: () => [{ stop: () => (stopped += 1) }] });
    await new Promise((ok) => setTimeout(ok, 10));
    assert.equal(stopped, 1, 'the late stream was stopped');
  });
  await withMediaDevices({ getUserMedia: async () => ({ getTracks: () => [{ stop: () => (stopped += 1) }] }) }, async () => {
    await checkMicrophone(1000);
    assert.equal(stopped, 2, 'the check lets the microphone go');
  });
});

test('the microphone is released when the recorder cannot be constructed', async (t) => {
  const failure = new DOMException('The stream cannot be recorded.', 'NotSupportedError');
  const tracks = [{ stop: t.mock.fn() }, { stop: t.mock.fn() }];
  const saved = globalThis.MediaRecorder;
  globalThis.MediaRecorder = class {
    static isTypeSupported() { return true; }
    constructor() { throw failure; }
  };
  t.after(() => {
    if (saved === undefined) delete globalThis.MediaRecorder;
    else globalThis.MediaRecorder = saved;
  });
  await withMediaDevices({ getUserMedia: async () => ({ getTracks: () => tracks }) }, async () => {
    await assert.rejects(startRecording({ onData() {}, onFail() {} }), (error) => error === failure);
    for (const track of tracks) assert.equal(track.stop.mock.callCount(), 1);
  });
});

test('the microphone is released when the recorder is created but cannot start', async (t) => {
  const failure = new DOMException('The stream cannot be recorded.', 'NotSupportedError');
  const tracks = [{ stop: t.mock.fn() }, { stop: t.mock.fn() }];
  const saved = globalThis.MediaRecorder;
  globalThis.MediaRecorder = class {
    static isTypeSupported() { return true; }
    start() { throw failure; }
  };
  t.after(() => {
    if (saved === undefined) delete globalThis.MediaRecorder;
    else globalThis.MediaRecorder = saved;
  });
  await withMediaDevices({ getUserMedia: async () => ({ getTracks: () => tracks }) }, async () => {
    await assert.rejects(startRecording({ onData() {}, onFail() {} }), (error) => error === failure);
    for (const track of tracks) assert.equal(track.stop.mock.callCount(), 1);
  });
});

test('recording files get an extension from their type', () => {
  assert.equal(extensionFor('audio/webm;codecs=opus'), 'webm');
  assert.equal(extensionFor('audio/mp4'), 'm4a');
  assert.equal(extensionFor('audio/ogg;codecs=opus'), 'ogg');
  assert.equal(extensionFor('audio/wav'), 'wav');
  assert.equal(extensionFor(''), 'webm');
});
