// The self-ballot and the round record. A round record is what the log keeps: when, which format, which topic,
// how the time went, the self-scores and notes. normalizeRound() is the gate every record passes on the way into
// and out of storage, so a damaged or hand-edited record is dropped instead of breaking the log screen.

export const ROUND_VERSION = 1;
export const NOTES_MAX = 5000;
export const TOPIC_MAX = 400;

/**
 * An empty ballot for the categories in formats.json: every score unset, no notes.
 * @param {{id: string}[]} categories
 */
export function emptyBallot(categories) {
  /** @type {Record<string, number|null>} */
  const scores = {};
  for (const c of categories) scores[c.id] = null;
  return { scores, notes: '' };
}

/**
 * Sets one score. A score is a whole number on the scale, or null for "not scored".
 * @param {{scores: Record<string, number|null>, notes: string}} ballot
 * @param {string} categoryId
 * @param {number|null} value
 * @param {{min: number, max: number}} scale
 */
export function setScore(ballot, categoryId, value, scale) {
  if (!Object.hasOwn(ballot.scores, categoryId)) throw new RangeError(`unknown ballot category ${categoryId}`);
  if (value !== null && !(Number.isInteger(value) && value >= scale.min && value <= scale.max)) {
    throw new RangeError(`a score must be a whole number from ${scale.min} to ${scale.max}, or empty`);
  }
  return { ...ballot, scores: { ...ballot.scores, [categoryId]: value } };
}

/** Sets the notes, trimmed to NOTES_MAX characters. */
export function setNotes(ballot, notes) {
  return { ...ballot, notes: String(notes).slice(0, NOTES_MAX) };
}

/**
 * Count, total and average of the scores that are set (average null when none are).
 * @param {{scores: Record<string, number|null>}} ballot
 */
export function summarize(ballot) {
  const values = Object.values(ballot.scores).filter((v) => typeof v === 'number');
  const total = values.reduce((a, b) => a + b, 0);
  return {
    scored: values.length,
    of: Object.keys(ballot.scores).length,
    total,
    average: values.length ? Math.round((total / values.length) * 100) / 100 : null,
  };
}

/**
 * @typedef {object} RoundRecord
 * @property {number} v
 * @property {string} id
 * @property {string} at            ISO time the round started
 * @property {{id: string, name: string, draw: number, choose: number, prepSeconds: number, speechMaxSeconds: number, graceSeconds: number}} format
 * @property {string} topic
 * @property {string[]} drawn       the other topics that were dealt
 * @property {number} prepUsedMs
 * @property {number} speechMs
 * @property {number} overtimeMs
 * @property {boolean} overLimit    went past the limit plus any grace period
 * @property {Record<string, number|null>} scores
 * @property {string} notes
 * @property {boolean} [demo]       true for the invented rounds used in screenshots
 */

/** A random id for a round (not secret; only unique). */
export function newRoundId(random = Math.random) {
  let s = 'r';
  for (let i = 0; i < 12; i += 1) s += Math.floor(random() * 36).toString(36);
  return s;
}

const clampMs = (n) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n), 24 * 3600 * 1000) : null);

/**
 * Validates and cleans a round record. Returns null for anything that cannot be a round.
 * Unknown score categories are kept (an older or newer ballot), but every score must be 1 to 5 or null.
 * @param {any} raw
 * @param {{min: number, max: number}} [scale]
 * @returns {RoundRecord|null}
 */
export function normalizeRound(raw, scale = { min: 1, max: 5 }) {
  if (!raw || typeof raw !== 'object' || raw.v !== ROUND_VERSION) return null;
  if (typeof raw.id !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(raw.id)) return null;
  if (typeof raw.at !== 'string' || Number.isNaN(Date.parse(raw.at))) return null;
  const f = raw.format;
  if (!f || typeof f !== 'object' || typeof f.id !== 'string' || typeof f.name !== 'string') return null;
  const ints = ['draw', 'choose', 'prepSeconds', 'speechMaxSeconds'];
  if (!ints.every((k) => Number.isInteger(f[k]) && f[k] > 0)) return null;
  const graceSeconds = Number.isInteger(f.graceSeconds) && f.graceSeconds >= 0 ? f.graceSeconds : 0;
  if (typeof raw.topic !== 'string' || raw.topic.trim() === '') return null;
  const prepUsedMs = clampMs(raw.prepUsedMs);
  const speechMs = clampMs(raw.speechMs);
  const overtimeMs = clampMs(raw.overtimeMs);
  if (prepUsedMs === null || speechMs === null || overtimeMs === null) return null;
  if (!raw.scores || typeof raw.scores !== 'object' || Array.isArray(raw.scores)) return null;
  /** @type {Record<string, number|null>} */
  const scores = {};
  for (const [k, v] of Object.entries(raw.scores)) {
    if (!/^[a-z0-9-]{1,40}$/.test(k)) return null;
    if (v !== null && !(Number.isInteger(v) && v >= scale.min && v <= scale.max)) return null;
    scores[k] = v;
  }
  const drawn = Array.isArray(raw.drawn) ? raw.drawn.filter((t) => typeof t === 'string').slice(0, 10).map((t) => t.slice(0, TOPIC_MAX)) : [];
  /** @type {RoundRecord} */
  const out = {
    v: ROUND_VERSION,
    id: raw.id,
    at: new Date(Date.parse(raw.at)).toISOString(),
    format: {
      id: f.id.slice(0, 40),
      name: f.name.slice(0, 80),
      draw: f.draw,
      choose: f.choose,
      prepSeconds: f.prepSeconds,
      speechMaxSeconds: f.speechMaxSeconds,
      graceSeconds,
    },
    topic: raw.topic.slice(0, TOPIC_MAX),
    drawn,
    prepUsedMs,
    speechMs,
    overtimeMs,
    overLimit: speechMs > (f.speechMaxSeconds + graceSeconds) * 1000,
    scores,
    notes: typeof raw.notes === 'string' ? raw.notes.slice(0, NOTES_MAX) : '',
  };
  if (raw.demo === true) out.demo = true;
  return out;
}

/**
 * Builds a round record from a finished round. Throws when the result would not pass normalizeRound.
 * @param {object} input
 * @param {string} input.id
 * @param {string|number|Date} input.at
 * @param {{id: string, name: string, draw: number, choose: number, prepSeconds: number, speechMaxSeconds: number, graceSeconds?: number|null}} input.preset
 * @param {string} input.topic
 * @param {string[]} [input.drawn]
 * @param {number} input.prepUsedMs
 * @param {number} input.speechMs
 * @param {{scores: Record<string, number|null>, notes: string}} input.ballot
 * @param {boolean} [input.demo]
 */
export function makeRoundRecord({ id, at, preset, topic, drawn = [], prepUsedMs, speechMs, ballot, demo }) {
  const limitMs = preset.speechMaxSeconds * 1000;
  const atMs = at instanceof Date ? at.getTime() : typeof at === 'number' ? at : Date.parse(String(at));
  const raw = {
    v: ROUND_VERSION,
    id,
    at: Number.isFinite(atMs) ? new Date(atMs).toISOString() : '',
    format: {
      id: preset.id,
      name: preset.name,
      draw: preset.draw,
      choose: preset.choose,
      prepSeconds: preset.prepSeconds,
      speechMaxSeconds: preset.speechMaxSeconds,
      graceSeconds: preset.graceSeconds || 0,
    },
    topic,
    drawn: drawn.filter((t) => t !== topic),
    prepUsedMs,
    speechMs,
    overtimeMs: Math.max(0, speechMs - limitMs),
    scores: ballot.scores,
    notes: ballot.notes,
    demo: demo === true ? true : undefined,
  };
  const rec = normalizeRound(raw);
  if (!rec) throw new TypeError('that round could not be saved: a field is missing or out of range');
  return rec;
}

/** Average of the scores set on a record, or null. */
export function roundAverage(record) {
  return summarize({ scores: record.scores }).average;
}

/** Each category has its own denominator. An empty score contributes nothing, even on a partly scored ballot. */
function categoryAverages(rounds) {
  const totals = new Map();
  for (const round of rounds) {
    for (const [id, value] of Object.entries(round.scores)) {
      if (value === null) continue;
      const entry = totals.get(id) || { sum: 0, count: 0 };
      entry.sum += value;
      entry.count += 1;
      totals.set(id, entry);
    }
  }
  const scores = new Map();
  for (const [id, { sum, count }] of totals) {
    scores.set(id, { average: Math.round((sum / count) * 100) / 100, count });
  }
  return { size: rounds.length, scores };
}

/**
 * The plain trend of the last `n` rounds: oldest first, each with its average score and time, plus a direction
 * that compares the mean of the older half with the newer half ("up", "down", "flat"; null with fewer than 2 scored).
 * `groups` holds the category averages of the same two halves. Rounds without a score, and the middle one of an odd
 * number of scored rounds, are in neither half.
 * @param {RoundRecord[]} records  any order
 * @param {number} [n]
 */
export function trend(records, n = 10) {
  const recent = [...records].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, n).reverse();
  const points = recent.map((r) => ({ id: r.id, at: r.at, average: roundAverage(r), speechMs: r.speechMs, overLimit: r.overLimit }));
  const scored = recent.filter((_, i) => points[i].average !== null);
  let direction = null;
  let groups = [];
  if (scored.length >= 2) {
    const half = Math.floor(scored.length / 2);
    const older = scored.slice(0, half);
    const newer = scored.slice(scored.length - half);
    const mean = (rounds) => rounds.reduce((sum, r) => sum + roundAverage(r), 0) / rounds.length;
    const diff = mean(newer) - mean(older);
    direction = diff > 0.25 ? 'up' : diff < -0.25 ? 'down' : 'flat';
    // The categories compare the same rounds as the direction, so the two cannot disagree on fully scored ballots.
    groups = [categoryAverages(older), categoryAverages(newer)];
  }
  return { points, direction, groups };
}
