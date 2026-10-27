// The page's clock. It is steady within a page (performance.now does not jump when the system clock is nudged) and
// close to wall time across page loads, which a refresh-restore needs (docs/DECISIONS.md D4). One case breaks the
// steady clock: on some systems performance.now stops while a laptop sleeps, so after the lid opens it runs behind
// the wall clock by the length of the sleep. A tournament runs on the wall clock, so when the two disagree by more
// than `thresholdMs` (2 seconds by default) the source re-anchors itself to the wall clock (D17). Small corrections
// below the threshold are ignored, so the clock never stutters.
//
// Both inputs are injected so the tests can drive it.

/**
 * @param {{perfNow?: () => number, timeOrigin?: number, dateNow?: () => number, thresholdMs?: number}} [options]
 * @returns {{now: () => number, resync: () => boolean, readonly offsetMs: number}}
 */
export function makeTimeSource({
  perfNow = () => performance.now(),
  timeOrigin = typeof performance !== 'undefined' ? performance.timeOrigin : 0,
  dateNow = () => Date.now(),
  thresholdMs = 2000,
} = {}) {
  let offset = timeOrigin;
  const resync = () => {
    const steady = offset + perfNow();
    const wall = dateNow();
    if (Math.abs(wall - steady) > thresholdMs) {
      offset = wall - perfNow();
      return true;
    }
    return false;
  };
  return {
    now() {
      resync();
      return offset + perfNow();
    },
    resync,
    get offsetMs() {
      return offset;
    },
  };
}
