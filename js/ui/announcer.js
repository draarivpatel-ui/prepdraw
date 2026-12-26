// The screen reader announcer: one polite live region, fed through a short queue so that two things said in the
// same moment are both heard. At 25:00 left the room says the milestone cue and the clock line at once; written one
// after the other, the second replaced the first before the page rendered a frame (M1 review round 2, F1). Here:
//
//   - everything said within `gatherMs` of the first message is joined into one text, in order
//   - a text stays in the region for at least `holdMs` before the next one replaces it; later messages wait
//   - a message given a key replaces a waiting message with the same key (Pause, Resume, Pause says only "Pause")
//   - before each text the region is emptied for `gatherMs`, so the same words said twice are read twice
//
// The timers and the clock are injected, so the queue runs in Node tests as well as in the page.

/**
 * @param {object} options
 * @param {(text: string) => void} options.write   sets the live region's text
 * @param {() => number} [options.now]
 * @param {(fn: () => void, ms: number) => any} [options.setTimer]
 * @param {number} [options.gatherMs]
 * @param {number} [options.holdMs]
 */
export function makeAnnouncer({ write, now = () => performance.now(), setTimer = (fn, ms) => setTimeout(fn, ms), gatherMs = 30, holdMs = 1000 }) {
  /** @type {Map<string, string>} */
  const waiting = new Map();
  let timer = null;
  let shownAt = -Infinity;
  /** @type {string[]} */
  const shown = [];

  const flush = () => {
    timer = null;
    if (waiting.size === 0) return;
    const wait = shownAt + holdMs - now();
    if (wait > 0) {
      timer = setTimer(flush, wait);
      return;
    }
    const text = [...waiting.values()].join(' ');
    waiting.clear();
    shownAt = now() + gatherMs;
    write('');
    timer = setTimer(() => {
      write(text);
      shown.push(text);
      timer = null;
      if (waiting.size > 0) timer = setTimer(flush, Math.max(0, shownAt + holdMs - now()));
    }, gatherMs);
  };

  return {
    /**
     * @param {string} text
     * @param {string} [key] messages with the same key replace each other while they wait
     */
    say(text, key) {
      const t = String(text ?? '').trim();
      if (!t) return;
      const k = key || `text:${t}`;
      waiting.delete(k);
      waiting.set(k, t);
      if (timer === null) timer = setTimer(flush, gatherMs);
    },
    /** Every text written so far, for tests. */
    get history() {
      return [...shown];
    },
  };
}
