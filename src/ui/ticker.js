// Drives a clock-engine timer on screen. It wakes exactly when something visible changes (the next whole second,
// the next cue or the limit, from clock.nextTickDelay) instead of polling, so the clock reaches 0:00 on time and a
// sleeping tab costs nothing. Time and timers are injected, so the tests run it on a fake clock.

import { nextTickDelay, takeCues, view } from '../engine/clock.js';

/**
 * @typedef {object} TickerOptions
 * @property {() => number} now
 * @property {(view: ReturnType<typeof view>) => void} [onTick]   called on every wake, after any cues
 * @property {(cue: import('../engine/clock.js').Cue & {lateMs: number}) => void} [onCue]
 * @property {(view: ReturnType<typeof view>) => void} [onEnd]    called once, the first time the limit is reached
 * @property {(timer: import('../engine/clock.js').Timer) => void} [onChange]  called when cues fire (to save the timer)
 * @property {boolean} [continueAfterEnd]  keep ticking in overtime (the speech clock does; the prep clock does not)
 * @property {(fn: () => void, ms: number) => unknown} [setTimer]
 * @property {(handle: unknown) => void} [clearTimer]
 */

/**
 * @param {import('../engine/clock.js').Timer} initial
 * @param {TickerOptions} options
 */
export function runTicker(initial, options) {
  const {
    now,
    onTick = () => {},
    onCue = () => {},
    onEnd = () => {},
    onChange = () => {},
    continueAfterEnd = false,
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (h) => clearTimeout(/** @type {any} */ (h)),
  } = options;
  if (typeof now !== 'function') throw new TypeError('runTicker needs a now() function');

  let timer = initial;
  let handle = /** @type {unknown} */ (null);
  let stopped = false;
  let ended = view(timer, now()).over;

  function wake() {
    handle = null;
    if (stopped) return;
    const t = now();
    const result = takeCues(timer, t);
    if (result.fired.length > 0) {
      timer = result.timer;
      onChange(timer);
      for (const cue of result.fired) onCue(cue);
    }
    const v = view(timer, t);
    onTick(v);
    if (!ended && v.over) {
      ended = true;
      onEnd(v);
      if (!continueAfterEnd) {
        stopped = true;
        return;
      }
    }
    schedule(t);
  }

  function schedule(t) {
    if (stopped) return;
    const delay = nextTickDelay(timer, t);
    if (delay === null) return;
    handle = setTimer(wake, delay);
  }

  wake();

  return {
    /** The current timer (with cues marked as fired). */
    get timer() {
      return timer;
    },
    /** Swaps in a changed timer (after pause, resume or stop) and redraws at once. */
    update(next) {
      if (stopped) return;
      if (handle !== null) clearTimer(handle);
      handle = null;
      timer = next;
      // A reset timer can reach its limit again and must announce it again.
      if (!view(timer, now()).over) ended = false;
      wake();
    },
    /** Stops waking. Safe to call twice. */
    stop() {
      stopped = true;
      if (handle !== null) clearTimer(handle);
      handle = null;
    },
    get running() {
      return !stopped;
    },
  };
}
