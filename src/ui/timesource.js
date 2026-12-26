// The page's clock. It is steady within a page (performance.now does not jump when the system clock is nudged) and
// close to wall time across page loads, which a refresh-restore needs (docs/DECISIONS.md D4). One case breaks the
// steady clock: on some systems performance.now stops while a laptop sleeps, so after the lid opens it runs behind
// the wall clock by the length of the sleep. A tournament runs on the wall clock, so when the two disagree by more
// than `thresholdMs` (2 seconds by default) the source counts a forward gap as sleep (D17). A backward jump
// changes the wall reference for future sleeps and saved timers, never the elapsed time.
//
// Both inputs are injected so the tests can drive it.

/**
 * @param {{perfNow?: () => number, timeOrigin?: number, dateNow?: () => number, thresholdMs?: number, onRollback?: () => void}} [options]
 */
export function makeTimeSource({
  perfNow = () => performance.now(),
  timeOrigin = typeof performance !== 'undefined' ? performance.timeOrigin : 0,
  dateNow = () => Date.now(),
  thresholdMs = 2000,
  onRollback = () => {},
} = {}) {
  // The browser's time origin may still reflect a correction made before this page opened.
  const initial = dateNow() - perfNow();
  let offset = Math.abs(initial - timeOrigin) > thresholdMs ? initial : timeOrigin;
  let wallShift = 0;
  const resync = () => {
    const gap = dateNow() - (offset + perfNow() + wallShift);
    if (Math.abs(gap) <= thresholdMs) return false;
    if (gap > 0) offset += gap;
    else {
      wallShift += gap;
      onRollback();
    }
    return true;
  };
  return {
    now() {
      resync();
      return offset + perfNow();
    },
    resync,
    // On reload the next page starts from the corrected wall clock.
    forStorage(round) {
      if (!wallShift) return round;
      const key = round.phase === 'draw' ? 'decision' : round.phase;
      const timer = round[key];
      if (!timer || !['running', 'paused'].includes(timer.status)) return round;
      const shifted = { ...timer, startedAt: timer.startedAt + wallShift };
      if (timer.pausedAt !== null) shifted.pausedAt += wallShift;
      return { ...round, [key]: shifted };
    },
    get offsetMs() {
      return offset;
    },
  };
}
