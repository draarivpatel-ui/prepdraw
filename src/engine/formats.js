// Formats: the presets (UIL, NSDA, TFA and Custom), the practice cues and the ballot categories, read from
// formats.json. This module only reads and checks that data; it never fetches it. The page gets the data as a
// JavaScript module made by tools/build.js (formats-data.js), because the Content-Security-Policy has
// connect-src 'none', which blocks fetch() and JSON modules alike (see docs/DECISIONS.md, D2).
//
// Every rule carries a status. "verified" means its quote was read in the primary source on the date in `sources`;
// "unverified" means nobody could read a source for it, so the screen must say so; "not-stated" means the source was
// read and says nothing on the point.

import { cuesFrom } from './clock.js';

export const RULE_STATUSES = Object.freeze(['verified', 'unverified', 'not-stated']);
/** Rules a preset needs before a round can run on it. */
export const REQUIRED_RULES = Object.freeze(['draw', 'choose', 'prepSeconds', 'speechMaxSeconds', 'overtime']);
const NUMBER_RULES = Object.freeze(['draw', 'choose', 'prepSeconds', 'speechMaxSeconds']);
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** @param {unknown} url */
function isHttpsUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.username === '' && u.password === '' && u.hostname.includes('.');
  } catch {
    return false;
  }
}

/** @param {unknown} s */
function text(s) {
  return typeof s === 'string' && s.trim() !== '';
}

/**
 * Checks formats data against the schema. Returns every problem found, so a bad edit is fixed in one pass.
 * @param {any} data
 * @returns {{ok: boolean, errors: string[]}}
 */
export function validateFormats(data) {
  /** @type {string[]} */
  const errors = [];
  const err = (msg) => errors.push(msg);
  if (!data || typeof data !== 'object') return { ok: false, errors: ['formats data must be an object'] };
  if (data.schema !== 1) err('schema must be 1');
  if (typeof data.updated !== 'string' || !ISO_DATE.test(data.updated)) err('updated must be a YYYY-MM-DD date');
  for (const key of ['notice', 'unverifiedText', 'localText']) if (!text(data[key])) err(`${key} must be text`);

  const sources = data.sources && typeof data.sources === 'object' ? data.sources : null;
  if (!sources) err('sources must be an object');
  else {
    for (const [id, s] of Object.entries(sources)) {
      if (!ID.test(id)) err(`source id ${id} must be lower-case words joined by hyphens`);
      if (!s || typeof s !== 'object') {
        err(`source ${id} must be an object`);
        continue;
      }
      if (!text(s.title)) err(`source ${id} needs a title`);
      if (!text(s.publisher)) err(`source ${id} needs a publisher`);
      if (!text(s.label) || s.label.length > 40) err(`source ${id} needs a short label of at most 40 characters for links`);
      if (!isHttpsUrl(s.url)) err(`source ${id} needs an https url`);
      if (s.landing !== undefined && !isHttpsUrl(s.landing)) err(`source ${id} landing must be an https url`);
      if (!text(s.version)) err(`source ${id} needs a version (say "Undated web page" when it has none)`);
      if (s.read !== null && !(typeof s.read === 'string' && ISO_TIME.test(s.read))) {
        err(`source ${id} read must be null or a UTC time like 2026-10-27T04:01:15Z`);
      }
      if (s.checked !== undefined && !(typeof s.checked === 'string' && ISO_TIME.test(s.checked))) {
        err(`source ${id} checked must be a UTC time`);
      }
      if (typeof s.read === 'string' && typeof data.updated === 'string' && s.read.slice(0, 10) > data.updated) {
        err(`source ${id} was read after the file's updated date`);
      }
    }
  }

  if (!Array.isArray(data.presets) || data.presets.length === 0) err('presets must be a non-empty list');
  const ids = new Set();
  for (const p of Array.isArray(data.presets) ? data.presets : []) {
    const where = `preset ${p && p.id}`;
    if (!p || typeof p !== 'object') {
      err('each preset must be an object');
      continue;
    }
    if (typeof p.id !== 'string' || !ID.test(p.id)) err(`${where}: id must be lower-case words joined by hyphens`);
    if (p.id === 'custom') err('the id "custom" is reserved for the Custom preset');
    if (ids.has(p.id)) err(`${where}: id is used twice`);
    ids.add(p.id);
    for (const key of ['name', 'league', 'event', 'section']) if (!text(p[key])) err(`${where}: ${key} must be text`);
    if (!['informative', 'persuasive'].includes(p.ballotVariant)) err(`${where}: ballotVariant must be informative or persuasive`);
    if (!sources || !Object.hasOwn(sources, p.source)) err(`${where}: source ${p.source} is not in sources`);
    if (!['verified', 'unverified'].includes(p.status)) err(`${where}: status must be verified or unverified`);
    const rules = p.rules && typeof p.rules === 'object' ? p.rules : null;
    if (!rules) {
      err(`${where}: rules must be an object`);
      continue;
    }
    let allRequiredVerified = true;
    for (const name of REQUIRED_RULES) {
      if (!Object.hasOwn(rules, name)) {
        err(`${where}: rule ${name} is missing (write it with status "unverified" if no source could be read)`);
        allRequiredVerified = false;
      }
    }
    for (const [name, r] of Object.entries(rules)) {
      const rw = `${where}, rule ${name}`;
      if (!r || typeof r !== 'object') {
        err(`${rw}: must be an object`);
        continue;
      }
      if (!RULE_STATUSES.includes(r.status)) err(`${rw}: status must be one of ${RULE_STATUSES.join(', ')}`);
      const srcId = r.source === undefined ? p.source : r.source;
      const src = sources && Object.hasOwn(sources, srcId) ? sources[srcId] : null;
      if (!src) err(`${rw}: source ${srcId} is not in sources`);
      if (r.status === 'verified') {
        if (!text(r.quote)) err(`${rw}: a verified rule needs the exact sentence from the source in quote`);
        if (src && src.read === null) err(`${rw}: verified, but its source has no read date`);
      } else if (r.quote !== null && r.quote !== undefined) {
        err(`${rw}: only a verified rule may carry a quote`);
      }
      if (REQUIRED_RULES.includes(name) && r.status !== 'verified') allRequiredVerified = false;
      if (NUMBER_RULES.includes(name)) {
        if (r.value !== null && !(Number.isInteger(r.value) && r.value > 0)) err(`${rw}: value must be a whole number above 0 or null`);
        if (r.status === 'verified' && r.value === null) err(`${rw}: a verified rule needs a value`);
      } else if (name === 'overtime') {
        const v = r.value;
        if (v !== null) {
          if (!v || !['finish-sentence', 'grace'].includes(v.mode)) err(`${rw}: mode must be finish-sentence or grace`);
          else if (!(Number.isInteger(v.graceSeconds) && v.graceSeconds >= 0 && v.graceSeconds <= 120)) err(`${rw}: graceSeconds must be 0 to 120`);
          else if (v.mode === 'grace' && v.graceSeconds === 0) err(`${rw}: a grace rule needs graceSeconds above 0`);
          else if (v.mode === 'finish-sentence' && v.graceSeconds !== 0) err(`${rw}: finish-sentence has no grace seconds`);
        }
        if (!text(r.text)) err(`${rw}: needs text`);
      } else if (!text(r.text)) {
        err(`${rw}: needs text`);
      }
    }
    if (rules.choose && rules.draw && Number.isInteger(rules.choose.value) && Number.isInteger(rules.draw.value) && rules.choose.value > rules.draw.value) {
      err(`${where}: cannot choose more topics than are drawn`);
    }
    if (p.status === 'verified' && !allRequiredVerified) err(`${where}: status is verified but a required rule is not`);
    if (p.status === 'unverified' && allRequiredVerified) err(`${where}: every required rule is verified, so status should be verified`);
  }

  const c = data.custom;
  if (!c || c.id !== 'custom' || !text(c.name) || !text(c.text)) err('custom must have id "custom", a name and text');
  else {
    for (const key of [...NUMBER_RULES, 'graceSeconds']) {
      const lim = c.limits && c.limits[key];
      const v = c.defaults && c.defaults[key];
      if (!Array.isArray(lim) || lim.length !== 2 || !Number.isInteger(lim[0]) || !Number.isInteger(lim[1]) || lim[0] > lim[1]) {
        err(`custom.limits.${key} must be [min, max]`);
      } else if (!Number.isInteger(v) || v < lim[0] || v > lim[1]) err(`custom.defaults.${key} must be within its limits`);
    }
  }

  const pr = data.practice;
  if (!pr || !text(pr.label)) err('practice needs a label');
  else {
    if (!pr.decision || !Number.isInteger(pr.decision.seconds) || pr.decision.seconds < 5 || !text(pr.decision.text)) err('practice.decision needs seconds and text');
    if (!Number.isInteger(pr.prepReferenceSeconds) || pr.prepReferenceSeconds <= 0) err('practice.prepReferenceSeconds must be a whole number');
    if (!Array.isArray(pr.prepCues)) err('practice.prepCues must be a list');
    else {
      try {
        cuesFrom(pr.prepCues, pr.prepReferenceSeconds * 1000);
      } catch (e) {
        err(`practice.prepCues: ${/** @type {Error} */ (e).message}`);
      }
      for (const cue of pr.prepCues) if (cue && cue.atSeconds >= pr.prepReferenceSeconds) err(`practice cue ${cue.id} is at or past the end of prep`);
    }
    const ss = pr.speechSignals;
    if (!ss || !text(ss.label) || !Array.isArray(ss.remainingSeconds) || !ss.remainingSeconds.every((n) => Number.isInteger(n) && n >= 0)) {
      err('practice.speechSignals needs a label and remainingSeconds');
    }
  }

  const b = data.ballot;
  if (!b || !b.scale || !Number.isInteger(b.scale.min) || !Number.isInteger(b.scale.max) || b.scale.min >= b.scale.max) err('ballot.scale must be {min, max}');
  if (b) {
    if (!text(b.scaleNote)) err('ballot.scaleNote must be text');
    if (!['verified', 'unverified'].includes(b.status)) err('ballot.status must be verified or unverified');
    for (const v of ['informative', 'persuasive']) {
      if (!b.sources || !sources || !Object.hasOwn(sources, b.sources[v])) err(`ballot.sources.${v} is not in sources`);
    }
    if (!Array.isArray(b.categories) || b.categories.length === 0) err('ballot.categories must be a non-empty list');
    const catIds = new Set();
    for (const cat of Array.isArray(b.categories) ? b.categories : []) {
      if (!cat || !ID.test(cat.id) || catIds.has(cat.id)) err(`ballot category ${cat && cat.id} needs a unique id`);
      catIds.add(cat && cat.id);
      if (!cat || !text(cat.label) || !text(cat.group)) err(`ballot category ${cat && cat.id} needs a label and group`);
      for (const v of ['informative', 'persuasive']) {
        const qs = cat && cat.questions && cat.questions[v];
        if (!Array.isArray(qs) || qs.length === 0 || !qs.every(text)) err(`ballot category ${cat && cat.id} needs ${v} questions`);
      }
    }
  }

  if (!Array.isArray(data.topicSources)) err('topicSources must be a list');
  for (const t of Array.isArray(data.topicSources) ? data.topicSources : []) {
    if (!t || !text(t.title) || !isHttpsUrl(t.url)) err('each topic source needs a title and an https url');
  }
  return { ok: errors.length === 0, errors };
}

/** Throws when the data is not valid; returns it otherwise. */
export function assertFormats(data) {
  const { ok, errors } = validateFormats(data);
  if (!ok) throw new Error(`formats data is not valid:\n  - ${errors.join('\n  - ')}`);
  return data;
}

/**
 * A preset flattened into the numbers a round needs, or null when the id is unknown.
 * `runnable` is false when a required number is missing (a preset whose source could not be read).
 * @param {any} data
 * @param {string} id
 */
export function getPreset(data, id) {
  const p = data.presets.find((x) => x.id === id);
  if (!p) return null;
  const v = (name) => (p.rules[name] ? p.rules[name].value : null);
  const overtimeRule = v('overtime');
  const numbers = { draw: v('draw'), choose: v('choose'), prepSeconds: v('prepSeconds'), speechMaxSeconds: v('speechMaxSeconds') };
  const runnable = Object.values(numbers).every((n) => Number.isInteger(n) && n > 0) && overtimeRule !== null;
  return {
    id: p.id,
    name: p.name,
    league: p.league,
    kind: 'league',
    status: p.status,
    ballotVariant: p.ballotVariant,
    ...numbers,
    overtimeMode: overtimeRule ? overtimeRule.mode : null,
    graceSeconds: overtimeRule ? overtimeRule.graceSeconds : null,
    runnable,
  };
}

/** Every preset, league ones first, then Custom with its defaults. */
export function listPresets(data) {
  return [...data.presets.map((p) => getPreset(data, p.id)), customPreset(data, {})];
}

/**
 * A Custom preset from the user's numbers, each clamped to the limits in formats.json; missing or bad numbers take
 * the defaults. A grace of 0 seconds means "finish the sentence" behaviour.
 * @param {any} data
 * @param {Partial<{draw: number, choose: number, prepSeconds: number, speechMaxSeconds: number, graceSeconds: number}>} numbers
 */
export function customPreset(data, numbers) {
  const c = data.custom;
  const pick = (key) => {
    const raw = numbers ? numbers[key] : undefined;
    const [lo, hi] = c.limits[key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return c.defaults[key];
    return Math.min(hi, Math.max(lo, Math.round(raw)));
  };
  const draw = pick('draw');
  const graceSeconds = pick('graceSeconds');
  return {
    id: 'custom',
    name: c.name,
    league: null,
    kind: 'custom',
    status: 'custom',
    ballotVariant: 'informative',
    draw,
    choose: Math.min(pick('choose'), draw),
    prepSeconds: pick('prepSeconds'),
    speechMaxSeconds: pick('speechMaxSeconds'),
    overtimeMode: graceSeconds > 0 ? 'grace' : 'finish-sentence',
    graceSeconds,
    runnable: true,
  };
}

/**
 * The prep milestones for a preset's prep length. They are written for 30:00 and scale with the prep time, so a
 * 20:00 custom prep still gets all four, each at the same share of the time (rounded to whole seconds).
 * @param {any} data
 * @param {{prepSeconds: number}} preset
 */
export function prepCuesFor(data, preset, milestones = data.practice.prepCues) {
  const pr = data.practice;
  const scale = preset.prepSeconds / pr.prepReferenceSeconds;
  // Rounding onto either endpoint would drop the milestone when the round starts.
  const specs = milestones.map((c) => ({
    id: c.id, label: c.label, kind: 'prep',
    atSeconds: Math.max(1, Math.min(preset.prepSeconds - 1, Math.round(c.atSeconds * scale))),
  }));
  return cuesFrom(specs, preset.prepSeconds * 1000);
}

/** Words for a speech signal: "6 minutes left", "1 minute left", "30 seconds left", "Time". */
export function signalLabel(remainingSeconds) {
  if (remainingSeconds === 0) return 'Time';
  if (remainingSeconds % 60 === 0) {
    const m = remainingSeconds / 60;
    return `${m} ${m === 1 ? 'minute' : 'minutes'} left`;
  }
  if (remainingSeconds < 60) return `${remainingSeconds} seconds left`;
  const m = Math.floor(remainingSeconds / 60);
  const s = remainingSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')} left`;
}

/**
 * The practice time signals for a preset's speech length, plus the end of the grace period when the preset has
 * one. Signals at or beyond the speech length are left out (a 5:00 speech has no "6 minutes left").
 * @param {any} data
 * @param {{speechMaxSeconds: number, overtimeMode: string|null, graceSeconds: number|null}} preset
 */
export function speechCuesFor(data, preset) {
  const specs = data.practice.speechSignals.remainingSeconds
    .filter((s) => s < preset.speechMaxSeconds)
    .map((s) => ({ id: `signal-${s}`, label: signalLabel(s), kind: 'signal', remainingSeconds: s }));
  if (preset.overtimeMode === 'grace' && preset.graceSeconds) {
    specs.push({ id: 'grace-end', label: 'Grace period over', kind: 'grace', atSeconds: preset.speechMaxSeconds + preset.graceSeconds });
  }
  return cuesFrom(specs, preset.speechMaxSeconds * 1000);
}

/**
 * Where a speech stands against its limit: "within" the limit, in the "grace" window (NSDA and TFA), "sentence"
 * (past the limit under UIL's finish-the-sentence rule, or a custom preset with no grace), or "over".
 * The "sentence" state lasts until the speaker stops; the app cannot know where a sentence ends.
 * @param {{speechMaxSeconds: number, overtimeMode: string|null, graceSeconds: number|null}} preset
 * @param {number} elapsedMs
 * @returns {'within' | 'grace' | 'sentence' | 'over'}
 */
export function speechStanding(preset, elapsedMs) {
  const limit = preset.speechMaxSeconds * 1000;
  if (elapsedMs < limit) return 'within';
  if (preset.overtimeMode === 'grace' && preset.graceSeconds) {
    return elapsedMs < limit + preset.graceSeconds * 1000 ? 'grace' : 'over';
  }
  return 'sentence';
}

/**
 * What the info panel shows for one rule: its words, and either the source line or the unverified warning.
 * @param {any} data
 * @param {string} presetId
 * @param {string} ruleName
 */
export function ruleInfo(data, presetId, ruleName) {
  const p = data.presets.find((x) => x.id === presetId);
  if (!p || !p.rules[ruleName]) return null;
  const r = p.rules[ruleName];
  const src = data.sources[r.source === undefined ? p.source : r.source];
  return {
    status: r.status,
    text: r.text || null,
    value: r.value,
    quote: r.status === 'verified' ? r.quote : null,
    warning: r.status === 'unverified' ? data.unverifiedText : null,
    source: src ? { title: src.title, label: src.label, publisher: src.publisher, url: src.url, version: src.version, read: src.read, section: p.section } : null,
  };
}
