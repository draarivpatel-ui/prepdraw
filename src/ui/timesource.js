// The page's clock. It is steady within a page (performance.now does not jump when the system clock is nudged) and
// close to wall time across page loads, which a refresh-restore needs (docs/DECISIONS.md D4). One case breaks the
// steady clock: on some systems performance.now stops while a laptop sleeps, so after the lid opens it runs behind
// the wall clock by the length of the sleep. A tournament runs on the wall clock, so when the two disagree by more
// than `thresholdMs` (2 seconds by default) the source counts a forward gap as sleep (D17). A backward jump
// changes the wall reference for future sleeps and saved timers, never the elapsed time. The same holds when the clock
// is put right again: that part of a forward jump is no sleep, and only what goes beyond it counts.
//
// Both inputs are injected so the tests can drive it.

/**
 * @param {{perfNow?: () => number, timeOrigin?: number, dateNow?: () => number, thresholdMs?: number, onWallChange?: () => void}} [options]
 */
export function makeTimeSource({
  perfNow = () => performance.now(),
  timeOrigin = typeof performance !== 'undefined' ? performance.timeOrigin : 0,
  dateNow = () => Date.now(),
  thresholdMs = 2000,
  onWallChange = () => {},
} = {}) {
  // The browser's time origin may still reflect a correction made before this page opened.
  const initial = dateNow() - perfNow();
  let offset = Math.abs(initial - timeOrigin) > thresholdMs ? initial : timeOrigin;
  // Every time the clock was set back and not yet put right again, as a positive length.
  let setBack = [];
  const total = () => setBack.reduce((sum, ms) => sum + ms, 0);
  // A person who puts a clock right by hand misses by a few seconds, so a large step gets more room.
  const near = (gap, ms) => Math.abs(gap - ms) <= Math.max(thresholdMs, Math.min(60_000, ms / 10));
  const resync = () => {
    const gap = dateNow() - (offset + perfNow() - total());
    if (Math.abs(gap) <= thresholdMs) return false;
    if (gap < 0) {
      setBack.push(-gap);
      onWallChange();
      return true;
    }
    // A forward jump that undoes one step back, or all of them, is a correction. Only what is left of it is sleep.
    const all = total();
    const one = setBack.findLastIndex((ms) => near(gap, ms));
    if (!all || (gap < all && !near(gap, all) && one < 0)) {
      offset += gap;
      return true;
    }
    const undone = gap > all || near(gap, all) ? all : setBack[one];
    setBack = undone === all ? [] : setBack.filter((_, i) => i !== one);
    const rest = gap - undone;
    if (rest > thresholdMs) offset += rest;
    else if (rest < -thresholdMs) setBack.push(-rest);
    onWallChange();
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
      const wallShift = -total();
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
