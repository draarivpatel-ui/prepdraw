// The round in progress as plain data: which format, the cards dealt, the one chosen, the decision, prep and speech
// timers, the outline and the ballot. Every step is a pure function that takes the current time `now` and returns a
// new round, so the whole flow runs in Node tests and the page can save the round on every change and restore it
// after a refresh (store.current). Nothing here touches the DOM, storage or a real clock.
//
// Phases, in order:  draw (cards dealt, choosing)  ->  prep  ->  speech (ready, running)  ->  ballot

import { createTimer, elapsed, isTimer, pause, resume, start, stop } from '../engine/clock.js';
import { emptyBallot, makeRoundRecord } from '../engine/ballot.js';
import { speechCuesFor } from '../engine/formats.js';

export const ROUND_VERSION = 1;
export const PHASES = Object.freeze(['draw', 'prep', 'speech', 'ballot']);
const OUTLINE_MAX = 2000;

export const PRESET_TAG = { 'uil-informative': 'informative', 'uil-persuasive': 'persuasive', 'nsda-usx': 'domestic', 'tfa-usx': 'domestic', 'nsda-ix': 'international', 'tfa-ix': 'international' };

// A colon cannot occur in a normalized tag. Keep all other saved tag selections as they were.
export function drawTagValue(tag) {
  return tag === 'all' || tag === 'auto' ? `tag:${tag}` : tag;
}

/** The tags a deal uses: the user's pick, or for "auto" the preset's natural tag when the bank has enough of it. */
export function drawTags(preset, bank, pick) {
  if (pick === 'all') return [];
  // A picked tag that no topic has any more counts as "auto", which is what the list then shows.
  const tag = pick === 'tag:all' || pick === 'tag:auto' ? pick.slice(4) : pick;
  if (tag && pick !== 'auto' && bank.some((t) => t.tags.includes(tag))) return [tag];
  const natural = PRESET_TAG[preset.id];
  if (!natural) return [];
  const n = bank.filter((t) => t.tags.includes(natural)).length;
  return n >= preset.draw ? [natural] : [];
}

/**
 * The numbers of a preset that a round keeps (so a round survives an edit to formats.json mid-round).
 * @param {any} p a preset from formats.getPreset or formats.customPreset
 */
function presetSnapshot(p) {
  return {
    id: p.id,
    name: p.name,
    kind: p.kind,
    ballotVariant: p.ballotVariant || 'informative',
    draw: p.draw,
    choose: p.choose,
    prepSeconds: p.prepSeconds,
    speechMaxSeconds: p.speechMaxSeconds,
    overtimeMode: p.overtimeMode,
    graceSeconds: p.graceSeconds || 0,
  };
}

/**
 * Deals a round: the cards are on the table and the decision cue (if any) is running.
 * @param {{preset: any, cards: {id: string, text: string}[], now: number, decisionSeconds?: number | null, startedAt?: string}} input
 */
export function dealRound({ preset, cards, now, decisionSeconds = null, startedAt }) {
  if (!preset || !preset.runnable) throw new TypeError('that format cannot run a round');
  if (!Array.isArray(cards) || cards.length === 0) throw new TypeError('a round needs at least one card');
  const decision = decisionSeconds ? start(createTimer({ durationMs: decisionSeconds * 1000 }), now) : null;
  return {
    v: ROUND_VERSION,
    phase: 'draw',
    startedAt: startedAt || new Date().toISOString(),
    preset: presetSnapshot(preset),
    cards: cards.map((c) => ({ id: String(c.id), text: String(c.text) })),
    chosen: null,
    decision,
    prep: null,
    prepEnded: false,
    speech: null,
    outline: { answer: '', points: ['', '', ''], sources: '' },
    ballot: null,
  };
}

/**
 * Chooses a card and starts the prep clock at once (as at a tournament, prep starts at the draw).
 * @param {any} round
 * @param {number} index
 * @param {number} now
 * @param {import('../engine/clock.js').Cue[]} prepCues
 */
export function chooseCard(round, index, now, prepCues = []) {
  if (round.phase !== 'draw') return round;
  if (!Number.isInteger(index) || index < 0 || index >= round.cards.length) throw new RangeError('there is no card there');
  const durationMs = round.preset.prepSeconds * 1000;
  const cues = prepCues.filter((c) => c.atMs > 0 && c.atMs < durationMs);
  return {
    ...round,
    phase: 'prep',
    chosen: index,
    decision: round.decision ? stop(round.decision, now) : null,
    prep: start(createTimer({ durationMs, cues }), now),
    prepEnded: false,
  };
}

/** Pauses or resumes the prep clock. */
export function togglePrep(round, now) {
  if (round.phase !== 'prep' || !round.prep || round.prepEnded) return round;
  const t = round.prep;
  if (t.status === 'running') return { ...round, prep: pause(t, now) };
  if (t.status === 'paused') return { ...round, prep: resume(t, now) };
  return round;
}

/** Marks prep as over (the clock reached 0:00); the round stays in prep until the speaker moves on. */
export function markPrepEnded(round) {
  if (round.phase !== 'prep') return round;
  return { ...round, prepEnded: true };
}

/**
 * Ends prep (early or at 0:00) and readies the speech clock.
 * @param {any} round
 * @param {number} now
 * @param {any} formatsData formats.json, for the speech signals
 */
export function finishPrep(round, now, formatsData) {
  if (round.phase !== 'prep') return round;
  const prep = stop(round.prep, now);
  const speech = createTimer({ durationMs: round.preset.speechMaxSeconds * 1000, cues: speechCuesFor(formatsData, round.preset) });
  return { ...round, phase: 'speech', prep, prepEnded: true, speech };
}

/** Starts the speech clock. */
export function startSpeech(round, now) {
  if (round.phase !== 'speech' || !round.speech || round.speech.status !== 'idle') return round;
  return { ...round, speech: start(round.speech, now) };
}

/**
 * Stops the speech and opens the ballot.
 * @param {any} round
 * @param {number} now
 * @param {{id: string}[]} categories
 */
export function stopSpeech(round, now, categories) {
  if (round.phase !== 'speech' || !round.speech || round.speech.status !== 'running') return round;
  return { ...round, phase: 'ballot', speech: stop(round.speech, now), ballot: emptyBallot(categories) };
}

/** Updates the outline pad (answer, three points, sources one per line). */
export function setOutline(round, patch) {
  const o = round.outline;
  const clip = (s) => String(s ?? '').slice(0, OUTLINE_MAX);
  return {
    ...round,
    outline: {
      answer: patch.answer !== undefined ? clip(patch.answer) : o.answer,
      points: patch.points !== undefined ? [0, 1, 2].map((i) => clip(patch.points[i])) : o.points,
      sources: patch.sources !== undefined ? clip(patch.sources) : o.sources,
    },
  };
}

/** Sources typed one per line, blank lines ignored. */
export function sourceCount(outline) {
  return outline.sources.split(/\r?\n/).filter((l) => l.trim() !== '').length;
}

export function setBallot(round, ballot) {
  if (round.phase !== 'ballot') return round;
  return { ...round, ballot };
}

/** The topic text of the chosen card, or null. */
export function chosenTopic(round) {
  return round.chosen === null || round.chosen === undefined ? null : round.cards[round.chosen].text;
}

/** How long prep and the speech took, in milliseconds. */
export function timings(round, now) {
  const prepUsedMs = round.prep ? Math.min(elapsed(round.prep, now), round.prep.durationMs) : 0;
  const speechMs = round.speech ? elapsed(round.speech, now) : 0;
  return { prepUsedMs, speechMs };
}

/**
 * The record the log keeps for a finished round.
 * @param {any} round
 * @param {{id: string, now: number, demo?: boolean}} options
 */
export function toRecord(round, { id, now, demo }) {
  if (round.phase !== 'ballot') throw new TypeError('only a scored round can be saved');
  const { prepUsedMs, speechMs } = timings(round, now);
  const topic = chosenTopic(round);
  return makeRoundRecord({
    id,
    at: round.startedAt,
    preset: round.preset,
    topic,
    drawn: round.cards.map((c) => c.text),
    prepUsedMs,
    speechMs,
    ballot: round.ballot,
    demo,
  });
}

/**
 * Checks a round read back from storage. Returns it when every part is usable, null otherwise, so a damaged or
 * older saved round is dropped instead of breaking the page.
 * @param {unknown} raw
 * @param {{id: string}[]} [categories]
 */
export function restoreRound(raw, categories = []) {
  if (!raw || typeof raw !== 'object') return null;
  const r = /** @type {any} */ (raw);
  if (r.v !== ROUND_VERSION || !PHASES.includes(r.phase)) return null;
  const p = r.preset;
  if (!p || typeof p.id !== 'string' || typeof p.name !== 'string') return null;
  for (const k of ['draw', 'choose', 'prepSeconds', 'speechMaxSeconds']) if (!Number.isInteger(p[k]) || p[k] <= 0) return null;
  if (!Array.isArray(r.cards) || r.cards.length === 0 || !r.cards.every((c) => c && typeof c.id === 'string' && typeof c.text === 'string')) return null;
  if (typeof r.startedAt !== 'string' || Number.isNaN(Date.parse(r.startedAt))) return null;
  const timerOk = (t) => t === null || t === undefined || isTimer(t);
  if (!timerOk(r.decision) || !timerOk(r.prep) || !timerOk(r.speech)) return null;
  if (r.phase !== 'draw' && !(Number.isInteger(r.chosen) && r.chosen >= 0 && r.chosen < r.cards.length)) return null;
  if (r.phase === 'prep' && !r.prep) return null;
  if ((r.phase === 'speech' || r.phase === 'ballot') && !r.speech) return null;
  if (r.phase === 'ballot' && (!r.ballot || !r.ballot.scores || typeof r.ballot.scores !== 'object' || Array.isArray(r.ballot.scores))) return null;
  const o = r.outline && typeof r.outline === 'object' ? r.outline : {};
  const restored = {
    ...r,
    decision: r.decision || null,
    prep: r.prep || null,
    speech: r.speech || null,
    prepEnded: r.prepEnded === true,
    outline: {
      answer: typeof o.answer === 'string' ? o.answer : '',
      points: [0, 1, 2].map((i) => (Array.isArray(o.points) && typeof o.points[i] === 'string' ? o.points[i] : '')),
      sources: typeof o.sources === 'string' ? o.sources : '',
    },
  };
  if (!Number.isFinite(restored.clockShiftMs) || restored.clockShiftMs < 0) delete restored.clockShiftMs;
  if (r.phase === 'ballot') {
    const blank = emptyBallot(categories);
    restored.ballot = {
      ...r.ballot,
      scores: { ...blank.scores, ...r.ballot.scores },
      notes: typeof r.ballot.notes === 'string' ? r.ballot.notes : blank.notes,
    };
  }
  return restored;
}
