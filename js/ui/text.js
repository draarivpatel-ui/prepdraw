// Words and numbers the screens show, kept apart from the DOM so they can be tested in Node (with TZ set) as well as
// in the browser. Dates are always shown in the reader's own time zone, never as a UTC date.

import { formatClock } from '../engine/clock.js';

/** 1800 -> "30:00", 420 -> "7:00", 90 -> "1:30". */
export function mmss(seconds) {
  return formatClock(seconds * 1000, { round: 'down' });
}

/** "1 source", "3 sources". */
export function count(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** The grace clause in the format summary: "then 1 second grace", "then 30 seconds grace". */
export function graceWords(seconds) {
  return `then ${count(seconds, 'second')} grace`;
}

/** The numbers of a preset in one line: "Draw 5, choose 1. 30:00 prep, 7:00 to speak, finish the sentence." */
export function presetFacts(p) {
  if (!p.runnable) return 'The numbers for this format could not be read.';
  const after = p.overtimeMode === 'grace' && p.graceSeconds ? graceWords(p.graceSeconds) : 'then finish the sentence';
  return `Draw ${p.draw}, choose ${p.choose}. ${mmss(p.prepSeconds)} prep, ${mmss(p.speechMaxSeconds)} to speak, ${after}.`;
}

/**
 * A date in the reader's own calendar: "October 26, 2026".
 * @param {string} iso
 * @param {{timeZone?: string, locale?: string}} [options]
 */
export function localDate(iso, { timeZone, locale } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'an unknown date';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone }).format(d);
}

/**
 * A short date and time for the log: "Oct 26, 2026, 8:30 PM".
 * @param {string} iso
 * @param {{timeZone?: string, locale?: string}} [options]
 */
export function localDateTime(iso, { timeZone, locale } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(d);
}

/** The ISO date (YYYY-MM-DD) in the reader's own time zone, for machine-readable <time> elements. */
export function localIsoDate(iso, { timeZone } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone }).formatToParts(d);
  const get = (t) => (parts.find((p) => p.type === t) || { value: '' }).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/**
 * How a finished speech stood against its limit, in the words the log uses. Under a finish-the-sentence rule
 * (no grace period) going past the limit is allowed for one sentence, so the log says "Over 7:00 by 0:03" and never
 * calls it a violation.
 * @param {{speechMs: number, format: {speechMaxSeconds: number, graceSeconds: number}}} record
 * @returns {{text: string, tone: 'within' | 'over' | 'grace' | 'past'}}
 */
export function speechOutcome(record) {
  const limitMs = record.format.speechMaxSeconds * 1000;
  const graceMs = (record.format.graceSeconds || 0) * 1000;
  const over = record.speechMs - limitMs;
  const limit = mmss(record.format.speechMaxSeconds);
  if (over <= 0) return { text: `Within ${limit}`, tone: 'within' };
  // Whole seconds, rounded down, so the words agree with the speech time shown beside them (7:12 is 0:12 over).
  const by = over < 1000 ? 'under a second' : formatClock(over, { round: 'down' });
  if (graceMs === 0) return { text: `Over ${limit} by ${by}`, tone: 'over' };
  if (over <= graceMs) return { text: `In the grace period, ${by} over`, tone: 'grace' };
  return { text: `Past the grace period, ${by} over ${limit}`, tone: 'past' };
}

/** Spoken form of a whole number of minutes, for screen reader announcements: "25 minutes", "1 minute". */
export function minutesWords(minutes) {
  return count(minutes, 'minute');
}

/** Read whole five-minute marks and the final minute, but not zero or intervening seconds. */
export function shouldAnnouncePrep(countdown) {
  const whole = /^(\d+):00$/.exec(countdown);
  if (!whole) return false;
  const minutes = Number(whole[1]);
  return minutes === 1 || (minutes > 0 && minutes % 5 === 0);
}

/** The prep and speech clocks read aloud: "29 minutes 58 seconds left". */
export function clockWords(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  if (m === 0) return `${count(s, 'second')} left`;
  if (s === 0) return `${minutesWords(m)} left`;
  return `${minutesWords(m)} ${count(s, 'second')} left`;
}

/** Status shown after a change in Settings. */
export function settingsStatus(storage, pending) {
  if (Object.keys(pending).length) return 'Not saved. Keep this page open and try again.';
  return storage === 'localstorage' ? 'Saved on this device.' : 'Changed for this visit only.';
}

/** What changes the prep milestone list between ticks and rounds. */
export function prepCueListKey(timer) {
  return JSON.stringify([timer.fired, timer.durationMs, timer.cues]);
}

/**
 * Plain-English summary of topics skipped when adding a pasted or uploaded list.
 * Keeps the per-list limit and full-bank limit separate with matching singular/plural wording.
 */
export function droppedWords(dropped, merged, limits) {
  const bits = [];
  if (merged.duplicate) bits.push(`${count(merged.duplicate, 'topic was', 'topics were')} already in your bank`);
  if (dropped.duplicate) bits.push(`${count(dropped.duplicate, 'repeat')} skipped`);
  if (dropped.tooLong) bits.push(`${count(dropped.tooLong, 'line')} longer than ${limits.topicChars} characters skipped`);
  if (dropped.overLimit) {
    const max = limits.topicsPerImport.toLocaleString('en-US');
    bits.push(`${count(dropped.overLimit, 'topic')} skipped because one list can hold ${max} topics`);
  }
  if (merged.overLimit) {
    const max = limits.bankTopics.toLocaleString('en-US');
    bits.push(`${count(merged.overLimit, 'topic')} skipped because your bank is full at ${max} topics`);
  }
  return bits.length ? `${bits.join(', ')}.` : '';
}
