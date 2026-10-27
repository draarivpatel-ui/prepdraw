// Export of the round log to JSON (complete, for keeping or moving) and CSV (one row per round, for a spreadsheet).
// Both are built as text here; the page turns the text into a download. Nothing is sent anywhere.

import { normalizeRound, roundAverage } from './ballot.js';
// The words for "Over 7:00 by 0:12" live with the other screen words; the function is pure, so the engine may use it.
import { speechOutcome } from '../ui/text.js';

export const EXPORT_SCHEMA = 1;

/**
 * @param {import('./ballot.js').RoundRecord[]} records
 * @param {{exportedAt?: string, appVersion?: string}} [meta]
 */
export function toJSON(records, { exportedAt = new Date().toISOString(), appVersion = '0' } = {}) {
  const rounds = records.map((r) => normalizeRound(r)).filter(Boolean);
  return `${JSON.stringify({ app: 'Prepdraw', schema: EXPORT_SCHEMA, appVersion, exportedAt, rounds }, null, 2)}\n`;
}

/**
 * Reads a Prepdraw JSON export back into round records (for a future import, and for the round-trip test).
 * Records that fail validation are counted, not thrown.
 * @param {string} text
 */
export function fromJSON(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Prepdraw export: it is not valid JSON.');
  }
  if (!data || data.app !== 'Prepdraw' || data.schema !== EXPORT_SCHEMA || !Array.isArray(data.rounds)) {
    throw new Error('That file is not a Prepdraw export.');
  }
  const rounds = [];
  let rejected = 0;
  for (const raw of data.rounds) {
    const r = normalizeRound(raw);
    if (r) rounds.push(r);
    else rejected += 1;
  }
  return { rounds, rejected };
}

/**
 * Quotes one CSV cell (RFC 4180). Text that a spreadsheet would run as a formula (starting with =, +, -, @, a tab
 * or a carriage return) gets a leading apostrophe, so a topic like "=HYPERLINK(...)" stays text.
 * @param {unknown} value
 * @param {{text?: boolean}} [options]
 */
export function csvCell(value, { text = true } = {}) {
  if (value === null || value === undefined) return '';
  let s = String(value);
  if (text && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s) || /^\s|\s$/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * A date and time in the reader's own time zone, as a spreadsheet sorts it: "2026-10-26 20:30".
 * @param {string} iso
 * @param {{timeZone?: string}} [options]
 */
export function localStamp(iso, { timeZone } = {}) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).formatToParts(d);
  const get = (t) => (parts.find((p) => p.type === t) || { value: '' }).value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/**
 * One header row and one row per round, newest first, with CRLF line endings and a byte-order mark so a
 * spreadsheet opens accented text correctly. Dates are in the reader's own time zone (the first column) and in UTC
 * (the second), and "Against the limit" uses the log's own words ("Over 7:00 by 0:12").
 * @param {import('./ballot.js').RoundRecord[]} records
 * @param {{id: string, label: string}[]} categories
 * @param {{timeZone?: string}} [options]
 */
export function toCSV(records, categories, { timeZone } = {}) {
  const header = [
    'Date (local)',
    'Started (UTC)',
    'Format',
    'Topic',
    'Prep used (s)',
    'Speech (s)',
    'Overtime (s)',
    'Against the limit',
    'Past limit',
    ...categories.map((c) => c.label),
    'Average',
    'Notes',
    'Demo data',
  ];
  const rows = [header.map((h) => csvCell(h))];
  const sorted = records
    .map((r) => normalizeRound(r))
    .filter(Boolean)
    .sort((a, b) => Date.parse(/** @type {any} */ (b).at) - Date.parse(/** @type {any} */ (a).at));
  for (const r of /** @type {import('./ballot.js').RoundRecord[]} */ (sorted)) {
    const avg = roundAverage(r);
    rows.push([
      csvCell(localStamp(r.at, { timeZone }), { text: false }),
      csvCell(r.at, { text: false }),
      csvCell(r.format.name),
      csvCell(r.topic),
      csvCell(Math.round(r.prepUsedMs / 1000), { text: false }),
      csvCell(Math.round(r.speechMs / 1000), { text: false }),
      csvCell(Math.round(r.overtimeMs / 1000), { text: false }),
      csvCell(speechOutcome(r).text),
      csvCell(r.overLimit ? 'yes' : 'no'),
      ...categories.map((c) => csvCell(r.scores[c.id] ?? '', { text: false })),
      csvCell(avg === null ? '' : avg.toFixed(2), { text: false }),
      csvCell(r.notes),
      csvCell(r.demo ? 'yes' : 'no'),
    ]);
  }
  return `\uFEFF${rows.map((cells) => cells.join(',')).join('\r\n')}\r\n`;
}

/**
 * A file name for an export, from the reader's own date: prepdraw-log-2026-10-26.json
 * @param {'json' | 'csv'} kind
 * @param {Date} [date]
 * @param {{timeZone?: string}} [options]
 */
export function exportFileName(kind, date = new Date(), { timeZone } = {}) {
  const d = localStamp(date.toISOString(), { timeZone }).slice(0, 10) || date.toISOString().slice(0, 10);
  return `prepdraw-log-${d}.${kind}`;
}
