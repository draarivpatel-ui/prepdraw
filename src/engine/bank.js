// The topic bank: turns a pasted list or a .txt file into topics, merges lists without duplicates, and draws cards.
// Pure functions; randomness is injected so a draw can be replayed in a test.

export const LIMITS = Object.freeze({
  /** A topic longer than this is almost certainly a pasted paragraph, not a question. */
  topicChars: 400,
  /** Topics kept from one paste or file. */
  topicsPerImport: 1000,
  /** Topics in the whole bank. */
  bankTopics: 5000,
  /** Largest .txt file read (1 MiB): a season of topics is a few kilobytes. */
  fileBytes: 1024 * 1024,
  /** Tags on one list, and characters in one tag. */
  tags: 8,
  tagChars: 32,
});

export class BankError extends Error {
  /**
   * @param {'too-big' | 'not-text' | 'empty' | 'bad-input' | 'full'} code
   * @param {string} message
   */
  constructor(code, message) {
    super(message);
    this.name = 'BankError';
    this.code = code;
  }
}

// Zero-width characters and other invisible format characters pasted from web pages and documents.
const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD]/g;
// Control characters except tab (turned into a space below).
const CONTROL = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;
// One or more list markers at the start of a line: "1.", "1)", "(1)", "-", "*", a bullet, or "Q1:".
// Leave years from 1500 to 2099 in the question, even before a period or closing parenthesis.
const MARKER = /^(?:(?:\(?(?!(?:1[5-9]|20)\d{2}[.)])\d+[.)]|[-*\u2022\u25E6\u2023\u2043\u2219]|q\d+[:.)])\s+)+/i;
// Keep the 0.1.4 comparison for saved cards, including the check before clearing fallback storage.
const SAVED_MARKER = /^(?:(?:\(?\d{1,3}[.)]|[-*\u2022\u25E6\u2023\u2043\u2219]|q\d{1,3}[:.)])\s+)+/i;

/**
 * Cleans one line into topic text: invisible characters out, spaces collapsed, leading list markers removed.
 * @param {string} line
 */
export function normalizeTopic(line) {
  return cleanTopic(line, MARKER);
}

/** @param {string} line @param {RegExp} markers */
function cleanTopic(line, markers) {
  if (typeof line !== 'string') throw new BankError('bad-input', 'A topic must be text.');
  let s = line.normalize('NFC').replace(INVISIBLE, '').replace(/\t/g, ' ').replace(CONTROL, '');
  s = s.replace(/\s+/g, ' ').trim();
  s = s.replace(markers, '').trim();
  return s;
}

/**
 * The key two topics share when they are the same question written slightly differently: letter case, spacing,
 * curly or straight quotes and a trailing question mark or full stop do not count as a difference.
 * @param {string} text
 */
export function topicKey(text) {
  return textKey(cleanTopic(text, SAVED_MARKER));
}

/** @param {string} text */
function textKey(text) {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201F]/g, '"')
    .replace(/[\s?.!]+$/u, '')
    .trim();
}

/** FNV-1a, 32 bits: a short stable id from a topic key. Not for security; mergeTopics tells two topics that share one apart. */
function fnv1a(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** @param {string} text */
export function topicId(text) {
  return `t${fnv1a(topicKey(text))}`;
}

/**
 * Cleans a list of tags: lower case, letters, digits and hyphens, at most LIMITS.tags of them, no repeats.
 * @param {unknown} tags
 * @returns {string[]}
 */
export function normalizeTags(tags) {
  if (tags === undefined || tags === null) return [];
  if (!Array.isArray(tags)) throw new BankError('bad-input', 'Tags must be a list.');
  const out = [];
  for (const raw of tags) {
    if (typeof raw !== 'string') continue;
    const tag = raw
      .normalize('NFC')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, '-')
      .replace(/[^\p{L}\p{N}-]/gu, '')
      .slice(0, LIMITS.tagChars);
    if (tag && !out.includes(tag)) out.push(tag);
    if (out.length >= LIMITS.tags) break;
  }
  return out;
}

/**
 * @typedef {object} Topic
 * @property {string} id
 * @property {string} text
 * @property {string[]} tags
 */

/**
 * Parses pasted text or a file's text: one topic per line; blank lines, repeated topics and over-long lines are
 * dropped and counted, so the screen can say what happened ("38 added, 2 repeats skipped").
 * @param {string} text
 * @param {{tags?: string[]}} [options]
 */
export function parseTopics(text, { tags = [] } = {}) {
  if (typeof text !== 'string') throw new BankError('bad-input', 'The topic list must be text.');
  const listTags = normalizeTags(tags);
  /** @type {Topic[]} */
  const topics = [];
  const seen = new Set();
  const dropped = { blank: 0, duplicate: 0, tooLong: 0, overLimit: 0 };
  const lines = text.replace(/^\uFEFF/, '').split(/\r\n|\r|\n|\u2028|\u2029/);
  for (const line of lines) {
    const clean = normalizeTopic(line);
    if (clean === '') {
      dropped.blank += 1;
      continue;
    }
    if (clean.length > LIMITS.topicChars) {
      dropped.tooLong += 1;
      continue;
    }
    const key = topicKey(clean);
    if (key === '') {
      dropped.blank += 1;
      continue;
    }
    if (seen.has(key)) {
      dropped.duplicate += 1;
      continue;
    }
    if (topics.length >= LIMITS.topicsPerImport) {
      dropped.overLimit += 1;
      continue;
    }
    seen.add(key);
    topics.push({ id: topicId(clean), text: clean, tags: [...listTags] });
  }
  return { topics, dropped };
}

/**
 * What the screen says, word for word, when a file was read but not as cleanly as a UTF-8 file would be.
 * `windows-1252`: the file is not UTF-8 and was read as Windows text (the usual cause is a Plain Text save on
 * Windows), so its curly quotes and accents are kept. `damaged`: some bytes could not be read in the file's own
 * encoding and show as the replacement character.
 */
export const FILE_NOTICES = Object.freeze({
  'windows-1252':
    'This file was not saved as UTF-8, so Prepdraw read it as Windows text. Check that quotes, dashes and accented letters look right. If they do not, save the file again as UTF-8 and open it again.',
  damaged:
    'Some characters in this file could not be read, so they show as a question mark in a diamond. Save the file again as UTF-8 and open it again.',
});

const REPLACEMENT = '\uFFFD';

/** Counts the replacement characters in a decoded text, and the other characters outside ASCII. */
function countDecoded(text) {
  let replaced = 0;
  let wide = 0;
  for (const ch of text) {
    if (ch === REPLACEMENT) replaced += 1;
    else if (ch.codePointAt(0) > 0x7f) wide += 1;
  }
  return { replaced, wide };
}

/**
 * @typedef {object} TopicFile
 * @property {string} text the decoded text, ready for parseTopics
 * @property {'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252'} encoding how the file was read
 * @property {{code: 'windows-1252' | 'damaged', message: string} | null} notice what to tell the user, or null
 *   when the file was clean in its own encoding
 * @property {number} replaced replacement characters in `text` that came from unreadable bytes
 */

/**
 * Reads the bytes of a .txt file. Honours a UTF-8 or UTF-16 byte-order mark; a file with no mark is read as strict
 * UTF-8, and when it is not valid UTF-8 it is read as Windows text (windows-1252, which also covers Latin-1), with a
 * notice for the screen. A file that is mostly valid UTF-8 with a few bad bytes stays UTF-8 (so its accents are not
 * turned into two-letter garbage) and gets the `damaged` notice. Refuses files that are too big or are clearly not
 * text (zero bytes, as in a .docx or a PDF).
 * @param {Uint8Array} bytes
 * @returns {TopicFile}
 */
export function readTopicFile(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new BankError('bad-input', 'The file could not be read.');
  if (bytes.length > LIMITS.fileBytes) {
    throw new BankError('too-big', 'That file is larger than 1 MB. Save the topics as a plain .txt file with one topic per line.');
  }
  if (bytes.length === 0) throw new BankError('empty', 'That file is empty.');
  let encoding = 'utf-8';
  let offset = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offset = 3;
  else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = 'utf-16le';
    offset = 2;
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = 'utf-16be';
    offset = 2;
  }
  const hasMark = offset > 0;
  const body = bytes.subarray(offset);
  if (encoding === 'utf-8') {
    const sample = body.subarray(0, 4096);
    let zeros = 0;
    for (const b of sample) if (b === 0) zeros += 1;
    if (zeros > 0) {
      throw new BankError('not-text', 'That file is not plain text. Save the topics as a .txt file with one topic per line and open it again.');
    }
  }
  try {
    const text = new TextDecoder(encoding, { fatal: true }).decode(body);
    return { text, encoding, notice: null, replaced: 0 };
  } catch {
    // Not valid in its encoding; decide below how to read it.
  }
  const loose = new TextDecoder(encoding).decode(body);
  const counts = countDecoded(loose);
  // A byte-order mark is the file's own claim about its encoding, so it is kept. With no mark, a file whose valid
  // non-ASCII characters outnumber its bad bytes is UTF-8 with damage; anything else is Windows text.
  if (hasMark || encoding !== 'utf-8' || counts.wide > counts.replaced) {
    return { text: loose, encoding, notice: { code: 'damaged', message: FILE_NOTICES.damaged }, replaced: counts.replaced };
  }
  const text = new TextDecoder('windows-1252').decode(body);
  return { text, encoding: 'windows-1252', notice: { code: 'windows-1252', message: FILE_NOTICES['windows-1252'] }, replaced: 0 };
}

/**
 * The text of a .txt file, read as readTopicFile reads it. The screen should call readTopicFile instead, so it can
 * show the notice when a file was read as Windows text or had unreadable bytes.
 * @param {Uint8Array} bytes
 */
export function decodeTopicFile(bytes) {
  return readTopicFile(bytes).text;
}

/** `id`, or `id` with the first free number after it when another topic in the bank already has it. */
function freeId(id, used) {
  if (!used.has(id)) return id;
  let n = 2;
  while (used.has(`${id}-${n}`)) n += 1;
  return `${id}-${n}`;
}

/**
 * Adds topics to a bank. A topic already in the bank is not added again; its tags are merged instead. A new topic
 * whose id belongs to a different topic gets an id of its own: the database keeps one topic for each id.
 * @param {Topic[]} bank
 * @param {Topic[]} incoming
 * @param {{importing?: boolean}} [options] Only a new paste or file uses today's list markers.
 */
export function mergeTopics(bank, incoming, { importing = false } = {}) {
  const keyFor = importing ? (text) => textKey(normalizeTopic(text)) : topicKey;
  const byKey = new Map();
  const out = bank.map((t) => ({ ...t, tags: [...t.tags] }));
  const used = new Set();
  // Saved cards can share a key under today's list markers ("1066. What changed?" and "1215. What changed?").
  for (const t of out) {
    const key = keyFor(t.text);
    byKey.set(key, [...(byKey.get(key) || []), t]);
    used.add(t.id);
  }
  let added = 0;
  let duplicate = 0;
  let overLimit = 0;
  for (const t of incoming) {
    const key = keyFor(t.text);
    const existing = byKey.get(key);
    if (existing) {
      duplicate += 1;
      for (const saved of existing) for (const tag of t.tags) if (!saved.tags.includes(tag)) saved.tags.push(tag);
      continue;
    }
    if (out.length >= LIMITS.bankTopics) {
      overLimit += 1;
      continue;
    }
    const copy = { ...t, id: freeId(t.id, used), tags: [...t.tags] };
    out.push(copy);
    byKey.set(key, [copy]);
    used.add(copy.id);
    added += 1;
  }
  return { bank: out, added, duplicate, overLimit };
}

/**
 * Removes one topic by what it says, not by its id: in a bank another tab has changed, the id can belong to a different
 * topic by now. `removed` is the topic as it was in the bank, or null when it is not there.
 * @param {Topic[]} bank
 * @param {string} text
 * @returns {{bank: Topic[], removed: Topic | null}}
 */
export function removeTopic(bank, text) {
  const removed = bank.find((t) => t.text === text) || null;
  return { bank: bank.filter((t) => t !== removed), removed };
}

/**
 * Puts a removed topic back, at its old place when the bank is still that long. The rest of the bank stays as it is
 * now; a topic added again by hand in the meantime is not doubled.
 * @param {Topic[]} bank
 * @param {Topic} topic
 * @param {number} index where it was
 */
export function restoreTopic(bank, topic, index) {
  // A stored pair like "1000. Why?" and "Why?" must survive Undo, even though a new paste would merge them.
  const merged = mergeTopics(bank, [topic]);
  if (merged.overLimit) throw new BankError('full', `Your topic bank is full at ${LIMITS.bankTopics} topics, so that topic could not be put back. Remove one and add it again.`);
  if (merged.added) merged.bank.splice(index, 0, .../** @type {Topic[]} */ ([merged.bank.pop()]));
  return merged.bank;
}

/**
 * A small seeded random number generator (mulberry32) for repeatable draws in tests and demos.
 * @param {number} seed
 * @returns {() => number}
 */
export function seededRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deals `count` different topics. With `tags`, only topics carrying every one of those tags are dealt. Topics whose
 * ids are in `avoid` (recently used) are dealt only when there are not enough others. `short` is true when the
 * bank had fewer matching topics than asked for.
 * @param {Topic[]} bank
 * @param {number} count
 * @param {{random?: () => number, tags?: string[], avoid?: string[]}} [options]
 */
export function drawTopics(bank, count, { random = Math.random, tags = [], avoid = [] } = {}) {
  if (!Number.isInteger(count) || count < 1) throw new BankError('bad-input', 'The number of cards to draw must be a whole number of at least 1.');
  const want = normalizeTags(tags);
  const pool = bank.filter((t) => want.every((tag) => t.tags.includes(tag)));
  const avoidSet = new Set(avoid);
  const fresh = shuffle(pool.filter((t) => !avoidSet.has(t.id)), random);
  const used = shuffle(pool.filter((t) => avoidSet.has(t.id)), random);
  const cards = [...fresh, ...used].slice(0, count);
  return { cards, short: cards.length < count, available: pool.length };
}

/** Fisher-Yates shuffle on a copy. */
function shuffle(items, random) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const r = random();
    if (!(r >= 0 && r < 1)) throw new BankError('bad-input', 'random() must return a number from 0 up to but not including 1.');
    const j = Math.floor(r * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
