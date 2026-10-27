// Prepdraw clock engine: pure functions over an injected time source.
//
// A timer is a plain object that survives JSON.stringify and JSON.parse, so the app can save a running round and
// restore it after a refresh. Every function takes the current time `now` in milliseconds from whatever source the
// caller chooses (the app uses performance.timeOrigin + performance.now(); the tests use a fake clock) and returns a
// new object instead of changing the one it was given. Nothing in this file reads a clock or sets a timer.
//
// Cues are moments the round marks: prep milestones ("answer chosen and three points named" at 5:00) and speech time
// signals ("2 minutes left"). Each cue is stored as the elapsed time at which it fires. The timer keeps a count of the
// cues already fired; because elapsed time never runs backwards inside one timer, that count is enough.

export const TIMER_VERSION = 1;

/** @typedef {'idle' | 'running' | 'paused' | 'stopped'} TimerStatus */

/**
 * @typedef {object} Cue
 * @property {string} id
 * @property {number} atMs     elapsed milliseconds at which the cue fires
 * @property {string} label
 * @property {string} [kind]
 */

/**
 * @typedef {object} Timer
 * @property {number} v
 * @property {number} durationMs
 * @property {Cue[]} cues          sorted by atMs
 * @property {TimerStatus} status
 * @property {number|null} startedAt
 * @property {number|null} pausedAt
 * @property {number} pausedMs     total time spent paused before the current pause
 * @property {number|null} stoppedAt
 * @property {number} fired        how many cues (from the front of `cues`) have fired
 */

/** Largest timer the engine accepts: 4 hours. A practice round never comes near it; the cap catches bad input. */
export const MAX_DURATION_MS = 4 * 60 * 60 * 1000;

function assertTime(now, name = 'now') {
  if (typeof now !== 'number' || !Number.isFinite(now)) {
    throw new TypeError(`${name} must be a finite number of milliseconds, got ${String(now)}`);
  }
}

function assertDuration(durationMs) {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0 || durationMs > MAX_DURATION_MS) {
    throw new RangeError(`durationMs must be more than 0 and at most ${MAX_DURATION_MS}, got ${String(durationMs)}`);
  }
}

/**
 * Turns cue specs into cues. A spec counts either from the start ({atSeconds}) or back from the end
 * ({remainingSeconds}), so "1 minute left" is written as it is said. Cues that fall before the start are dropped;
 * cues after the end are kept (they fire in overtime). A cue at elapsed 0 is dropped, since it would fire the moment
 * the clock starts and say nothing.
 * @param {{id: string, label: string, atSeconds?: number, remainingSeconds?: number, kind?: string}[]} specs
 * @param {number} durationMs
 * @returns {Cue[]}
 */
export function cuesFrom(specs, durationMs) {
  assertDuration(durationMs);
  if (!Array.isArray(specs)) throw new TypeError('cue specs must be an array');
  /** @type {Cue[]} */
  const cues = [];
  for (const spec of specs) {
    if (!spec || typeof spec !== 'object') throw new TypeError('each cue spec must be an object');
    const { id, label } = spec;
    if (typeof id !== 'string' || id === '') throw new TypeError('each cue needs an id');
    if (typeof label !== 'string' || label === '') throw new TypeError(`cue ${id} needs a label`);
    const hasAt = spec.atSeconds !== undefined;
    const hasRemaining = spec.remainingSeconds !== undefined;
    if (hasAt === hasRemaining) throw new TypeError(`cue ${id} needs exactly one of atSeconds or remainingSeconds`);
    const seconds = hasAt ? spec.atSeconds : spec.remainingSeconds;
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds < 0) {
      throw new RangeError(`cue ${id} has a bad time: ${String(seconds)}`);
    }
    const atMs = Math.round(hasAt ? seconds * 1000 : durationMs - seconds * 1000);
    if (atMs <= 0) continue;
    /** @type {Cue} */
    const cue = { id, atMs, label };
    if (typeof spec.kind === 'string') cue.kind = spec.kind;
    cues.push(cue);
  }
  return sortCues(cues);
}

/** @param {Cue[]} cues */
function sortCues(cues) {
  const ids = new Set();
  for (const cue of cues) {
    if (ids.has(cue.id)) throw new TypeError(`two cues share the id ${cue.id}`);
    ids.add(cue.id);
  }
  // Array.prototype.sort is stable, so cues at the same moment keep their written order.
  return cues.map((c) => ({ ...c })).sort((a, b) => a.atMs - b.atMs);
}

/**
 * @param {{durationMs: number, cues?: Cue[]}} options
 * @returns {Timer}
 */
export function createTimer({ durationMs, cues = [] }) {
  assertDuration(durationMs);
  if (!Array.isArray(cues)) throw new TypeError('cues must be an array');
  for (const cue of cues) {
    if (!cue || typeof cue.id !== 'string' || typeof cue.label !== 'string') throw new TypeError('each cue needs an id and a label');
    if (typeof cue.atMs !== 'number' || !Number.isFinite(cue.atMs) || cue.atMs <= 0) {
      throw new RangeError(`cue ${cue.id} must fire after the start, got atMs ${String(cue.atMs)}`);
    }
  }
  return {
    v: TIMER_VERSION,
    durationMs,
    cues: sortCues(cues),
    status: 'idle',
    startedAt: null,
    pausedAt: null,
    pausedMs: 0,
    stoppedAt: null,
    fired: 0,
  };
}

/** Starts an idle timer. Any other state is returned unchanged (start twice is harmless). */
export function start(timer, now) {
  assertTime(now);
  if (timer.status !== 'idle') return timer;
  return { ...timer, status: 'running', startedAt: now, pausedAt: null, pausedMs: 0, stoppedAt: null };
}

/** Pauses a running timer; any other state is returned unchanged. */
export function pause(timer, now) {
  assertTime(now);
  if (timer.status !== 'running') return timer;
  // A clock that moved backwards must not produce a pause before the start.
  const at = Math.max(now, /** @type {number} */ (timer.startedAt));
  return { ...timer, status: 'paused', pausedAt: at };
}

/** Resumes a paused timer; any other state is returned unchanged. */
export function resume(timer, now) {
  assertTime(now);
  if (timer.status !== 'paused') return timer;
  const pausedAt = /** @type {number} */ (timer.pausedAt);
  const extra = Math.max(0, now - pausedAt);
  return { ...timer, status: 'running', pausedAt: null, pausedMs: timer.pausedMs + extra };
}

/** Stops a running or paused timer for good, freezing its elapsed time; other states are returned unchanged. */
export function stop(timer, now) {
  assertTime(now);
  if (timer.status === 'running') return { ...timer, status: 'stopped', stoppedAt: Math.max(now, /** @type {number} */ (timer.startedAt)) };
  if (timer.status === 'paused') return { ...timer, status: 'stopped', stoppedAt: timer.pausedAt, pausedAt: null };
  return timer;
}

/** Returns the timer to idle with the same length and cues. */
export function reset(timer) {
  return { ...timer, status: 'idle', startedAt: null, pausedAt: null, pausedMs: 0, stoppedAt: null, fired: 0 };
}

/**
 * Elapsed running time in milliseconds (never negative).
 * @param {Timer} timer
 * @param {number} now
 */
export function elapsed(timer, now) {
  assertTime(now);
  const startedAt = timer.startedAt;
  if (timer.status === 'idle' || startedAt === null) return 0;
  let end;
  if (timer.status === 'running') end = now;
  else if (timer.status === 'paused') end = /** @type {number} */ (timer.pausedAt);
  else end = /** @type {number} */ (timer.stoppedAt);
  return Math.max(0, end - startedAt - timer.pausedMs);
}

/** Time left before the limit, in milliseconds; 0 once the limit has passed. */
export function remaining(timer, now) {
  return Math.max(0, timer.durationMs - elapsed(timer, now));
}

/** Time past the limit, in milliseconds; 0 until the limit is reached. */
export function overtime(timer, now) {
  return Math.max(0, elapsed(timer, now) - timer.durationMs);
}

/** True once the limit has been reached. */
export function isOver(timer, now) {
  return elapsed(timer, now) >= timer.durationMs;
}

/**
 * Fires every cue whose moment has come and that has not fired yet. Returns the updated timer and the cues just
 * fired, in order, each with `lateMs` (how long after its moment it was noticed; large when a tab slept).
 * @param {Timer} timer
 * @param {number} now
 * @returns {{timer: Timer, fired: (Cue & {lateMs: number})[]}}
 */
export function takeCues(timer, now) {
  const e = elapsed(timer, now);
  const fired = [];
  let i = timer.fired;
  while (i < timer.cues.length && timer.cues[i].atMs <= e) {
    fired.push({ ...timer.cues[i], lateMs: e - timer.cues[i].atMs });
    i += 1;
  }
  if (fired.length === 0) return { timer, fired };
  return { timer: { ...timer, fired: i }, fired };
}

/** The next cue that has not fired, or null. */
export function nextCue(timer) {
  return timer.fired < timer.cues.length ? timer.cues[timer.fired] : null;
}

/**
 * Milliseconds until something on screen should change: the countdown reaching the next whole second, the next cue,
 * or the limit. Null when the timer is not running (nothing changes until the user acts).
 * @param {Timer} timer
 * @param {number} now
 * @returns {number|null}
 */
export function nextTickDelay(timer, now) {
  if (timer.status !== 'running') return null;
  const e = elapsed(timer, now);
  const r = timer.durationMs - e;
  // The countdown and the overtime count both change when (duration - elapsed) crosses a whole second.
  const toSecond = ((r % 1000) + 1000) % 1000 || 1000;
  let delay = toSecond;
  const cue = nextCue(timer);
  if (cue && cue.atMs > e) delay = Math.min(delay, cue.atMs - e);
  if (r > 0) delay = Math.min(delay, r);
  return Math.max(1, Math.ceil(delay));
}

/**
 * Formats milliseconds as m:ss (minutes are not capped at 59, so 60:00 is a valid prep clock).
 * `round` decides which way part seconds go: a countdown rounds up (it shows 30:00 until a full second has
 * passed and 0:01 until the very end), a count-up rounds down.
 * @param {number} ms
 * @param {{round?: 'up' | 'down'}} [options]
 */
export function formatClock(ms, { round = 'down' } = {}) {
  if (typeof ms !== 'number' || !Number.isFinite(ms)) throw new TypeError(`ms must be a finite number, got ${String(ms)}`);
  const safe = Math.max(0, ms);
  const totalSeconds = round === 'up' ? Math.ceil(safe / 1000) : Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Everything a screen needs to draw the clock at time `now`.
 * @param {Timer} timer
 * @param {number} now
 */
export function view(timer, now) {
  const e = elapsed(timer, now);
  const over = e >= timer.durationMs;
  const remainingMs = Math.max(0, timer.durationMs - e);
  const overtimeMs = Math.max(0, e - timer.durationMs);
  return {
    status: timer.status,
    elapsedMs: e,
    remainingMs,
    overtimeMs,
    over,
    countdown: formatClock(remainingMs, { round: 'up' }),
    countUp: formatClock(e, { round: 'down' }),
    overtimeText: over ? `+${formatClock(overtimeMs, { round: 'down' })}` : '',
    firedCount: timer.fired,
    nextCue: nextCue(timer),
  };
}

/**
 * Checks that a value read back from storage is a timer this version understands, so a damaged or old saved round
 * is dropped instead of crashing the page.
 * @param {unknown} value
 * @returns {value is Timer}
 */
export function isTimer(value) {
  if (!value || typeof value !== 'object') return false;
  const t = /** @type {Record<string, unknown>} */ (value);
  if (t.v !== TIMER_VERSION) return false;
  if (typeof t.durationMs !== 'number' || !(t.durationMs > 0) || t.durationMs > MAX_DURATION_MS) return false;
  if (!Array.isArray(t.cues) || !['idle', 'running', 'paused', 'stopped'].includes(/** @type {string} */ (t.status))) return false;
  const num = (x) => x === null || (typeof x === 'number' && Number.isFinite(x));
  if (!num(t.startedAt) || !num(t.pausedAt) || !num(t.stoppedAt)) return false;
  if (typeof t.pausedMs !== 'number' || !(t.pausedMs >= 0)) return false;
  if (!Number.isInteger(t.fired) || /** @type {number} */ (t.fired) < 0 || /** @type {number} */ (t.fired) > t.cues.length) return false;
  if (t.status !== 'idle' && t.startedAt === null) return false;
  if (t.status === 'paused' && t.pausedAt === null) return false;
  if (t.status === 'stopped' && t.stoppedAt === null) return false;
  let last = 0;
  for (const c of t.cues) {
    if (!c || typeof c.id !== 'string' || typeof c.label !== 'string' || typeof c.atMs !== 'number' || !(c.atMs > 0) || c.atMs < last) return false;
    last = c.atMs;
  }
  return true;
}
