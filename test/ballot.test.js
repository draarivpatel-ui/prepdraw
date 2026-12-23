import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyBallot, makeRoundRecord, newRoundId, normalizeRound, roundAverage, setNotes, setScore, summarize, trend, NOTES_MAX } from '../src/engine/ballot.js';
import { csvCell, exportFileName, fromJSON, localStamp, toCSV, toJSON } from '../src/engine/export.js';
import { getPreset, customPreset } from '../src/engine/formats.js';
import { seededRandom } from '../src/engine/bank.js';
import { loadFormats } from './helpers/formats.js';

const formats = loadFormats();
const cats = formats.ballot.categories;
const scale = formats.ballot.scale;

/** An invented demo round. */
function demoRound(i, { speechMs = 400_000, scores = {}, preset = getPreset(formats, 'uil-informative') } = {}) {
  let ballot = emptyBallot(cats);
  for (const [k, v] of Object.entries(scores)) ballot = setScore(ballot, k, v, scale);
  return makeRoundRecord({
    id: `demo${i}`,
    at: Date.UTC(2026, 9, 1 + i, 18, 0, 0),
    preset,
    topic: `Invented practice question number ${i}?`,
    drawn: [`Invented practice question number ${i}?`, 'Another invented question?'],
    prepUsedMs: 1_790_000,
    speechMs,
    ballot,
    demo: true,
  });
}

test('an empty ballot has every category unscored', () => {
  const b = emptyBallot(cats);
  assert.equal(Object.keys(b.scores).length, 7);
  assert.ok(Object.values(b.scores).every((v) => v === null));
  assert.deepEqual(summarize(b), { scored: 0, of: 7, total: 0, average: null });
});

test('scores are whole numbers from 1 to 5, or cleared', () => {
  let b = emptyBallot(cats);
  b = setScore(b, 'analysis', 4, scale);
  b = setScore(b, 'body', 3, scale);
  assert.deepEqual(summarize(b), { scored: 2, of: 7, total: 7, average: 3.5 });
  b = setScore(b, 'body', null, scale);
  assert.equal(summarize(b).scored, 1);
  assert.throws(() => setScore(b, 'analysis', 6, scale), RangeError);
  assert.throws(() => setScore(b, 'analysis', 2.5, scale), RangeError);
  assert.throws(() => setScore(b, 'charisma', 3, scale), RangeError);
});

test('notes are kept up to their limit', () => {
  const b = setNotes(emptyBallot(cats), 'x'.repeat(NOTES_MAX + 50));
  assert.equal(b.notes.length, NOTES_MAX);
});

test('a round record keeps the format numbers and flags overtime past the grace period', () => {
  const nsda = getPreset(formats, 'nsda-usx');
  const inGrace = demoRound(1, { speechMs: 445_000, preset: nsda });
  assert.equal(inGrace.overtimeMs, 25_000);
  assert.equal(inGrace.overLimit, false, 'inside the 30-second grace period');
  const past = demoRound(2, { speechMs: 455_000, preset: nsda });
  assert.equal(past.overLimit, true);
  const uil = demoRound(3, { speechMs: 421_000 });
  assert.equal(uil.overLimit, true, 'UIL has no grace period');
  assert.equal(uil.format.graceSeconds, 0);
  assert.deepEqual(uil.drawn, ['Another invented question?'], 'the chosen topic is not repeated in drawn');
  assert.equal(uil.demo, true);
});

test('makeRoundRecord refuses a round it cannot save', () => {
  assert.throws(() => makeRoundRecord({ id: 'x', at: 'not a date', preset: customPreset(formats, {}), topic: 'Q?', prepUsedMs: 1, speechMs: 1, ballot: emptyBallot(cats) }), TypeError);
  assert.throws(() => makeRoundRecord({ id: 'x', at: Date.now(), preset: customPreset(formats, {}), topic: '  ', prepUsedMs: 1, speechMs: 1, ballot: emptyBallot(cats) }), TypeError);
});

test('normalizeRound drops damaged records instead of crashing', () => {
  const good = demoRound(4, { scores: { analysis: 5 } });
  assert.deepEqual(normalizeRound(JSON.parse(JSON.stringify(good))), good);
  assert.equal(normalizeRound(null), null);
  assert.equal(normalizeRound({ ...good, v: 2 }), null);
  assert.equal(normalizeRound({ ...good, id: '../../etc' }), null);
  assert.equal(normalizeRound({ ...good, scores: { analysis: 9 } }), null);
  assert.equal(normalizeRound({ ...good, speechMs: -1 }), null);
  assert.equal(normalizeRound({ ...good, format: { ...good.format, draw: 0 } }), null);
  assert.equal(normalizeRound({ ...good, scores: [] }), null);
});

test('round ids are random and safe', () => {
  const r = seededRandom(5);
  const a = newRoundId(r);
  const b = newRoundId(r);
  assert.match(a, /^r[a-z0-9]{12}$/);
  assert.notEqual(a, b);
});

test('the trend covers the last ten rounds, oldest first, with a direction', () => {
  const rounds = [];
  for (let i = 0; i < 14; i += 1) rounds.push(demoRound(i, { scores: { analysis: i < 7 ? 2 : 4, body: i < 7 ? 2 : 5 } }));
  const t = trend(rounds.reverse());
  assert.equal(t.points.length, 10);
  assert.equal(t.points[0].id, 'demo4');
  assert.equal(t.points.at(-1).id, 'demo13');
  assert.equal(t.direction, 'up');
  assert.equal(trend([demoRound(1)]).direction, null);
  assert.equal(roundAverage(demoRound(2, { scores: { analysis: 3, body: 4 } })), 3.5);
});

test('the JSON export round-trips every record exactly', () => {
  const rounds = [demoRound(1, { scores: { analysis: 3 } }), demoRound(2, { scores: { vocal: 5 } })];
  rounds[1].notes = 'Notes with "quotes", commas, and a\nnew line.';
  const text = toJSON(rounds, { exportedAt: '2026-10-27T05:00:00.000Z', appVersion: '0.1.0' });
  const parsed = JSON.parse(text);
  assert.equal(parsed.app, 'Prepdraw');
  assert.equal(parsed.exportedAt, '2026-10-27T05:00:00.000Z');
  const back = fromJSON(text);
  assert.equal(back.rejected, 0);
  assert.deepEqual(back.rounds, rounds);
});

test('fromJSON refuses a file that is not a Prepdraw export and counts bad rounds', () => {
  assert.throws(() => fromJSON('not json'), /not valid JSON/);
  assert.throws(() => fromJSON('{"app":"Other"}'), /not a Prepdraw export/);
  const text = JSON.stringify({ app: 'Prepdraw', schema: 1, rounds: [demoRound(1), { v: 1, id: 'bad' }] });
  assert.equal(fromJSON(text).rejected, 1);
});

test('the CSV export has a header, one row per round, newest first, and escapes text', () => {
  const a = demoRound(1, { scores: { analysis: 4, body: 3 } });
  const b = demoRound(2);
  b.notes = 'Said "however" a lot, then\nrushed the end';
  const csv = toCSV([a, b], cats, { timeZone: 'America/Chicago' });
  assert.ok(csv.startsWith('\uFEFF'));
  const lines = csv.slice(1).split('\r\n');
  assert.equal(lines[0], 'Date (local),Started (UTC),Format,Topic,Prep used (s),Speech (s),Overtime (s),Against the limit,Past limit,Analysis and Content,Introduction,Body,Conclusion,Language Style,Vocal Delivery,Physical Delivery,Average,Notes,Demo data');
  assert.ok(lines[1].startsWith('2026-10-03 13:00,2026-10-03T18:00:00.000Z,UIL Informative Speaking,Invented practice question number 2?,1790,400,0,Within 7:00,no'), lines[1]);
  assert.ok(csv.includes('"Said ""however"" a lot, then\nrushed the end"'));
  assert.ok(lines[lines.length - 1] === '', 'ends with a line break');
  assert.ok(csv.includes(',4,,3,,,,,3.50,'), 'scores and the average in their columns');
});

test('CSV cells that a spreadsheet would run as a formula stay text', () => {
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('+1 more'), "'+1 more");
  assert.equal(csvCell('-flat'), "'-flat");
  assert.equal(csvCell('@sum'), "'@sum");
  assert.equal(csvCell(-3, { text: false }), '-3');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(' padded '), '" padded "');
});

test('export file names carry the reader\'s own date, not the UTC date', () => {
  // 03:30 UTC on 27 October is the evening of 26 October in Texas.
  const at = new Date(Date.UTC(2026, 9, 27, 3, 30));
  assert.equal(exportFileName('csv', at, { timeZone: 'America/Chicago' }), 'prepdraw-log-2026-10-26.csv');
  assert.equal(exportFileName('json', at, { timeZone: 'UTC' }), 'prepdraw-log-2026-10-27.json');
});

test('the CSV dates follow the reader\'s zone and "Against the limit" uses the log\'s words', () => {
  const r = demoRound(1);
  r.at = '2026-10-27T01:30:00.000Z';
  r.speechMs = 432600;
  r.overtimeMs = 12600;
  const row = toCSV([r], cats, { timeZone: 'America/Chicago' }).slice(1).split('\r\n')[1];
  assert.ok(row.startsWith('2026-10-26 20:30,2026-10-27T01:30:00.000Z,'), row);
  assert.ok(row.includes(',1790,432,12,Over 7:00 by 0:12,'), row);

  const subSecond = demoRound(2);
  subSecond.speechMs = 420600;
  subSecond.overtimeMs = 600;
  const subRow = toCSV([subSecond], cats, { timeZone: 'UTC' }).slice(1).split('\r\n')[1];
  assert.ok(subRow.includes(',1790,420,0,Over 7:00 by under a second,'), subRow);
  assert.equal(localStamp('2026-10-27T01:30:00.000Z', { timeZone: 'UTC' }), '2026-10-27 01:30');
  assert.equal(localStamp('nonsense'), '');
});
