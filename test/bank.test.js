import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BankError,
  FILE_NOTICES,
  LIMITS,
  decodeTopicFile,
  drawTopics,
  mergeTopics,
  normalizeTags,
  normalizeTopic,
  parseTopics,
  readTopicFile,
  removeTopic,
  restoreTopic,
  seededRandom,
  topicId,
  topicKey,
} from '../src/engine/bank.js';

test('one topic per line; blank lines are dropped and counted', () => {
  const { topics, dropped } = parseTopics('Should cities ban cars downtown?\n\n   \nWill the new treaty last?\n');
  assert.deepEqual(
    topics.map((t) => t.text),
    ['Should cities ban cars downtown?', 'Will the new treaty last?'],
  );
  assert.equal(dropped.blank, 3);
});

test('Windows, old Mac and Unicode line breaks all split lines', () => {
  const { topics } = parseTopics('One question?\r\nTwo question?\rThree question?\u2028Four question?');
  assert.equal(topics.length, 4);
});

test('repeated topics are dropped even with different case, spacing or end mark', () => {
  const { topics, dropped } = parseTopics('Is the plan working?\nis  the plan WORKING\nIs the plan working.\nIs the plan working?');
  assert.equal(topics.length, 1);
  assert.equal(dropped.duplicate, 3);
});

test('list markers, invisible characters and control characters are cleaned off', () => {
  assert.equal(normalizeTopic('  1. Should towns  build more parks?  '), 'Should towns build more parks?');
  assert.equal(normalizeTopic('2) Second one'), 'Second one');
  assert.equal(normalizeTopic('- Dashed item'), 'Dashed item');
  assert.equal(normalizeTopic('\u2022 Bulleted item'), 'Bulleted item');
  assert.equal(normalizeTopic('Q3: Third one'), 'Third one');
  assert.equal(normalizeTopic('Zero\u200Bwidth\uFEFF text\u0007'), 'Zerowidth text');
  assert.equal(normalizeTopic('2026 will bring what?'), '2026 will bring what?', 'a year is not a list marker');
});

test('consecutive list markers are cleaned in one pass', () => {
  const clean = normalizeTopic('\u0000-\t-\tNested item');
  assert.equal(clean, 'Nested item');
  assert.equal(normalizeTopic(clean), clean);
  assert.deepEqual(parseTopics('- - Nested item').topics.map((t) => t.text), ['Nested item']);
});

test('an over-long line is dropped and counted, not cut', () => {
  const long = 'x'.repeat(LIMITS.topicChars + 1);
  const { topics, dropped } = parseTopics(`${long}\nShort one?`);
  assert.deepEqual(topics.map((t) => t.text), ['Short one?']);
  assert.equal(dropped.tooLong, 1);
});

test('a paste is capped at the per-import limit', () => {
  const lines = Array.from({ length: LIMITS.topicsPerImport + 5 }, (_, i) => `Question number ${i}?`).join('\n');
  const { topics, dropped } = parseTopics(lines);
  assert.equal(topics.length, LIMITS.topicsPerImport);
  assert.equal(dropped.overLimit, 5);
});

test('tags are cleaned and attached to every topic of a list', () => {
  const { topics } = parseTopics('A question?\nB question?', { tags: [' Informative ', 'United States', 'informative', 'x!'] });
  assert.deepEqual(topics[0].tags, ['informative', 'united-states', 'x']);
  assert.deepEqual(normalizeTags(undefined), []);
  assert.throws(() => normalizeTags('informative'), BankError);
  assert.equal(normalizeTags(Array.from({ length: 20 }, (_, i) => `t${i}`)).length, LIMITS.tags);
});

test('ids are stable and shared by duplicates', () => {
  assert.equal(topicId('Is it working?'), topicId('  is it WORKING '));
  assert.notEqual(topicId('Is it working?'), topicId('Is it failing?'));
  assert.match(topicId('x'), /^t[0-9a-f]{8}$/);
  assert.equal(topicKey('\u201CQuoted\u201D question?'), '"quoted" question');
});

test('parseTopics refuses input that is not text', () => {
  assert.throws(() => parseTopics(/** @type {any} */ (42)), BankError);
});

test('a .txt file decodes as UTF-8, with or without a byte-order mark', () => {
  const enc = new TextEncoder();
  assert.equal(decodeTopicFile(enc.encode('Caf\u00E9 question?\n')), 'Caf\u00E9 question?\n');
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('With mark?')]);
  assert.equal(decodeTopicFile(bom), 'With mark?');
});

test('a UTF-16 file (as some editors save) decodes too', () => {
  const text = 'Wide question?';
  const le = new Uint8Array(2 + text.length * 2);
  le[0] = 0xff;
  le[1] = 0xfe;
  for (let i = 0; i < text.length; i += 1) le[2 + i * 2] = text.charCodeAt(i);
  assert.equal(decodeTopicFile(le), text);
  const be = new Uint8Array(2 + text.length * 2);
  be[0] = 0xfe;
  be[1] = 0xff;
  for (let i = 0; i < text.length; i += 1) be[3 + i * 2] = text.charCodeAt(i);
  assert.equal(decodeTopicFile(be), text);
});

// Bytes as Windows (windows-1252) writes them: 0x92 is the right single quote, 0x93 and 0x94 the curly double
// quotes, 0x96 the short dash. These are the bytes from review round 1, blocker B1.
const W1252_APOSTROPHE = Uint8Array.from([0x57, 0x68, 0x61, 0x74, 0x92, 0x73, 0x20, 0x6e, 0x65, 0x78, 0x74, 0x3f]);
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
const W1252_QUOTES = Uint8Array.from([
  ...ascii('What'), 0x92, ...ascii('s next for the '), 0x93, ...ascii('Fed'), 0x94, ...ascii('?\r\n'),
  ...ascii('Is NATO '), 0x96, ...ascii(' still relevant?\r\n'),
  ...ascii('Caf'), 0xe9, ...ascii(' culture '), 0x80, ...ascii('5 coffee?'),
]);

test('a Windows text file keeps its curly apostrophe and says how it was read (review B1)', () => {
  assert.deepEqual(parseTopics(decodeTopicFile(W1252_APOSTROPHE)).topics.map((t) => t.text), ['What\u2019s next?']);
  const r = readTopicFile(W1252_APOSTROPHE);
  assert.equal(r.text, 'What\u2019s next?');
  assert.equal(r.encoding, 'windows-1252');
  assert.equal(r.replaced, 0);
  assert.deepEqual(r.notice, { code: 'windows-1252', message: FILE_NOTICES['windows-1252'] });
  assert.ok(!r.text.includes('\uFFFD'));
});

test('a Windows text file keeps curly double quotes, the short dash, accents and the euro sign', () => {
  const r = readTopicFile(W1252_QUOTES);
  assert.equal(r.encoding, 'windows-1252');
  assert.equal(r.notice?.code, 'windows-1252');
  assert.deepEqual(parseTopics(r.text).topics.map((t) => t.text), [
    'What\u2019s next for the \u201CFed\u201D?',
    'Is NATO \u2013 still relevant?',
    'Caf\u00E9 culture \u20AC5 coffee?',
  ]);
  assert.ok(!r.text.includes('\uFFFD'));
});

test('the notices name the problem and the recovery in plain words', () => {
  for (const message of Object.values(FILE_NOTICES)) {
    assert.match(message, /save the file again as UTF-8 and open it again/i);
    assert.doesNotMatch(message, /[\u2013\u2014:]/, 'no dashes or colons in UI copy');
  }
  assert.match(FILE_NOTICES['windows-1252'], /Windows text/);
});

test('a clean UTF-8 file, with or without a byte-order mark, gets no notice', () => {
  const enc = new TextEncoder();
  const plain = readTopicFile(enc.encode('What\u2019s next for the \u201CFed\u201D?\n'));
  assert.deepEqual(plain, { text: 'What\u2019s next for the \u201CFed\u201D?\n', encoding: 'utf-8', notice: null, replaced: 0 });
  const marked = readTopicFile(new Uint8Array([0xef, 0xbb, 0xbf, ...enc.encode('Caf\u00E9?')]));
  assert.deepEqual(marked, { text: 'Caf\u00E9?', encoding: 'utf-8', notice: null, replaced: 0 });
  assert.equal(readTopicFile(enc.encode('Plain ASCII?')).notice, null);
});

test('a mostly UTF-8 file with one bad byte stays UTF-8 and is flagged as damaged, not turned into garbage', () => {
  const enc = new TextEncoder();
  const bytes = Uint8Array.from([...enc.encode('Caf\u00E9 na\u00EFve r\u00E9sum\u00E9 '), 0x92, ...enc.encode('s?')]);
  const r = readTopicFile(bytes);
  assert.equal(r.encoding, 'utf-8');
  assert.equal(r.text, 'Caf\u00E9 na\u00EFve r\u00E9sum\u00E9 \uFFFDs?');
  assert.equal(r.replaced, 1);
  assert.deepEqual(r.notice, { code: 'damaged', message: FILE_NOTICES.damaged });
});

test('a file with a UTF-8 mark and a bad byte keeps its own encoding and is flagged as damaged', () => {
  const r = readTopicFile(Uint8Array.from([0xef, 0xbb, 0xbf, ...W1252_APOSTROPHE]));
  assert.equal(r.encoding, 'utf-8');
  assert.equal(r.text, 'What\uFFFDs next?');
  assert.equal(r.replaced, 1);
  assert.equal(r.notice?.code, 'damaged');
});

test('a UTF-16 file with a broken character is flagged as damaged', () => {
  // UTF-16LE mark, "A?", then a lone high surrogate (0xD800) and "B".
  const r = readTopicFile(Uint8Array.from([0xff, 0xfe, 0x41, 0x00, 0x3f, 0x00, 0x00, 0xd8, 0x42, 0x00]));
  assert.equal(r.encoding, 'utf-16le');
  assert.equal(r.text, 'A?\uFFFDB');
  assert.equal(r.notice?.code, 'damaged');
  assert.equal(readTopicFile(Uint8Array.from([0xff, 0xfe, 0x41, 0x00])).notice, null);
});

test('a file that is too big, empty or not text is refused with a clear reason', () => {
  assert.throws(() => decodeTopicFile(new Uint8Array(LIMITS.fileBytes + 1)), (e) => e instanceof BankError && e.code === 'too-big' && /1 MB/.test(e.message));
  assert.throws(() => decodeTopicFile(new Uint8Array(0)), (e) => e instanceof BankError && e.code === 'empty');
  const docx = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x08, 0x00]);
  assert.throws(() => decodeTopicFile(docx), (e) => e instanceof BankError && e.code === 'not-text' && /\.txt/.test(e.message));
  assert.throws(() => decodeTopicFile(/** @type {any} */ ('text')), BankError);
});

test('merging skips topics already in the bank and merges their tags', () => {
  const a = parseTopics('First?\nSecond?', { tags: ['informative'] }).topics;
  const b = parseTopics('second\nThird?', { tags: ['persuasive'] }).topics;
  const { bank, added, duplicate } = mergeTopics(a, b);
  assert.equal(added, 1);
  assert.equal(duplicate, 1);
  assert.deepEqual(bank.map((t) => t.text), ['First?', 'Second?', 'Third?']);
  assert.deepEqual(bank[1].tags, ['informative', 'persuasive']);
  assert.deepEqual(a[1].tags, ['informative'], 'the original bank is not changed');
});

// Two pairs of ordinary questions whose keys share a 32-bit id, found by trying 288,000 made-up ones.
const SAME_ID = [
  ['Should the Federal Reserve change vaccine research for veterans?', 'Can Brazil review visa limits during the recession?'],
  ['Will the European Union protect space launches next year?', 'How can Texas fund court fees with new partners?'],
];

test('two different topics never share an id in the bank, and topics saved before keep theirs', () => {
  for (const [one, two] of SAME_ID) {
    assert.equal(topicId(one), topicId(two), 'the pair still collides');
    const { topics } = parseTopics(`${one}\n${two}\nThird?`);
    const together = mergeTopics([], topics);
    assert.equal(together.added, 3);
    assert.equal(new Set(together.bank.map((t) => t.id)).size, 3, 'pasted in one list');
    const saved = parseTopics(one).topics;
    const later = mergeTopics(saved, parseTopics(two).topics).bank;
    assert.equal(later[0].id, saved[0].id, 'the saved topic keeps its id');
    assert.deepEqual(removeTopic(later, two), { bank: later.slice(0, 1), removed: later[1] }, 'removing one leaves the other');
    assert.deepEqual(removeTopic(parseTopics(two).topics, one).removed, null, 'its id on another topic does not count');
    // Added again, both are known, and nothing changes.
    assert.deepEqual(mergeTopics(later, topics.slice(0, 2)), { bank: later, added: 0, duplicate: 2, overLimit: 0 });
  }
});

test('removeTopic takes one topic out by what it says', () => {
  const { topics } = parseTopics('One?\nTwo?');
  assert.deepEqual(removeTopic(topics, 'One?'), { bank: [topics[1]], removed: topics[0] });
  assert.deepEqual(removeTopic(topics, 'one'), { bank: topics, removed: null });
  assert.deepEqual(removeTopic(topics, 'Three?'), { bank: topics, removed: null });
});

test('restoreTopic puts one topic back where it was and keeps everything added since', () => {
  const { topics } = parseTopics('One?\nTwo?\nThree?', { tags: ['old'] });
  const since = mergeTopics(removeTopic(topics, 'Two?').bank, parseTopics('Four?').topics).bank;
  assert.deepEqual(restoreTopic(since, topics[1], 1).map((t) => t.text), ['One?', 'Two?', 'Three?', 'Four?']);
  assert.deepEqual(restoreTopic(since.slice(0, 1), topics[2], 2).map((t) => t.text), ['One?', 'Three?'], 'a shorter bank takes it at the end');
  const typedAgain = mergeTopics(since, parseTopics('two').topics).bank;
  const back = restoreTopic(typedAgain, topics[1], 1);
  assert.deepEqual(back.map((t) => t.text), ['One?', 'Three?', 'Four?', 'two'], 'added again by hand, it is not doubled');
  assert.deepEqual(back[3].tags, ['old']);
  const full = Array.from({ length: LIMITS.bankTopics }, (_, i) => ({ id: `x${i}`, text: `Full ${i}?`, tags: [] }));
  assert.throws(() => restoreTopic(full, topics[1], 1), (e) => e instanceof BankError && e.code === 'full');
});

test('a draw deals distinct topics and is repeatable with a seed', () => {
  const { topics } = parseTopics(Array.from({ length: 20 }, (_, i) => `Topic ${i}?`).join('\n'));
  const first = drawTopics(topics, 5, { random: seededRandom(42) });
  const again = drawTopics(topics, 5, { random: seededRandom(42) });
  assert.deepEqual(first.cards.map((c) => c.id), again.cards.map((c) => c.id));
  assert.equal(new Set(first.cards.map((c) => c.id)).size, 5);
  assert.equal(first.short, false);
});

test('a draw filters by tags and says when the bank is short', () => {
  const inf = parseTopics('I1?\nI2?', { tags: ['informative'] }).topics;
  const per = parseTopics('P1?\nP2?\nP3?', { tags: ['persuasive'] }).topics;
  const bank = mergeTopics(inf, per).bank;
  const r = drawTopics(bank, 3, { tags: ['informative'], random: seededRandom(1) });
  assert.equal(r.cards.length, 2);
  assert.equal(r.short, true);
  assert.ok(r.cards.every((c) => c.tags.includes('informative')));
});

test('recently used topics are dealt only when nothing else is left', () => {
  const { topics } = parseTopics('A?\nB?\nC?\nD?');
  const avoid = [topics[0].id, topics[1].id];
  const r = drawTopics(topics, 2, { avoid, random: seededRandom(3) });
  assert.deepEqual(new Set(r.cards.map((c) => c.text)), new Set(['C?', 'D?']));
  const r2 = drawTopics(topics, 3, { avoid, random: seededRandom(3) });
  assert.equal(r2.cards.length, 3);
});

test('every topic can come up: a seeded draw is spread across the bank', () => {
  const { topics } = parseTopics(Array.from({ length: 10 }, (_, i) => `Even ${i}?`).join('\n'));
  const random = seededRandom(2026);
  const counts = new Map();
  for (let i = 0; i < 2000; i += 1) for (const c of drawTopics(topics, 3, { random }).cards) counts.set(c.id, (counts.get(c.id) || 0) + 1);
  assert.equal(counts.size, 10);
  for (const n of counts.values()) assert.ok(n > 450 && n < 750, `count ${n} is far from the expected 600`);
});

test('a bad draw request is refused', () => {
  assert.throws(() => drawTopics([], 0), BankError);
  assert.throws(() => drawTopics(parseTopics('A?\nB?').topics, 1, { random: () => 1 }), BankError);
});

test('long list numbers are markers but numbers in the question stay', () => {
  const { topics, dropped } = parseTopics([
    '999. Same question?', '1000. Same question?', '(123456789) Same question?', 'Q10000: Same question?',
    '2024 was a turning point?', '1000 days of war: what changed?',
  ].join('\n'));
  assert.deepEqual(topics.map((t) => t.text), ['Same question?', '2024 was a turning point?', '1000 days of war: what changed?']);
  assert.equal(dropped.duplicate, 3);
});

test('pasting an older numbered list again tags every saved card it matches and adds none', () => {
  const pair = [
    { id: 'a', text: '1066. What changed?', tags: ['early'] },
    { id: 'b', text: '1215. What changed?', tags: ['late'] },
  ];
  const { topics } = parseTopics('1066. What changed?\n1215. What changed?', { tags: ['new'] });
  const { bank, added } = mergeTopics(pair, topics, { importing: true });
  assert.equal(added, 0);
  assert.deepEqual(bank, [{ ...pair[0], tags: ['early', 'new'] }, { ...pair[1], tags: ['late', 'new'] }]);
});

test('Remove and Undo keep both stored cards when a long marker now gives them the same key', () => {
  const pair = [
    { id: 'first', text: 'Same issue?', tags: ['first'] },
    { id: 'second', text: '1000. Same issue?', tags: ['second'] },
  ];
  for (const [index, card] of pair.entries()) {
    const { bank, removed } = removeTopic(pair, card.text);
    assert.deepEqual(removed, card);
    assert.deepEqual(bank, [pair[1 - index]]);
    assert.deepEqual(removeTopic(bank, card.text), { bank, removed: null }, 'a stale second click leaves the other card alone');
    assert.deepEqual(restoreTopic(bank, removed, index), pair);
    assert.deepEqual(restoreTopic(pair, removed, index), pair);
  }
});

test('years at the start of questions survive periods and closing parentheses', () => {
  for (const year of [1500, 1776, 1865, 1900, 2024, 2099]) {
    for (const mark of ['.', ')']) {
      const question = `${year}${mark} What changed?`;
      assert.equal(normalizeTopic(question), question);
      assert.equal(normalizeTopic(`12345. ${question}`), question);
    }
  }
  for (const n of [1499, 2100, 19000]) assert.equal(normalizeTopic(`${n}. What changed?`), 'What changed?');
});
