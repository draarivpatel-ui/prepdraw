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
 * @param {{perfNow?: () => number, timeOrigin?: number, dateNow?: () => number, thresholdMs?: number, onWallChange?: () => void, initialBackStepsMs?: number[]}} [options]
 */
export function makeTimeSource({
  perfNow = () => performance.now(),
  timeOrigin = typeof performance !== 'undefined' ? performance.timeOrigin : 0,
  dateNow = () => Date.now(),
  thresholdMs = 2000,
  onWallChange = () => {},
  initialBackStepsMs = [],
} = {}) {
  // The browser's time origin may still reflect a correction made before this page opened.
  const initial = dateNow() - perfNow();
  let offset = Math.abs(initial - timeOrigin) > thresholdMs ? initial : timeOrigin;
  // Every time the clock was set back and not yet put right again, as a positive length. A reload starts its
  // steady reference on the shifted clock, so these steps alone do not say how far the wall clock is behind it.
  let setBack = initialBackStepsMs.filter((ms) => Number.isFinite(ms) && ms > 0);
  let skewMs = 0;
  const total = () => setBack.reduce((sum, ms) => sum + ms, 0);
  // A person who puts a clock right by hand misses by a few seconds, after a large step by a little more.
  const near = (gap, ms) => Math.abs(gap - ms) <= Math.max(thresholdMs, 5000, ms / 100);
  const resync = () => {
    const gap = dateNow() - (offset + perfNow() - skewMs);
    if (Math.abs(gap) <= thresholdMs) return false;
    if (gap < 0) {
      setBack.push(-gap);
      skewMs -= gap;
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
    skewMs -= undone;
    const rest = gap - undone;
    if (rest > thresholdMs) offset += rest;
    else if (rest < -thresholdMs) {
      setBack.push(-rest);
      skewMs -= rest;
    }
    onWallChange();
    return true;
  };
  return {
    now() {
      resync();
      return offset + perfNow();
    },
    resync,
    /** Remembers the shift a restored round was written with, for a second tab without this tab's session note. */
    adoptBackMs(ms) {
      if (!Number.isFinite(ms) || ms <= 0 || total() !== 0) return false;
      setBack = [ms];
      return true;
    },
    // On reload the next page starts from the wall clock as it is then. skewMs is how far this page's steady clock
    // is ahead of that wall clock, so moving timestamps by the opposite amount writes them on the wall clock.
    // clockShiftMs remembers the correction itself; it is not applied a second time.
    forStorage(round) {
      const want = total();
      const wallShift = -skewMs;
      if (!want && !wallShift && !round.clockShiftMs) return round;
      const key = round.phase === 'draw' ? 'decision' : round.phase;
      const timer = round[key];
      const out = { ...round };
      if (timer && ['running', 'paused'].includes(timer.status)) {
        const shifted = { ...timer, startedAt: timer.startedAt + wallShift };
        if (timer.pausedAt !== null) shifted.pausedAt += wallShift;
        out[key] = shifted;
      }
      if (want) out.clockShiftMs = want;
      else delete out.clockShiftMs;
      return out;
    },
    get backStepsMs() {
      return [...setBack];
    },
    get offsetMs() {
      return offset;
    },
  };
}
