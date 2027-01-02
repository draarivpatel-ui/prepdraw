// The practice room: one page, four views (round, topics, log, settings) chosen by the address hash, and the round
// itself as four stages (draw, prep, speak, score). The round lives in src/ui/round.js as plain data and is saved on
// every change (store.current), so a refresh in the middle of prep or a speech brings the round back where it was.
// Every screen is in site/app/index.html; this file fills, shows and hides them, and never builds markup from text.

import formats from '../engine/formats-data.js';
import { takeCues, view } from '../engine/clock.js';
import { customPreset, getPreset, listPresets, prepCuesFor, ruleInfo, speechStanding } from '../engine/formats.js';
import { BankError, LIMITS, drawTopics, mergeTopics, normalizeTags, parseTopics, readTopicFile, removeTopic, restoreTopic, topicId, topicKey } from '../engine/bank.js';
import { newRoundId, roundAverage, setNotes, setScore, trend } from '../engine/ballot.js';
import { MESSAGES, PREFIX, openStore } from '../engine/store.js';
import { exportFileName, toCSV, toJSON } from '../engine/export.js';
import { STARTER, starterTags } from '../engine/starter.js';
import { makeAnnouncer } from './announcer.js';
import * as offline from './offline.js';
import { checkMicrophone, extensionFor, micProblem, recordingProblem, startRecording } from './recorder.js';
import { runTicker } from './ticker.js';
import { makeTimeSource } from './timesource.js';
import * as R from './round.js';
import * as T from './text.js';
import { byId, el, focusAfterUndo, nextFrame, reducedMotion, typingInto } from './dom.js';
import * as motion from './motion.js';
import * as sound from './sound.js';

const { OFFLINE_TEXT, forget, keepOffline, checkOffline = keepOffline } = offline;

const CLOCK_BACK_KEY = `${PREFIX}clock-back`;

/** The steps by which the computer clock was set back in this tab and not yet put right (docs/DECISIONS.md D17). */
function readClockBackSteps() {
  try {
    const steps = JSON.parse(sessionStorage.getItem(CLOCK_BACK_KEY));
    return Array.isArray(steps) ? steps : [];
  } catch {
    return [];
  }
}

const clock = makeTimeSource({
  initialBackStepsMs: readClockBackSteps(),
  onWallChange: () => {
    try {
      if (clock.backStepsMs.length) sessionStorage.setItem(CLOCK_BACK_KEY, JSON.stringify(clock.backStepsMs));
      else sessionStorage.removeItem(CLOCK_BACK_KEY);
    } catch {
      // Without session storage the page itself is still right, only a reload forgets the step.
    }
    if (app.round) saveRound();
  },
});
const now = () => clock.now();

const VIEWS = ['round', 'topics', 'log', 'settings'];
const RULE_NAMES = {
  division: 'Division',
  draw: 'Cards drawn',
  choose: 'Topics chosen',
  prepSeconds: 'Prep time',
  speechMaxSeconds: 'Speech limit',
  overtime: 'Overtime',
  notes: 'Notes while speaking',
  prepDevices: 'Devices in prep',
  timeSignals: 'Time signals',
};
// A cue noticed more than 90 seconds after its moment (a refresh, a long sleep) is marked done silently; a cue held back
// by a hidden tab's timer throttling (Chrome wakes hidden pages about once a minute) still sounds and is announced.
const LATE_CUE_MS = 90000;

const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  motion: 'system',
  sound: false,
  decisionCue: true,
  decisionSeconds: formats.practice.decision.seconds,
  prepCues: null,
  presetId: 'uil-informative',
  custom: { ...formats.custom.defaults },
  drawFrom: 'auto',
  record: false,
});

const app = {
  /** @type {any} */ store: null,
  /** @type {any} */ settings: { ...DEFAULT_SETTINGS },
  /** @type {{seen: string | null, patch: any}} */ unsavedSettings: { seen: null, patch: {} },
  /** @type {any[]} */ bank: [],
  /** @type {any[]} */ rounds: [],
  /** @type {any} */ round: null,
  /** @type {any} */ ticker: null,
  /** @type {any} */ decisionTicker: null,
  view: 'round',
  busy: false,
  tagFilter: '',
  toastTimer: 0,
  /** @type {null | ((event: MouseEvent) => void | Promise<void>)} */ undo: null,
  lastAnnounced: '',
  highlight: '',
  offline: 'checking',
  /** @type {any} */ recorder: null,
  /** @type {Promise<void>} */ recSaving: Promise.resolve(),
  /** @type {Set<string>} */ recordingIds: new Set(),
  roundsLoaded: false,
  /** @type {any} */ playing: null,
  ballotUrl: '',
  logUrl: '',
  /** @type {Promise<string>} */ offlineSettled: Promise.resolve('checking'),
};

// Storage --------------------------------------------------------------------------------------------------------

function warn(message) {
  const w = byId('storage-warning');
  w.textContent = message;
  w.hidden = !message;
}

function saveSettings(patch) {
  app.settings = { ...app.settings, ...patch };
  let seen = null;
  // A change that failed to save goes along with the next one, unless another tab or Delete all changed what is stored.
  const kept = () => (seen !== null && seen === app.unsavedSettings.seen ? app.unsavedSettings.patch : {});
  try {
    // Keep this tab's controls local, but preserve choices saved by other tabs.
    const stored = app.store.settings.get();
    seen = JSON.stringify(stored);
    app.store.settings.set({ ...normalizeSettings(stored), ...kept(), ...patch });
    app.unsavedSettings = { seen: null, patch: {} };
  } catch (e) {
    app.unsavedSettings = { seen, patch: { ...kept(), ...patch } };
    warn(e && e.message ? e.message : MESSAGES.unavailable);
  }
}

function saveRound() {
  try {
    if (app.round) app.store.current.set(clock.forStorage(app.round));
    else app.store.current.clear();
  } catch (e) {
    warn(e && e.message ? e.message : MESSAGES.unavailable);
  }
}

function normalizeSettings(s) {
  const out = { ...DEFAULT_SETTINGS, ...s };
  if (!['system', 'light', 'dark'].includes(out.theme)) out.theme = 'system';
  if (!['system', 'reduce'].includes(out.motion)) out.motion = 'system';
  out.sound = out.sound === true;
  out.record = out.record === true;
  out.decisionCue = out.decisionCue !== false;
  if (!Number.isInteger(out.decisionSeconds) || out.decisionSeconds < 10 || out.decisionSeconds > 300) out.decisionSeconds = DEFAULT_SETTINGS.decisionSeconds;
  if (!Array.isArray(out.prepCues) || out.prepCues.length !== formats.practice.prepCues.length || !out.prepCues.every((c) => c && Number.isInteger(c.atSeconds) && typeof c.label === 'string')) out.prepCues = null;
  if (!out.custom || typeof out.custom !== 'object') out.custom = { ...formats.custom.defaults };
  return out;
}

function applyLook() {
  const root = document.documentElement;
  if (app.settings.theme === 'light' || app.settings.theme === 'dark') root.setAttribute('data-theme', app.settings.theme);
  else root.removeAttribute('data-theme');
  if (app.settings.motion === 'reduce') root.setAttribute('data-motion', 'reduce');
  else root.removeAttribute('data-motion');
}

// Presets and cues ----------------------------------------------------------------------------------------------

function currentPreset() {
  const id = app.settings.presetId;
  if (id === 'custom') return customPreset(formats, app.settings.custom);
  const p = getPreset(formats, id);
  return p && p.runnable ? p : getPreset(formats, DEFAULT_SETTINGS.presetId);
}

/** The prep milestones in force: the user's own, or the defaults, scaled to the preset's prep time. */
function prepCueSpecs() {
  return app.settings.prepCues || formats.practice.prepCues.map((c) => ({ id: c.id, atSeconds: c.atSeconds, label: c.label }));
}

// Announcements, tone and toast ------------------------------------------------------------------------------------

// One queue for the live region, so a cue and a clock line said in the same moment are both heard (src/ui/announcer.js).
const announcer = makeAnnouncer({
  write: (text) => {
    byId('announcer').textContent = text;
  },
});

/** @param {string} text @param {string} [key] a message with the same key replaces one still waiting */
function announce(text, key) {
  announcer.say(text, key);
}

function cueTone(kind) {
  if (app.settings.sound) sound.tone(kind);
}

// Reuse the opening notice until a real gesture lets this page play the remaining cues. Never replay missed ones.
function waitForSound() {
  const r = app.round;
  const line = byId('loading');
  const timed = r && ((r.phase === 'prep' && !r.prepEnded) ||
    (r.phase === 'speech' && r.speech.status === 'running') ||
    (r.phase === 'draw' && r.decision && !view(r.decision, now()).over));
  line.hidden = !app.settings.sound || !timed;
  if (line.hidden) return;
  line.textContent = 'Cue tones resume after the first press or key.';
  const resume = (event) => {
    if (!event.isTrusted) return;
    // Escape and the modifier keys alone do not let a page play sound: keep waiting for one that does.
    if (navigator.userActivation && !navigator.userActivation.isActive) return;
    if (!line.hidden && app.settings.sound) sound.unlock();
    line.hidden = true;
    document.removeEventListener('keydown', resume, true);
    document.removeEventListener('click', resume, true);
  };
  document.addEventListener('keydown', resume, true);
  document.addEventListener('click', resume, true);
}

function toast(text, undo = null, ms = undo ? 8000 : 4000) {
  const t = byId('toast');
  byId('toast-text').textContent = text;
  byId('toast-undo').hidden = !undo;
  app.undo = undo;
  t.hidden = false;
  clearTimeout(app.toastTimer);
  app.toastTimer = setTimeout(() => {
    t.hidden = true;
    app.undo = null;
  }, ms);
}

// Routing --------------------------------------------------------------------------------------------------------

function route() {
  const name = (location.hash || '#round').slice(1);
  app.view = VIEWS.includes(name) ? name : 'round';
  for (const v of VIEWS) byId(`view-${v}`).hidden = v !== app.view;
  for (const a of document.querySelectorAll('[data-nav]')) {
    if (a.getAttribute('data-nav') === app.view) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  if (app.view === 'round') renderRound();
  if (app.view === 'topics') {
    // Show the bank loaded at boot immediately, so the controls are in the Tab order as soon as the view opens.
    renderTopics();
    refreshTopics();
  }
  if (app.view === 'log') renderLog();
  if (app.view === 'settings') {
    renderSettings();
    // Recheck on entry. Only an online visit should try to rebuild the copy.
    const settled = () => app.offline === 'ready' || app.offline === 'unknown';
    if (settled()) {
      checkOffline().then((state) => {
        if (settled()) renderOffline(state);
      });
    }
  }
  renderRecLine();
}

function focusTitle(id) {
  const h = byId(id);
  h.focus({ preventScroll: false });
}

// The round: which screen -------------------------------------------------------------------------------------------

function phase() {
  return app.round ? app.round.phase : 'setup';
}

function renderStages() {
  const order = ['draw', 'prep', 'speech', 'ballot'];
  const p = phase() === 'setup' ? 'draw' : phase();
  const at = order.indexOf(p);
  for (const li of document.querySelectorAll('.stages li')) {
    const i = order.indexOf(li.getAttribute('data-stage'));
    if (i === at) li.setAttribute('aria-current', 'step');
    else li.removeAttribute('aria-current');
    li.dataset.state = i < at ? 'done' : i === at ? 'now' : 'later';
  }
}

function showScreen(name) {
  for (const s of document.querySelectorAll('[data-screen]')) /** @type {HTMLElement} */ (s).hidden = s.getAttribute('data-screen') !== name;
}

function renderRound() {
  renderStages();
  const p = phase();
  showScreen(p);
  if (p === 'setup') renderSetup();
  if (p === 'draw') renderDraw();
  if (p === 'prep') renderPrep();
  if (p === 'speech') renderSpeech();
  if (p === 'ballot') renderBallot();
}

// Setup: format, rules and the deck ------------------------------------------------------------------------------

function renderSetup() {
  const list = byId('format-list');
  const selected = currentPreset().id;
  // The list is built once; later renders only move the check, so a keyboard user's focus on a radio survives an
  // arrow key (rebuilding the list would drop focus to the page).
  if (list.dataset.built !== 'true') {
    const legend = list.querySelector('legend');
    list.replaceChildren(legend);
    for (const p of listPresets(formats).filter((x) => x.runnable)) {
      const input = el('input', { type: 'radio', name: 'format', value: p.id, id: `format-${p.id}` });
      input.addEventListener('change', () => {
        saveSettings({ presetId: p.id });
        renderSetup();
      });
      const facts = p.kind === 'custom' ? formats.custom.text : T.presetFacts(p);
      list.append(el('label', { className: 'format', htmlFor: `format-${p.id}` }, [input, el('span', { className: 'format-name', textContent: p.name }), el('span', { className: 'format-facts', textContent: facts })]));
    }
    list.dataset.built = 'true';
  }
  for (const input of list.querySelectorAll('input[name="format"]')) /** @type {HTMLInputElement} */ (input).checked = input.value === selected;
  const preset = currentPreset();
  const custom = byId('custom-numbers');
  custom.hidden = preset.kind !== 'custom';
  if (preset.kind === 'custom') {
    byId('c-draw').value = String(preset.draw);
    byId('c-prep').value = String(Math.round(preset.prepSeconds / 60));
    byId('c-speech').value = String(Math.round(preset.speechMaxSeconds / 60));
    byId('c-grace').value = String(preset.graceSeconds);
  }
  renderRules(preset);
  renderDeck(preset);
}

function readCustom() {
  const num = (id) => byId(id).valueAsNumber;
  const next = customPreset(formats, {
    draw: num('c-draw'),
    // Whole minutes, as the two fields show them.
    prepSeconds: Math.round(num('c-prep')) * 60,
    speechMaxSeconds: Math.round(num('c-speech')) * 60,
    graceSeconds: num('c-grace'),
  });
  saveSettings({ custom: { draw: next.draw, choose: 1, prepSeconds: next.prepSeconds, speechMaxSeconds: next.speechMaxSeconds, graceSeconds: next.graceSeconds } });
  renderSetup();
}

function sourceLine(source) {
  const p = el('p', { className: 'source' });
  if (!source) return p;
  const a = el('a', { textContent: source.label || source.title });
  a.href = source.url;
  a.rel = 'noopener noreferrer';
  a.title = `${source.title}, ${source.version}`;
  const when = source.read ? el('time', { dateTime: T.localIsoDate(source.read), textContent: T.localDate(source.read), className: 'nowrap' }) : el('span', { textContent: 'never' });
  p.append('Source: ', a, source.section ? `, ${source.section}` : '', ', read ', when, '.');
  return p;
}

function ruleText(name, info) {
  if (info.text) return info.text;
  const v = info.value;
  if (name === 'draw') return `Draw ${v} topics.`;
  if (name === 'choose') return `Choose ${v}.`;
  if (name === 'prepSeconds') return `${T.mmss(v)} to prepare.`;
  if (name === 'speechMaxSeconds') return `${T.mmss(v)} at most.`;
  return String(v);
}

function renderRules(preset) {
  byId('rules-name').textContent = preset.name;
  const body = byId('rules-body');
  if (preset.kind === 'custom') {
    body.replaceChildren(el('p', { className: 'muted', textContent: formats.custom.text }));
    return;
  }
  const raw = formats.presets.find((x) => x.id === preset.id);
  // Rules that quote the same sentence (draw, choose and prep often do) are shown once, together.
  const groups = [];
  for (const name of Object.keys(raw.rules)) {
    const info = ruleInfo(formats, preset.id, name);
    if (!info) continue;
    const last = groups[groups.length - 1];
    if (last && info.status === 'verified' && info.quote && last.info.status === 'verified' && last.info.quote === info.quote) last.items.push([name, info]);
    else groups.push({ info, items: [[name, info]] });
  }
  const dl = el('dl');
  for (const g of groups) {
    const info = g.info;
    const dd = el('dd', {}, [el('p', { textContent: g.items.map(([n, i]) => ruleText(n, i)).join(' ') })]);
    if (info.status === 'verified' && info.quote) {
      dd.append(el('blockquote', { textContent: info.quote }), sourceLine(info.source));
    } else if (info.status === 'unverified') {
      dd.append(el('p', { className: 'unverified', textContent: formats.unverifiedText }));
    } else {
      dd.append(el('p', { className: 'source', textContent: 'The source was read and says nothing more on this.' }), sourceLine(info.source));
    }
    const term = g.items.map(([n]) => RULE_NAMES[n] || n).join(', ');
    dl.append(el('div', { className: 'rule' }, [el('dt', { textContent: term }), dd]));
  }
  body.replaceChildren(dl, el('p', { className: 'hint', textContent: formats.localText }));
}

/** Topic ids drawn in the last ten rounds, so a new deal prefers topics not seen lately. */
function recentIds() {
  // The log keeps the words, and the bank says which id they have there (a topic whose id was taken has a number after it).
  const recent = new Set(app.rounds.slice(0, 10).flatMap((r) => [r.topic, ...r.drawn]).map(topicKey));
  return app.bank.filter((t) => recent.has(topicKey(t.text))).map((t) => t.id);
}

function tagCounts() {
  const counts = new Map();
  for (const t of app.bank) for (const tag of t.tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

function renderDeck(preset) {
  const n = app.bank.length;
  byId('deck-empty').hidden = n > 0;
  byId('deck').hidden = n === 0;
  byId('draw-from-field').hidden = n === 0;
  byId('deck-count').textContent = n === 0 ? '' : `${T.count(n, 'topic')} in your bank.`;
  const sel = byId('draw-from');
  const natural = R.PRESET_TAG[preset.id];
  const naturalCount = natural ? app.bank.filter((t) => t.tags.includes(natural)).length : 0;
  const opts = [];
  if (natural && naturalCount >= preset.draw) opts.push(['auto', `Matched to the format: ${natural}, ${T.count(naturalCount, 'topic')}`]);
  else opts.push(['auto', `All topics, ${n}`]);
  opts.push(['all', `All topics, ${n}`]);
  for (const [tag, c] of tagCounts()) opts.push([R.drawTagValue(tag), `Tagged ${tag}, ${T.count(c, 'topic')}`]);
  const seen = new Set();
  sel.replaceChildren();
  for (const [value, label] of opts) {
    if (value === 'all' && opts[0][1] === label) continue;
    if (seen.has(value)) continue;
    seen.add(value);
    sel.append(new Option(label, value, false, value === (app.settings.drawFrom || 'auto')));
  }
  if (![...sel.options].some((o) => o.selected)) sel.value = 'auto';
  const deal = byId('deal');
  deal.disabled = n === 0;
  deal.firstChild.textContent = `Deal ${T.count(preset.draw, 'card')} `;
  byId('deal-problem').hidden = true;
}

/**
 * Draws the cards for a new deal of the current format without changing anything, so a deal that cannot be filled
 * never drops the round on the table. `cards` is null when the bank has too few matching topics.
 */
function planDeal() {
  const preset = currentPreset();
  const tags = R.drawTags(preset, app.bank, app.settings.drawFrom);
  const { cards, available } = drawTopics(app.bank, preset.draw, { tags, avoid: recentIds() });
  return { preset, tags, available, cards: cards.length < preset.draw ? null : cards };
}

/** Why a deal could not be filled, in the words of the screen the student is on. */
function shortBankText(plan, where) {
  const { preset, available, tags } = plan;
  if (available === 0) return 'Your topic bank is empty. Add the starter questions or your own list under Topics.';
  const short = `${preset.name} deals ${T.count(preset.draw, 'card')}, but only ${T.count(available, 'topic')} ${available === 1 ? 'matches' : 'match'}.`;
  if (where === 'setup') return `${short} Draw from all topics or add more under Topics.`;
  const widen = tags.length > 0 && app.bank.length >= preset.draw ? ' Change format also lets you draw from all topics.' : '';
  return `${short} These cards stay on the table, so choose one, or add topics under Topics and deal again.${widen}`;
}

async function deal(planned = null) {
  if (app.busy) return;
  const plan = planned || planDeal();
  if (!plan.cards) {
    const p = byId('deal-problem');
    p.textContent = shortBankText(plan, 'setup');
    p.hidden = false;
    return;
  }
  const { preset, cards } = plan;
  sound.unlock();
  const deckBox = byId('deck').getBoundingClientRect();
  const deckRect = deckBox.width > 0 ? deckBox : null;
  if (app.decisionTicker) app.decisionTicker.stop();
  app.round = R.dealRound({
    preset,
    cards,
    now: now(),
    decisionSeconds: app.settings.decisionCue ? app.settings.decisionSeconds : null,
    startedAt: new Date().toISOString(),
  });
  // The id the log will keep, known from the deal on, so a recording made in the speech belongs to this round.
  app.round = { ...app.round, id: newRoundId(), recording: 'off' };
  saveRound();
  app.busy = true;
  renderStages();
  showScreen('draw');
  renderDraw({ faceDown: !reducedMotion() });
  const cardEls = /** @type {HTMLElement[]} */ ([...byId('table').querySelectorAll('.card')]);
  try {
    if (!reducedMotion()) await nextFrame();
    await motion.dealAndFlip(cardEls, deckRect || tableOrigin());
  } finally {
    app.busy = false;
  }
  for (const c of cardEls) /** @type {HTMLButtonElement} */ (c).disabled = false;
  if (phase() === 'draw' && cardEls[0]) cardEls[0].focus();
  startDecisionTicker();
}

/** Where a new deal comes from when the deck is not on screen (Deal again): just above the table. */
function tableOrigin() {
  const t = byId('table').getBoundingClientRect();
  return new DOMRect(t.left + t.width / 2 - 80, t.top - 120, 160, 96);
}

// Draw: the dealt cards ------------------------------------------------------------------------------------------

function renderDraw({ faceDown = false } = {}) {
  const r = app.round;
  byId('draw-format').textContent = `${r.preset.name}. ${r.cards.length === 1 ? 'One card' : `${r.cards.length} cards`}, choose 1.`;
  const table = byId('table');
  table.style.setProperty('--cards', String(Math.min(r.cards.length, 5)));
  table.replaceChildren();
  r.cards.forEach((c, i) => {
    const btn = el('button', { type: 'button', className: 'card', disabled: faceDown }, [
      el('div', { className: 'card-inner' }, [
        el('div', { className: 'card-back' }, [el('span', { textContent: 'Prepdraw' })]),
        el('div', { className: 'card-face' }, [
          el('div', { className: 'card-meta' }, [el('span', { textContent: `Card ${i + 1} of ${r.cards.length}` }), i < 9 ? el('span', {}, [el('kbd', { textContent: String(i + 1) })]) : null]),
          el('div', { className: 'card-rule' }),
          el('p', { className: 'card-text', textContent: c.text }),
        ]),
      ]),
    ]);
    btn.dataset.face = faceDown ? 'down' : 'up';
    btn.dataset.index = String(i);
    btn.setAttribute('aria-label', `Card ${i + 1} of ${r.cards.length}: ${c.text}`);
    btn.querySelector('.card-back').setAttribute('aria-hidden', 'true');
    btn.addEventListener('click', () => choose(i));
    table.append(btn);
  });
  byId('redeal-problem').hidden = true;
  const hint = byId('choose-hint');
  hint.replaceChildren('Press ', el('kbd', { textContent: '1' }), r.cards.length > 1 ? ' to ' : '', r.cards.length > 1 ? el('kbd', { textContent: String(Math.min(9, r.cards.length)) }) : '', ' or click a card to choose.');
  renderDecision();
  if (!faceDown && !app.decisionTicker && r.decision && r.decision.status === 'running') startDecisionTicker();
}

function renderDecision(v = null) {
  const d = byId('decision');
  const r = app.round;
  if (!r || !r.decision) {
    d.textContent = '';
    return;
  }
  const vv = v || view(r.decision, now());
  if (vv.over) {
    d.dataset.state = 'over';
    d.textContent = `Your ${T.mmss(r.decision.durationMs / 1000)} decision cue is up. Choose a topic. This is a practice cue, not a rule.`;
  } else {
    d.dataset.state = 'running';
    d.textContent = `Decision cue: choose within ${vv.countdown}. A practice cue; no rule we read sets one.`;
  }
}

function startDecisionTicker() {
  if (app.decisionTicker) app.decisionTicker.stop();
  app.decisionTicker = null;
  const r = app.round;
  if (!r || r.phase !== 'draw' || !r.decision || r.decision.status !== 'running') return;
  // The cue belongs to this deal only. If the room has moved on (a choice, an Undo that brought an older round
  // back), it stops itself and says nothing.
  // A deal is known by its cards (the same array through every copy of the round), not by its start time, which
  // two deals made within one millisecond would share.
  const mine = () => !!app.round && app.round.phase === 'draw' && app.round.cards === r.cards;
  /** @type {any} */
  let t = null;
  t = runTicker(r.decision, {
    now,
    onTick: (v) => {
      if (mine()) renderDecision(v);
      else if (t) t.stop();
    },
    onEnd: () => {
      if (!mine()) return;
      renderDecision();
      announce('Decision cue. Choose a topic.');
      byId('loading').hidden = true;
      cueTone('cue');
    },
  });
  app.decisionTicker = t;
}

async function choose(index) {
  if (app.busy || phase() !== 'draw') return;
  const cardEls = /** @type {HTMLElement[]} */ ([...byId('table').querySelectorAll('.card')]);
  const chosen = cardEls[index];
  if (!chosen || /** @type {HTMLButtonElement} */ (chosen).disabled) return;
  sound.unlock();
  if (app.decisionTicker) app.decisionTicker.stop();
  app.decisionTicker = null;
  app.busy = true;
  const t = now();
  app.round = R.chooseCard(app.round, index, t, prepCuesFor(formats, app.round.preset, prepCueSpecs()));
  saveRound();
  chosen.dataset.chosen = 'true';
  for (const c of cardEls) /** @type {HTMLButtonElement} */ (c).disabled = true;
  const started = generation;
  try {
    await motion.choose(chosen, cardEls.filter((c) => c !== chosen));
    if (started !== generation) return;
    const from = chosen.getBoundingClientRect();
    renderStages();
    showScreen('prep');
    renderPrep();
    motion.arrive(byId('prep-topic').parentElement, from, byId('prep-clock'));
  } finally {
    app.busy = false;
  }
  byId('prep-pause').focus();
  announce(`Prep started. ${T.clockWords(app.round.prep.durationMs)}.`);
}

// Prep ------------------------------------------------------------------------------------------------------------

function renderPrep() {
  const r = app.round;
  byId('prep-format').textContent = `${r.preset.name}. ${T.mmss(r.preset.prepSeconds)} to prepare.`;
  byId('prep-topic').textContent = R.chosenTopic(r);
  byId('prep-card-no').textContent = `Card ${r.chosen + 1} of ${r.cards.length}`;
  byId('prep-cues-label').textContent = `${formats.practice.label} Change them in Settings.`;
  for (const [id, value] of [
    ['o-answer', r.outline.answer],
    ['o-p1', r.outline.points[0]],
    ['o-p2', r.outline.points[1]],
    ['o-p3', r.outline.points[2]],
    ['o-sources', r.outline.sources],
  ]) {
    const input = byId(id);
    if (input.value !== value) input.value = value;
  }
  renderSourceCount();
  if (!r.prepEnded && view(r.prep, now()).over) {
    // Restored after prep ran out (a refresh or a long sleep): every milestone has passed, so mark them all done.
    app.round = R.markPrepEnded({ ...r, prep: takeCues(r.prep, now()).timer });
    saveRound();
  }
  renderPrepClock();
  if (!app.round.prepEnded && (!app.ticker || app.ticker.kind !== 'prep')) startPrepTicker();
}

function renderSourceCount() {
  byId('o-count').textContent = T.count(R.sourceCount(app.round.outline), 'source');
}

function renderCueList(timer) {
  const list = byId('prep-cues');
  const key = T.prepCueListKey(timer);
  if (list.dataset.key === key) return;
  list.dataset.key = key;
  list.replaceChildren();
  timer.cues.forEach((c, i) => {
    const leftMs = timer.durationMs - c.atMs;
    const li = el('li', {}, [
      el('span', { className: 'cue-time', textContent: T.mmss(Math.round(leftMs / 1000)) }),
      el('span', { className: 'cue-label', textContent: c.label }),
    ]);
    li.dataset.id = c.id;
    li.dataset.state = i < timer.fired ? 'done' : i === timer.fired ? 'next' : 'later';
    li.setAttribute('aria-label', `At ${T.mmss(Math.round(leftMs / 1000))} left: ${c.label}${i < timer.fired ? ', done' : ''}`);
    list.append(li);
  });
}

function renderPrepClock(v = null) {
  const r = app.round;
  if (!r || r.phase !== 'prep') return;
  const vv = v || view(r.prep, now());
  const clockEl = byId('prep-clock');
  clockEl.dataset.clockChars = String(T.mmss(r.prep.durationMs / 1000).length);
  clockEl.textContent = vv.over ? '0:00' : vv.countdown;
  clockEl.dataset.state = r.prepEnded || vv.over ? 'over' : r.prep.status;
  const pauseBtn = byId('prep-pause');
  pauseBtn.disabled = r.prepEnded || vv.over;
  pauseBtn.firstChild.textContent = r.prep.status === 'paused' ? 'Resume ' : 'Pause ';
  byId('prep-clock-label').textContent = r.prep.status === 'paused' ? 'Prep paused' : 'Prep time left';
  byId('prep-over').hidden = !(r.prepEnded || vv.over);
  renderCueList(r.prep);
  // Read the clock aloud every five minutes and at one minute, never every second.
  const words = vv.countdown;
  if (!vv.over && r.prep.status === 'running' && words !== app.lastAnnounced && T.shouldAnnouncePrep(words)) {
    app.lastAnnounced = words;
    announce(`${T.clockWords(vv.remainingMs)} of prep.`);
  }
}

function stopTicker() {
  if (app.ticker) app.ticker.stop();
  app.ticker = null;
}

function startPrepTicker() {
  stopTicker();
  const r = app.round;
  if (!r || r.phase !== 'prep' || r.prepEnded) return;
  if (r.prep.status !== 'running' && r.prep.status !== 'paused') return;
  const t = runTicker(r.prep, {
    now,
    onTick: (v) => renderPrepClock(v),
    onCue: (cue) => {
      if (cue.lateMs > LATE_CUE_MS) return;
      const li = byId('prep-cues').querySelector(`[data-id="${cue.id}"]`);
      announce(`Prep cue: ${cue.label}.`);
      cueTone('cue');
      requestAnimationFrame(() => {
        const fresh = byId('prep-cues').querySelector(`[data-id="${cue.id}"]`) || li;
        if (fresh) fresh.dataset.flash = 'true';
      });
    },
    onChange: (timer) => {
      if (app.round && app.round.phase === 'prep') {
        app.round = { ...app.round, prep: timer };
        saveRound();
      }
    },
    onEnd: () => prepOver(),
  });
  t.kind = 'prep';
  app.ticker = t;
}

function prepOver() {
  if (!app.round || app.round.phase !== 'prep') return;
  app.round = R.markPrepEnded(app.round);
  saveRound();
  renderPrepClock();
  announce('Prep is over. Stand up and start your speech.');
  byId('loading').hidden = true;
  cueTone('end');
  const active = document.activeElement;
  if (!active || active === document.body || active.id === 'prep-pause' || active.id === 'main') byId('prep-finish').focus();
}

function togglePause() {
  if (phase() !== 'prep' || app.round.prepEnded) return;
  app.round = R.togglePrep(app.round, now());
  saveRound();
  if (app.ticker) app.ticker.update(app.round.prep);
  renderPrepClock();
  announce(app.round.prep.status === 'paused' ? 'Prep paused.' : 'Prep resumed.', 'prep-status');
}

function finishPrep() {
  if (phase() !== 'prep') return;
  stopTicker();
  app.round = R.finishPrep(app.round, now(), formats);
  saveRound();
  renderRound();
  byId('speech-start').focus();
}

function bindOutline() {
  const update = () => {
    if (phase() !== 'prep') return;
    app.round = R.setOutline(app.round, {
      answer: byId('o-answer').value,
      points: [byId('o-p1').value, byId('o-p2').value, byId('o-p3').value],
      sources: byId('o-sources').value,
    });
    saveRound();
    renderSourceCount();
  };
  for (const id of ['o-answer', 'o-p1', 'o-p2', 'o-p3', 'o-sources']) byId(id).addEventListener('input', update);
}

// Speech ----------------------------------------------------------------------------------------------------------

function standingText(standing, preset, v) {
  if (standing === 'grace') {
    const left = preset.graceSeconds * 1000 - v.overtimeMs;
    return `Grace period, ${T.mmss(Math.max(0, Math.ceil(left / 1000)))} left. Wrap up.`;
  }
  if (standing === 'over') return 'Past the grace period. Finish now.';
  if (standing === 'sentence') return 'Time. Finish the sentence you are in, then stop.';
  return '';
}

function renderTimecard(r) {
  const card = byId('timecard');
  const signals = r.speech.cues.slice(0, r.speech.fired).filter((c) => c.kind === 'signal');
  const last = signals[signals.length - 1];
  const big = byId('timecard-big');
  const small = byId('timecard-small');
  byId('timecard-label').textContent = formats.practice.speechSignals.label;
  if (!last) {
    card.dataset.state = 'idle';
    const minutes = Math.round(r.preset.speechMaxSeconds / 60);
    big.textContent = String(minutes);
    small.textContent = minutes === 1 ? 'minute to go' : 'minutes to go';
    return;
  }
  const left = Math.round((r.speech.durationMs - last.atMs) / 1000);
  if (left === 0) {
    card.dataset.state = 'time';
    big.textContent = 'Time';
    small.textContent = 'the limit is reached';
  } else if (left < 60) {
    card.dataset.state = 'signal';
    big.textContent = String(left);
    small.textContent = 'seconds left';
  } else {
    card.dataset.state = 'signal';
    big.textContent = String(left / 60);
    small.textContent = left === 60 ? 'minute left' : 'minutes left';
  }
}

function renderSpeech() {
  const r = app.round;
  const p = r.preset;
  const after = p.overtimeMode === 'grace' && p.graceSeconds ? T.graceWords(p.graceSeconds) : 'then finish the sentence';
  byId('speech-format').textContent = `${p.name}. ${T.mmss(p.speechMaxSeconds)} to speak, ${after}.`;
  byId('speech-topic').textContent = R.chosenTopic(r);
  const running = r.speech.status === 'running';
  byId('speech-start').hidden = running;
  byId('speech-stop').hidden = !running;
  byId('speech-full').hidden = !document.documentElement.requestFullscreen;
  renderRecLine();
  renderSpeechClock();
  if (running && (!app.ticker || app.ticker.kind !== 'speech')) startSpeechTicker();
}

function renderSpeechClock(v = null) {
  const r = app.round;
  if (!r || r.phase !== 'speech') return;
  const vv = v || view(r.speech, now());
  const standing = speechStanding(r.preset, vv.elapsedMs);
  byId('speech-stage').dataset.standing = standing;
  // Past the limit the big number becomes the overtime itself, counted up in red.
  const clockEl = byId('speech-clock');
  clockEl.dataset.clockChars = String(T.mmss(r.speech.durationMs / 1000).length);
  if (vv.over && matchMedia('(max-width: 15em)').matches) clockEl.replaceChildren(el('span', { className: 'clock-plus', textContent: '+' }), vv.overtimeText.slice(1));
  else clockEl.textContent = vv.over ? vv.overtimeText : vv.countdown;
  const ot = byId('speech-overtime');
  ot.hidden = !vv.over;
  ot.textContent = vv.over ? `Spoken so far ${vv.countUp}, limit ${T.mmss(r.preset.speechMaxSeconds)}` : '';
  byId('speech-standing').textContent = standingText(standing, r.preset, vv);
  byId('speech-clock-label').textContent = r.speech.status === 'idle' ? 'Speaking time' : vv.over ? 'Overtime' : 'Speaking time left';
  renderTimecard(r);
}

function startSpeechTicker() {
  stopTicker();
  const t = runTicker(app.round.speech, {
    now,
    continueAfterEnd: true,
    onTick: (v) => renderSpeechClock(v),
    onCue: (cue) => {
      if (cue.lateMs > LATE_CUE_MS) return;
      announce(cue.kind === 'grace' ? 'Grace period over.' : cue.label === 'Time' ? 'Time.' : `${cue.label}.`);
      cueTone(cue.label === 'Time' || cue.kind === 'grace' ? 'end' : 'cue');
    },
    onChange: (timer) => {
      if (app.round && app.round.phase === 'speech') {
        app.round = { ...app.round, speech: timer };
        saveRound();
      }
    },
  });
  t.kind = 'speech';
  app.ticker = t;
}

function startSpeaking() {
  if (phase() !== 'speech' || app.round.speech.status !== 'idle') return;
  sound.unlock();
  app.round = R.startSpeech(app.round, now());
  saveRound();
  renderSpeech();
  byId('speech-stop').focus();
  announce(`Speech started. ${T.clockWords(app.round.speech.durationMs)}.`);
  // The clock never waits for the microphone; recording joins a moment later, or says why it could not.
  beginRecording();
}

function stopSpeaking() {
  if (phase() !== 'speech' || app.round.speech.status !== 'running') return;
  stopTicker();
  app.round = R.stopSpeech(app.round, now(), formats.ballot.categories);
  saveRound();
  finishRecording();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  renderRound();
  renderRecLine();
  focusTitle('ballot-title');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => undefined);
}

// Recording -------------------------------------------------------------------------------------------------------

const RECORDING_STOPPED = 'Recording stopped. The microphone is off.';

const recordingKey = (roundId) => `rec-${roundId}`;

// Counts each try at recording and each stop of one, so a late answer from the browser (a permission prompt left
// open, a microphone that answers after the speech ended) is told apart from the recording the round is on now.
let recordingAttempt = 0;

/** Why recording cannot run in this browser, or null. */
function recordingBlocked() {
  return recordingProblem({ canKeep: !!(app.store && app.store.recordings) });
}

function setRecording(state, note = '') {
  if (!app.round) return;
  app.round = { ...app.round, recording: state, recordingNote: note };
  saveRound();
  renderRecLine();
}

/** The line on the Speak screen that says whether this speech is being recorded. While the microphone is open it
 *  follows the student onto the other screens, beside the storage warning, so it is never a hidden open microphone. */
function renderRecLine() {
  const line = byId('speech-rec');
  const r = app.round;
  const live = !!app.recorder || (r && r.recording === 'starting');
  const anchor = live && app.view !== 'round' ? byId('storage-warning') : byId('speech-stage');
  if (line.previousElementSibling !== anchor) anchor.after(line);
  if (!r || r.phase !== 'speech' || (!app.settings.record && !live && r.recording !== 'stopped')) {
    line.hidden = true;
    return;
  }
  line.hidden = false;
  const blocked = recordingBlocked();
  let text;
  let state = 'idle';
  if (r.recording === 'on' && app.recorder && app.recorder.roundId === r.id) {
    text = 'Recording. The audio stays on this device.';
    state = 'recording';
  } else if (r.recording === 'starting') text = 'Starting the recording.';
  else if (r.recording === 'stopped') {
    text = r.recordingNote || RECORDING_STOPPED;
    state = 'problem';
  } else if (blocked) {
    text = `Recording is on in Settings, but ${blocked.charAt(0).toLowerCase()}${blocked.slice(1)}`;
    state = 'problem';
  } else if (r.speech.status === 'idle') text = 'Recording starts when you press Start speaking. The audio stays on this device.';
  else if (r.recording === 'on' || r.recording === 'interrupted') {
    text = 'The recording stopped when the page reloaded. What was recorded before that is kept with this round.';
    state = 'problem';
  } else if (r.recording === 'failed' || r.recording === 'full') {
    text = r.recordingNote || 'This speech is not being recorded.';
    state = 'problem';
  } else text = 'This speech is not being recorded.';
  line.textContent = text;
  line.dataset.state = state;
}

async function beginRecording() {
  const r = app.round;
  if (!app.settings.record || recordingBlocked() || !r || r.phase !== 'speech' || typeof r.id !== 'string') return;
  const attempt = ++recordingAttempt;
  const started = generation;
  let roundId = r.id;
  const startedAt = now();
  const mine = () => attempt === recordingAttempt && app.settings.record && !!app.round && app.round.id === roundId && app.round.phase === 'speech' && app.round.speech.status === 'running';
  setRecording('starting');
  // A recording is kept under its round's id. When another tab has this round too, or has saved it, this speech gets an
  // id of its own, so neither recording replaces the other.
  if (app.store.current.shared(roundId) || (await app.store.rounds.get(roundId).catch(() => null))) {
    if (!mine()) return;
    roundId = newRoundId();
    app.round = { ...app.round, id: roundId };
    saveRound();
  }
  // The microphone is asked for only while the speech this recording belongs to is still running.
  if (!mine()) return;
  const id = recordingKey(roundId);
  /** @type {{blob: Blob, partial: boolean} | null} */
  let latest = null;
  /** @type {Promise<void> | null} */
  let writing = null;
  let full = false;
  // Writes go one at a time; while one runs, only the newest recording waits (each holds everything so far).
  const keep = (blob, partial) => {
    // Everything deleted meanwhile: nothing more is written, and a write in flight adds nothing to this round's set.
    if (started !== generation) return writing || Promise.resolve();
    latest = { blob, partial };
    if (!writing) {
      writing = (async () => {
        while (latest) {
          const job = latest;
          latest = null;
          try {
            // Saved as one piece of bytes. Chrome on Linux (159) can crash as a whole when a Blob made of earlier Blobs,
            // which is what a running recording is, goes into the database.
            const blob = new Blob([await job.blob.arrayBuffer()], { type: job.blob.type });
            if (started !== generation) continue;
            await app.store.recordings.put({ id, roundId, blob, mime: job.blob.type || 'audio/webm', durationMs: Math.max(0, Math.round(now() - startedAt)), partial: job.partial });
            if (started !== generation) continue;
            app.recordingIds.add(roundId);
          } catch (e) {
            if (full) continue;
            full = true;
            const at = T.mmss(Math.floor((now() - startedAt) / 1000));
            const words = e && /** @type {any} */ (e).code === 'quota'
              ? `This device is out of storage space, so the recording stopped at ${at}. What was recorded before that is kept. Delete old recordings or rounds in the Log to make room.`
              : `The recording could not be saved, so it stopped at ${at}. What was recorded before that is kept. Reload the page to try again next speech.`;
            if (app.recorder && app.recorder.roundId === roundId) {
              const rec = app.recorder;
              app.recorder = null;
              rec.rec.stop().catch(() => undefined);
            }
            if (app.round && app.round.id === roundId) setRecording('full', words);
          }
        }
        writing = null;
      })();
    }
    return writing;
  };
  let rec;
  try {
    rec = await startRecording({
      onData: (blob) => {
        if (mine()) keep(blob, true);
      },
      onFail: (e) => {
        if (mine()) setRecording('failed', micProblem(e));
      },
    });
  } catch (e) {
    if (mine()) setRecording('failed', micProblem(e));
    return;
  }
  if (!mine()) {
    await rec.stop();
    return;
  }
  app.recorder = {
    roundId,
    rec,
    async finish() {
      const blob = await rec.stop();
      if (blob.size > 0 && !full) await keep(blob, false);
      else if (writing) await writing;
    },
  };
  setRecording('on');
}

/** Stops a recording in progress and keeps it; the ballot waits on app.recSaving before it shows or saves. */
function finishRecording() {
  const problem = byId('s-record-problem');
  if (problem.textContent === RECORDING_STOPPED) {
    problem.hidden = true;
    problem.textContent = '';
  }
  recordingAttempt += 1;
  const rec = app.recorder;
  if (!rec) return;
  app.recorder = null;
  const roundId = rec.roundId;
  app.recSaving = rec
    .finish()
    .catch(() => undefined)
    .then(() => {
      if (app.round && app.round.id === roundId && app.round.recording === 'on') {
        app.round = { ...app.round, recording: 'saved' };
        saveRound();
      }
      if (app.round && app.round.phase === 'ballot') renderBallotRecording();
    });
}

async function removeRecording(roundId) {
  if (!app.store.recordings) return;
  try {
    await app.store.recordings.remove(recordingKey(roundId));
  } catch {
    return;
  }
  app.recordingIds.delete(roundId);
}

async function getRecording(roundId) {
  if (!app.store.recordings || !roundId) return null;
  try {
    return await app.store.recordings.get(recordingKey(roundId));
  } catch {
    return null;
  }
}

/** Gives a round saved under a new id the recording it had, and leaves the first where it is. */
async function copyRecording(round, newId) {
  if (!round.recording || round.recording === 'off') return;
  const started = generation;
  const rec = await getRecording(round.id);
  if (!rec) return;
  try {
    if (started !== generation) return;
    await app.store.recordings.put({ ...rec, id: recordingKey(newId), roundId: newId });
    if (started !== generation) return;
    app.recordingIds.add(newId);
  } catch {
    warn('Your round is saved, but its recording could not be copied to it. The recording is still in the Log, with the copy another tab saved.');
  }
}

function recordingWords(rec) {
  const len = T.mmss(Math.round((rec.durationMs || 0) / 1000));
  return rec.partial ? `${len} recorded, up to the moment the page was reloaded or closed. Kept on this device with this round.` : `${len} recorded. Kept on this device with this round.`;
}

function recordingName(rec, at) {
  return `prepdraw-recording-${T.localIsoDate(at)}.${extensionFor(rec.mime || '')}`;
}

/** Puts a recording in an audio element, letting go of the one before. */
function loadAudio(audioId, urlKey, blob) {
  const audio = byId(audioId);
  if (app[urlKey]) URL.revokeObjectURL(app[urlKey]);
  app[urlKey] = '';
  if (!blob) {
    audio.removeAttribute('src');
    audio.load();
    return;
  }
  audio.src = URL.createObjectURL(blob);
  app[urlKey] = audio.src;
}

async function renderBallotRecording() {
  const box = byId('ballot-rec');
  const r = app.round;
  if (!r || r.phase !== 'ballot' || !app.store.recordings) {
    box.hidden = true;
    return;
  }
  const state = byId('ballot-rec-state');
  const tried = r.recording && r.recording !== 'off';
  if (app.recorder || (tried && r.recording === 'on')) {
    box.hidden = false;
    state.textContent = 'Saving the recording.';
  }
  await app.recSaving;
  if (!app.round || app.round.id !== r.id || app.round.phase !== 'ballot') return;
  const rec = await getRecording(r.id);
  const audio = byId('ballot-audio');
  const has = !!(rec && rec.blob && rec.blob.size > 0);
  byId('ballot-rec-download').hidden = !has;
  byId('ballot-rec-delete').hidden = !has;
  audio.hidden = !has;
  if (!has) {
    loadAudio('ballot-audio', 'ballotUrl', null);
    box.hidden = !tried;
    state.textContent = r.recordingNote ? `No recording was kept for this speech. ${r.recordingNote}` : 'No recording was kept for this speech.';
    return;
  }
  box.hidden = false;
  if (!app.ballotUrl || audio.dataset.for !== r.id) {
    loadAudio('ballot-audio', 'ballotUrl', rec.blob);
    audio.dataset.for = r.id;
  }
  state.textContent = recordingWords(rec);
}

/** Deletes one recording with an Undo, from the ballot or the Log. */
async function deleteRecording(roundId, after) {
  const rec = await getRecording(roundId);
  if (!rec) return;
  try {
    await app.store.recordings.remove(rec.id);
  } catch (e) {
    warn(`The recording could not be deleted: ${e && e.message ? e.message : 'storage did not answer'}. Reload the page and try again.`);
    return;
  }
  app.recordingIds.delete(roundId);
  await after();
  toast('Recording deleted.', async (event) => {
    try {
      await app.store.recordings.put(rec);
      app.recordingIds.add(roundId);
    } catch (e) {
      warn(e && e.message ? e.message : MESSAGES.quota);
    }
    await after(event);
  });
}

async function openLogPlayer(round) {
  const rec = await getRecording(round.id);
  const box = byId('log-player');
  if (!rec) {
    box.hidden = true;
    return;
  }
  app.playing = round;
  byId('log-player-what').textContent = `${T.localDateTime(round.at)}. ${round.topic}${/[.?!]$/.test(round.topic) ? '' : '.'} ${recordingWords(rec)}`;
  loadAudio('log-audio', 'logUrl', rec.blob);
  box.hidden = false;
  focusTitle('log-player-title');
}

function closeLogPlayer() {
  const audio = byId('log-audio');
  audio.pause();
  loadAudio('log-audio', 'logUrl', null);
  byId('log-player').hidden = true;
  app.playing = null;
}

/**
 * Recordings whose round is neither in the log nor in progress (a tab closed inside an Undo window) are removed. Other
 * tabs go on meanwhile, so the order matters: a round is in progress before it has a recording, and in the log before
 * it stops being in progress. Read the recordings, then the rounds in progress, then the log, and none is missed.
 */
async function sweepRecordings() {
  if (!app.store.recordings || !app.roundsLoaded) return;
  try {
    const all = await app.store.recordings.list();
    const keep = new Set([...app.rounds.map((r) => r.id), ...app.store.current.ids()]);
    if (app.round && app.round.id) keep.add(app.round.id);
    for (const { id, roundId } of all) {
      if (keep.has(roundId)) continue;
      if (await app.store.rounds.get(roundId)) keep.add(roundId);
      else await app.store.recordings.remove(id);
    }
    app.recordingIds = new Set(all.filter((rec) => keep.has(rec.roundId)).map((rec) => rec.roundId));
  } catch {
    // Leave them; the next start tries again.
  }
}

// Ballot ----------------------------------------------------------------------------------------------------------

function renderBallot() {
  const r = app.round;
  const { prepUsedMs, speechMs } = R.timings(r, now());
  const outcome = T.speechOutcome({ speechMs, format: { speechMaxSeconds: r.preset.speechMaxSeconds, graceSeconds: r.preset.graceSeconds } });
  byId('ballot-format').textContent = `${r.preset.name}. ${R.chosenTopic(r)}`;
  const item = (term, value, tone = '') => {
    const dd = el('dd', { textContent: value });
    if (tone) dd.dataset.tone = tone;
    return el('div', {}, [el('dt', { textContent: term }), dd]);
  };
  byId('ballot-summary').replaceChildren(
    item('Prep used', T.mmss(Math.round(prepUsedMs / 1000))),
    item('Speech', T.mmss(Math.floor(speechMs / 1000))),
    item('Against the limit', outcome.text, outcome.tone === 'within' ? '' : 'signal'),
  );
  byId('scale-note').textContent = `${formats.ballot.scaleNote} 1 is weakest and 5 is strongest. Leave a row empty to skip it.`;
  const variant = r.preset.ballotVariant || 'informative';
  const source = formats.sources[formats.ballot.sources[variant]];
  const box = byId('ballot-groups');
  box.replaceChildren();
  const groups = [];
  for (const c of formats.ballot.categories) {
    let g = groups.find((x) => x.name === c.group);
    if (!g) groups.push((g = { name: c.group, items: [] }));
    g.items.push(c);
  }
  for (const g of groups) {
    const wrap = el('div', { className: 'group' }, [el('h2', { textContent: g.name })]);
    for (const c of g.items) {
      const value = r.ballot.scores[c.id];
      const scale = el('div', { className: 'scale' });
      for (let n = formats.ballot.scale.min; n <= formats.ballot.scale.max; n += 1) {
        const input = el('input', { type: 'radio', name: `score-${c.id}`, value: String(n), checked: value === n, id: `score-${c.id}-${n}` });
        input.addEventListener('change', () => {
          app.round = R.setBallot(app.round, setScore(app.round.ballot, c.id, n, formats.ballot.scale));
          saveRound();
          clearBtn.hidden = false;
        });
        scale.append(el('label', { className: 'seg', htmlFor: `score-${c.id}-${n}` }, [input, el('span', { textContent: String(n) })]));
      }
      const clearBtn = el('button', { type: 'button', className: 'btn btn-quiet clear-score', textContent: 'Clear', hidden: value === null || value === undefined });
      clearBtn.setAttribute('aria-label', `Clear the ${c.label} score`);
      clearBtn.addEventListener('click', () => {
        app.round = R.setBallot(app.round, setScore(app.round.ballot, c.id, null, formats.ballot.scale));
        saveRound();
        for (const i of scale.querySelectorAll('input')) /** @type {HTMLInputElement} */ (i).checked = false;
        clearBtn.hidden = true;
        /** @type {HTMLElement} */ (scale.querySelector('input')).focus();
      });
      const questions = (c.questions && c.questions[variant]) || [];
      const details = el('details', {}, [
        el('summary', { textContent: 'What judges look for' }),
        el('ul', {}, questions.map((q) => el('li', { textContent: q }))),
        sourceLine(source ? { ...source, section: '' } : null),
      ]);
      const fs = el('fieldset', { className: 'criterion' }, [el('legend', { textContent: c.label }), el('div', { className: 'actions' }, [scale, clearBtn]), details]);
      wrap.append(fs);
    }
    box.append(wrap);
  }
  const notes = byId('b-notes');
  if (notes.value !== r.ballot.notes) notes.value = r.ballot.notes;
  byId('ballot-problem').hidden = true;
  renderBallotRecording();
}

const sameRecord = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The log's entries of this round: the same id, or the same deal when a copy's speech got an id of its own (D42).
 * @param {any} saved a round in progress
 */
const loggedCopies = (saved) => app.rounds.filter((r) => r.id === saved.id || Date.parse(r.at) === Date.parse(saved.startedAt));

/**
 * True when the log has this round and the saved copy holds nothing typed, spoken or scored that the log does not. A
 * round can be open in two tabs, so one of them may have more in it than the one that was saved.
 * @param {any} saved a round in progress
 */
function finished(saved) {
  const logged = loggedCopies(saved);
  if (!logged.length) return false;
  const copy = R.restoreRound(saved, formats.ballot.categories);
  if (!copy) return true;
  if (copy.phase !== 'ballot') {
    const { answer, points, sources } = copy.outline;
    return [answer, ...points, sources].every((s) => s.trim() === '') && (!copy.speech || copy.speech.status === 'idle');
  }
  try {
    return logged.some((l) => sameRecord(l, R.toRecord(copy, { id: l.id, now: now() })));
  } catch {
    return false;
  }
}

async function saveBallot() {
  if (phase() !== 'ballot' || app.busy) return;
  app.busy = true;
  const started = generation;
  const problem = byId('ballot-problem');
  try {
    await app.recSaving;
    if (started !== generation || !app.round) return;
    const record = R.toRecord(app.round, { id: typeof app.round.id === 'string' ? app.round.id : newRoundId(), now: now() });
    // Another tab may have saved this round with other notes or scores. That one stays, and this one goes beside it.
    const { saved, there, beside } = await app.store.rounds.saveBallot(record);
    if (started !== generation) return;
    app.rounds = [saved, ...(beside ? [there] : []), ...app.rounds.filter((x) => x.id !== record.id)];
    if (beside) await copyRecording(app.round, saved.id);
    if (started !== generation) return;
    app.round = null;
    saveRound();
    app.highlight = saved.id;
    location.hash = '#log';
    route();
    focusTitle('log-title');
    if (beside) toast('Another tab had already saved this round, so the Log now has both copies.', null, 8000);
    askToKeep();
  } catch (e) {
    problem.textContent = e && e.message ? e.message : 'The round could not be saved. It is still here; press Save round again, or export the log and free some space on this device.';
    problem.hidden = false;
  } finally {
    app.busy = false;
  }
}

function leaveRecording(kept) {
  finishRecording();
  if (kept && kept.id) {
    // The recording of an abandoned or discarded round goes once its Undo has run out, unless Undo brought it back.
    setTimeout(async () => {
      if (app.round && app.round.id === kept.id) return;
      // Another tab may still have this round open, or have saved it to the log.
      if (app.store.current.ids().includes(kept.id) || (await app.store.rounds.get(kept.id).catch(() => null))) return;
      await app.recSaving;
      await removeRecording(kept.id);
    }, 8500);
  }
}

function abandon(what) {
  const kept = app.round;
  leaveRecording(kept);
  stopTicker();
  if (app.decisionTicker) app.decisionTicker.stop();
  app.decisionTicker = null;
  app.round = null;
  saveRound();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
  renderRound();
  renderRecLine();
  focusTitle('setup-title');
  toast(what === 'discard' ? 'Round discarded.' : 'Round abandoned.', async () => {
    // A deal or a choice may still be animating; let it finish before the round under it is swapped.
    const started = generation;
    while (app.busy) await new Promise((ok) => setTimeout(ok, 50));
    if (started !== generation) return;
    // Whatever runs now belongs to a newer deal (dealt inside the Undo time); stop it before the old round returns.
    if (app.round) leaveRecording(app.round);
    stopTicker();
    if (app.decisionTicker) app.decisionTicker.stop();
    app.decisionTicker = null;
    const replaced = app.round !== null;
    app.round = kept.phase === 'speech' && ['on', 'starting'].includes(kept.recording)
      ? { ...kept, recording: 'stopped', recordingNote: 'Recording stopped when you abandoned the round. Undo did not turn the microphone back on.' }
      : kept;
    saveRound();
    renderRound();
    renderRecLine();
    focusTitle(`${kept.phase}-title`);
    if (replaced) toast('Your round is back. The cards dealt after it were cleared.');
  });
}

// Topics ----------------------------------------------------------------------------------------------------------

// Counts each read and each change of the bank, so a slower read never puts back what a newer one already replaced.
let bankRead = 0;

/** Orders the stored bank as the bank on screen: topics keep their places here, and ones not seen yet come last. */
function inBankOrder() {
  const place = new Map(app.bank.map((t, i) => [t.id, i]));
  const at = (t) => place.get(t.id) ?? place.size;
  return (a, b) => at(a) - at(b);
}

/**
 * Reads the bank again, so topics another tab added or removed show here. Redraws only when the bank truly changed:
 * an identical answer leaves the list and its focus exactly as they are.
 */
async function refreshTopics() {
  const read = ++bankRead;
  try {
    const bank = (await app.store.topics.list()).sort(inBankOrder());
    if (read !== bankRead) return false;
    if (JSON.stringify(bank) !== JSON.stringify(app.bank)) {
      app.bank = bank;
      renderTopics();
    }
    return true;
  } catch (e) {
    result(['Topics could not be read. Reload the page and try again.'], 'error');
    return false;
  }
}

/**
 * Applies one change to the stored bank, so topics another tab added or removed since this one read them stay as that
 * tab left them. The list keeps its order here; topics from another tab come last.
 * @param {(bank: any[]) => any[]} change
 */
async function changeBank(change) {
  const started = generation;
  const bank = await app.store.topics.update((stored) => change(stored.sort(inBankOrder())));
  // A read that was in flight while this changed the bank must not put the older list back.
  bankRead += 1;
  if (started === generation) app.bank = bank;
}

function result(lines, tone = '') {
  const box = byId('t-result');
  box.replaceChildren(...lines.filter(Boolean).map((l) => el('p', { textContent: l })));
  if (tone) box.dataset.tone = tone;
  else delete box.dataset.tone;
  box.hidden = lines.filter(Boolean).length === 0;
}

async function addParsed(parsed, emptyMessage, notice = null) {
  const lines = [];
  if (notice) lines.push(notice.message);
  if (parsed.topics.length === 0) {
    const { tooLong } = parsed.dropped;
    lines.push(tooLong ? `${T.count(tooLong, 'line')} skipped for being too long. Put one topic per line, with at most ${LIMITS.topicChars} characters per topic.` : emptyMessage);
    result(lines, 'caution');
    return false;
  }
  let merged;
  try {
    await changeBank((bank) => (merged = mergeTopics(bank, parsed.topics, { importing: true })).bank);
  } catch (e) {
    result([e && e.message ? e.message : 'The topics could not be saved, so the bank is as it was. Try again, or free some space on this device.'], 'error');
    return false;
  }
  lines.push(`${merged.added === 0 ? 'No new topics' : T.count(merged.added, 'topic')} added. ${T.droppedWords(parsed.dropped, merged, LIMITS)}`.trim());
  result(lines, notice ? 'caution' : '');
  renderTopics();
  return true;
}

function tagsFromInput() {
  try {
    return normalizeTags(byId('t-tags').value.split(','));
  } catch (e) {
    result([e && e.message ? e.message : 'Those tags could not be read. Write short words separated by commas, then add the list again.'], 'error');
    return null;
  }
}

async function addPasted() {
  const tags = tagsFromInput();
  if (tags === null) return;
  let parsed;
  try {
    parsed = parseTopics(byId('t-paste').value, { tags });
  } catch (e) {
    result([e && e.message ? e.message : 'That list could not be read. Paste plain text with one topic on each line, then add it again.'], 'error');
    return;
  }
  if (await addParsed(parsed, 'There are no topics in that text. Put one topic on each line, then add them.')) byId('t-paste').value = '';
}

async function addFile() {
  const input = byId('t-file');
  const file = input.files && input.files[0];
  if (!file) return;
  const tags = tagsFromInput();
  if (tags === null) return;
  try {
    if (file.size > LIMITS.fileBytes) {
      throw new BankError('too-big', 'That file is larger than 1 MB. Save the topics as a plain .txt file with one topic per line.');
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    const read = readTopicFile(bytes);
    const parsed = parseTopics(read.text, { tags });
    await addParsed(parsed, 'That file has no topics in it. Save it as plain text with one topic on each line, then open it again.', read.notice);
  } catch (e) {
    result([e instanceof BankError || (e && e.message) ? e.message : 'That file could not be read. Save it as plain text (.txt) with one topic on each line, then open it again.'], 'error');
  } finally {
    input.value = '';
  }
}

async function addStarter() {
  const incoming = STARTER.topics.map((q) => ({ id: topicId(q.text), text: q.text, tags: starterTags(q) }));
  let merged;
  try {
    await changeBank((bank) => (merged = mergeTopics(bank, incoming)).bank);
  } catch (e) {
    const msg = e && e.message ? e.message : 'The starter questions could not be saved, so the bank is as it was. Try again, or free some space on this device.';
    if (app.view === 'topics') result([msg], 'error');
    else warn(msg);
    return;
  }
  if (app.view === 'topics') {
    result([merged.added === 0 ? `All ${STARTER.topics.length} starter questions are already in your bank.` : `${T.count(merged.added, 'starter question')} added. ${STARTER.label}.`]);
    renderTopics();
  } else {
    renderRound();
    byId('deal').focus();
  }
}

function shownTopics(tag = app.tagFilter) {
  return tag ? app.bank.filter((t) => t.tags.includes(tag)) : app.bank;
}

function renderTopics() {
  byId('topics-count').textContent = app.bank.length ? `${T.count(app.bank.length, 'topic')} on this device.` : 'No topics yet.';
  const src = byId('t-sources');
  src.replaceChildren(
    ...formats.topicSources.map((s) => {
      const a = el('a', { textContent: s.title });
      a.href = s.url;
      a.rel = 'noopener noreferrer';
      return el('li', {}, [a]);
    }),
  );
  const filter = byId('t-filter');
  const tags = tagCounts();
  if (app.tagFilter && !tags.some(([t]) => t === app.tagFilter)) app.tagFilter = '';
  filter.replaceChildren(new Option(`All topics, ${app.bank.length}`, '', false, app.tagFilter === ''), ...tags.map(([t, c]) => new Option(`Tagged ${t}, ${c}`, t, false, t === app.tagFilter)));
  filter.hidden = app.bank.length === 0;
  const list = byId('t-list');
  const shown = shownTopics();
  byId('t-download').disabled = shown.length === 0;
  list.replaceChildren(
    ...shown.map((t) => {
      const remove = el('button', { type: 'button', className: 'btn btn-quiet', textContent: 'Remove' });
      remove.setAttribute('aria-label', `Remove topic: ${t.text}`);
      remove.addEventListener('click', async () => {
        const at = app.bank.findIndex((x) => x.id === t.id);
        /** @type {any} */
        let removed = null;
        try {
          await changeBank((bank) => {
            const without = removeTopic(bank, t.text);
            removed = without.removed;
            return without.bank;
          });
        } catch (e) {
          result([e && e.message ? e.message : 'That topic could not be removed. Reload the page and try again.'], 'error');
          return;
        }
        renderTopics();
        byId(filter.hidden ? 't-paste' : 't-filter').focus();
        if (!removed) {
          toast('That topic was already gone.');
          return;
        }
        toast('Topic removed.', async (event) => {
          try {
            await changeBank((bank) => restoreTopic(bank, removed, at));
          } catch (e) {
            result([e && e.message ? e.message : 'That topic could not be put back. Reload the page and add it again.'], 'error');
            return;
          }
          renderTopics();
          const index = shownTopics().findIndex((topic) => topic.text === removed.text);
          focusAfterUndo(list.children[index]?.querySelector('button') ?? filter, event);
        });
      });
      return el('li', {}, [el('div', {}, [el('span', { textContent: t.text }), el('div', { className: 'tags' }, t.tags.map((g) => el('span', { className: 'tag', textContent: g })))]), remove]);
    }),
  );
  list.hidden = shown.length === 0;
  byId('t-empty').hidden = app.bank.length > 0;
}

// Log -------------------------------------------------------------------------------------------------------------

// The line in the Log's Keep a copy section (D41). Until the browser agrees to keep Prepdraw's data it may clear all
// of it on its own; the page's own text is the 'may-clear' line, so it shows whenever the answer is not known.
const KEEP_TEXT = Object.freeze({
  'may-clear':
    'Your browser may clear the log, your topics and every recording on its own, all at once, when the device runs short of space or Prepdraw has not been opened for a while. Opening Prepdraw often, or installing it as an app, makes that less likely, and a downloaded copy keeps it safe.',
  kept: 'This browser has agreed to keep the log, your topics and your recordings, so they are much less likely to be cleared, even when the device runs short of space. A downloaded copy is still a good backup.',
});

function renderKeep(state) {
  const line = byId('keep-state');
  line.dataset.state = state === 'kept' ? 'kept' : 'may-clear';
  line.textContent = state === 'kept' ? KEEP_TEXT.kept : KEEP_TEXT['may-clear'];
}

/**
 * Asks the browser to keep the data, after the student has saved something. Never awaited by the caller: in a
 * browser that shows a prompt (Firefox) the answer waits for the student, and a save must not wait with it.
 */
function askToKeep() {
  app.store.keep.ask().then(renderKeep, () => {});
}

let logRead = 0;
/** What the rows of the Log show: the rounds, and which of them have a recording. */
const logRows = () => app.rounds.map((r) => `${r.id} ${app.recordingIds.has(r.id)}`).join();

/** Draws the Log at once, and again if another tab has saved or deleted rounds or recordings since. */
async function renderLog() {
  drawLog();
  const drawn = logRows();
  const read = ++logRead;
  try {
    const rounds = await app.store.rounds.list();
    const recordings = app.store.recordings ? await app.store.recordings.list() : [];
    if (read !== logRead) return;
    app.rounds = rounds;
    app.recordingIds = new Set(recordings.map((rec) => rec.roundId));
  } catch (e) {
    warn(e && e.message ? e.message : MESSAGES.unavailable);
    return;
  }
  if (logRows() !== drawn) drawLog();
}

function logNote(r) {
  if (!r.notes) return null;
  const p = el('p', { className: 'muted small', textContent: r.notes });
  if (r.notes.length <= 160) return p;
  const preview = r.notes.slice(0, 157) + '...';
  const btn = el('button', { id: `note-${r.id}`, type: 'button', className: 'btn btn-quiet' });
  const show = (expanded) => {
    p.textContent = expanded ? r.notes : preview;
    btn.textContent = expanded ? 'Show less' : 'Show full note';
    btn.setAttribute('aria-expanded', String(expanded));
    btn.setAttribute('aria-label', `${btn.textContent} for the round on ${T.localDateTime(r.at)}`);
  };
  // Keep the same round open when the Log redraws, without saving a display choice in the round.
  show(document.getElementById(btn.id)?.getAttribute('aria-expanded') === 'true');
  btn.addEventListener('click', () => show(btn.getAttribute('aria-expanded') !== 'true'));
  return el('div', {}, [p, btn]);
}

/** Keep the disclosure itself mounted across Log refreshes so it stays open and keeps keyboard focus. */
function drawCategoryTrend(groups) {
  const panel = byId('category-trend');
  const rows = byId('category-rows');
  const focused = panel.contains(document.activeElement);
  panel.hidden = groups.length === 0;
  if (panel.hidden) {
    if (focused) focusTitle('log-title');
    panel.open = false;
    rows.replaceChildren();
    return;
  }
  const [older, newer] = groups;
  byId('category-caption').textContent = 'Average self-scores by category, older and newer scored rounds';
  byId('category-older').textContent = older.size === 1 ? 'Older round' : `Older ${older.size}`;
  byId('category-newer').textContent = newer.size === 1 ? 'Newer round' : `Newer ${newer.size}`;
  const labels = new Map(formats.ballot.categories.map(({ id, label }) => [id, label]));
  // Keep earlier ballot categories readable, just as in each round's Scores.
  for (const group of groups) {
    for (const id of group.scores.keys()) if (!labels.has(id)) labels.set(id, id);
  }
  const cell = (group, id) => {
    const score = group.scores.get(id);
    if (!score) return el('td', { className: 'muted small', textContent: 'Not scored' });
    const td = el('td', { textContent: score.average.toFixed(1) });
    if (score.count < group.size) td.append(el('span', { className: 'muted small', textContent: T.count(score.count, 'score') }));
    return td;
  };
  rows.replaceChildren(...Array.from(labels, ([id, label]) =>
    el('tr', {}, [el('th', { scope: 'row', textContent: label }), cell(older, id), cell(newer, id)]),
  ));
}

function drawLog() {
  const rounds = app.rounds;
  byId('log-count').textContent = rounds.length ? `${T.count(rounds.length, 'round')}, kept on this device.` : '';
  byId('log-empty').hidden = rounds.length > 0;
  byId('log-table').hidden = rounds.length === 0;
  const rejected = app.store.rounds.rejected;
  if (rejected) warn(`${T.count(rejected, 'saved round')} could not be read and ${rejected === 1 ? 'is' : 'are'} not shown. The rest of the log is safe; download a copy below to keep it.`);
  const tr = trend(rounds);
  const scored = tr.points.filter((p) => p.average !== null);
  byId('log-trend').hidden = scored.length === 0;
  const words = { up: 'Your newer rounds score higher than your older ones.', down: 'Your newer rounds score lower than your older ones.', flat: 'Your overall average is steady.' };
  byId('trend-title').textContent = `Average self-score, last ${T.count(tr.points.length, 'round')}`;
  byId('trend-points').replaceChildren(
    ...tr.points.map((p) => el('li', {}, [el('b', { textContent: p.average === null ? 'none' : p.average.toFixed(1) }), el('span', { className: 'muted small', textContent: T.localDate(p.at) })])),
  );
  byId('trend-direction').textContent = tr.direction ? `${words[tr.direction]} Oldest first.` : 'Oldest first.';
  drawCategoryTrend(tr.groups);
  const body = byId('log-rows');
  const focusedControl = body.querySelector(':focus')?.id;
  body.replaceChildren(
    ...rounds.map((r) => {
      const avg = roundAverage(r);
      const outcome = T.speechOutcome(r);
      const del = el('button', { id: `log-delete-${r.id}`, type: 'button', className: 'btn btn-quiet', textContent: 'Delete' });
      del.setAttribute('aria-label', `Delete the round on ${T.localDateTime(r.at)}`);
      del.addEventListener('click', async () => {
        // Its recording goes with it; both come back on Undo.
        const rec = await getRecording(r.id);
        try {
          await app.store.rounds.remove(r.id);
        } catch (e) {
          warn(`That round could not be deleted: ${e && e.message ? e.message : 'storage did not answer'}. Reload the page and try again.`);
          return;
        }
        app.rounds = app.rounds.filter((x) => x.id !== r.id);
        app.recordingIds.delete(r.id);
        if (app.playing && app.playing.id === r.id) closeLogPlayer();
        renderLog();
        focusTitle('log-title');
        toast('Round deleted.', async (event) => {
          try {
            const back = await app.store.rounds.add(r);
            app.rounds = [...app.rounds, back].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
            if (rec && app.store.recordings) {
              await app.store.recordings.put(rec);
              app.recordingIds.add(r.id);
            }
          } catch (e) {
            warn(e && e.message ? e.message : MESSAGES.quota);
          }
          renderLog();
          focusAfterUndo(document.getElementById(`log-delete-${r.id}`) ?? byId('log-title'), event);
        });
      });
      const listen = app.recordingIds.has(r.id) ? el('button', { id: `log-listen-${r.id}`, type: 'button', className: 'btn btn-quiet', textContent: 'Listen' }) : null;
      if (listen) {
        listen.setAttribute('aria-label', `Listen to the recording of the round on ${T.localDateTime(r.at)}`);
        listen.addEventListener('click', () => openLogPlayer(r));
      }
      const cell = (label, children, cls = '') => {
        // One wrapper per cell, so the phone layout (label beside value) keeps each value in one column.
        const td = el('td', { className: cls }, [el('div', { className: 'cell' }, children)]);
        td.dataset.label = label;
        return td;
      };
      const row = el('tr', {}, [
        cell('Date', [el('time', { dateTime: r.at, textContent: T.localDateTime(r.at) })]),
        cell('Format', [r.format.name]),
        cell('Topic', [el('span', { textContent: r.topic }), r.demo ? ' ' : null, r.demo ? el('span', { className: 'tag', textContent: 'Demo data' }) : null, logNote(r)], 'topic'),
        cell('Prep', [T.mmss(Math.round(r.prepUsedMs / 1000))]),
        cell('Speech', [T.mmss(Math.floor(r.speechMs / 1000)), outcome.tone === 'within' ? null : el('span', { className: 'over', textContent: ` ${outcome.text}` })]),
        cell('Score', avg === null ? ['Not scored'] : [avg.toFixed(1), scoreDetails(r)]),
        cell('', [listen, del], 'row-actions'),
      ]);
      if (r.demo) row.querySelector('.tag').dataset.tone = 'demo';
      if (r.id === app.highlight) row.dataset.new = 'true';
      return row;
    }),
  );
  if (focusedControl) document.getElementById(focusedControl)?.focus();
}

function scoreDetails(r) {
  const { categories, scale } = formats.ballot;
  const summary = el('summary', { id: `log-summary-${r.id}`, textContent: 'Scores' });
  summary.setAttribute('aria-label', `Scores for the round on ${T.localDateTime(r.at)}`);
  const item = (label, value) => el('li', { textContent: `${label}: ${value == null ? 'Not scored' : `${value} out of ${scale.max}`}` });
  const items = categories.map(({ id, label }) => item(label, r.scores[id]));
  // Older categories still count towards the average, even when only their ids remain.
  for (const [id, value] of Object.entries(r.scores)) {
    if (value !== null && !categories.some((c) => c.id === id)) items.push(item(id, value));
  }
  const id = `log-scores-${r.id}`;
  const open = document.getElementById(id)?.hasAttribute('open') ?? false;
  return el('details', { id, open }, [summary, el('ul', {}, items)]);
}

// Export and Delete all ------------------------------------------------------------------------------------------

// Counts each reset of the room (a wipe here or in another tab), so a write or a motion that started before it can
// tell it is stale and leave the fresh state alone.
let generation = 0;

/**
 * Drops everything the room holds in memory, back to a fresh visit: the round, its timers and recording, the bank,
 * the log and the settings. Writes nothing to storage; the caller knows what the storage already holds.
 */
function resetRoom() {
  generation += 1;
  byId('loading').hidden = true;
  recordingAttempt += 1;
  logRead += 1;
  bankRead += 1;
  stopTicker();
  if (app.decisionTicker) app.decisionTicker.stop();
  app.decisionTicker = null;
  // The round goes before the recorder stops, so its final slice is not kept: everything is being deleted.
  app.round = null;
  if (app.recorder) {
    app.recorder.rec.stop().catch(() => undefined);
    app.recorder = null;
  }
  app.undo = null;
  byId('toast').hidden = true;
  byId('wipe-confirm').hidden = true;
  byId('wipe-result').hidden = true;
  closeLogPlayer();
  loadAudio('ballot-audio', 'ballotUrl', null);
  app.bank = [];
  app.rounds = [];
  app.recordingIds = new Set();
  app.highlight = '';
  app.settings = { ...DEFAULT_SETTINGS };
  app.unsavedSettings = { seen: null, patch: {} };
  applyLook();
  byId('format-list').dataset.built = 'false';
  byId('s-record-problem').hidden = true;
  renderRecLine();
  if (document.fullscreenElement) document.exitFullscreen().catch(() => undefined);
}

/** Notice ids already acted on: the channel and the storage event can carry the same one. */
const wipeNotices = new Set();
/** Notices that arrived while the room was still opening, replayed once it is up. */
const pendingWipes = [];
let opening = true;

/** Another tab is deleting everything, or has: this tab's round, timers and copies go too, without writing back. */
function otherTabWiped(id) {
  if (typeof id !== 'string' || wipeNotices.has(id)) return;
  if (opening) {
    pendingWipes.push(id);
    return;
  }
  const [state, token] = id.split(':');
  if (!token || !['start', 'done', 'partial'].includes(state)) return;
  wipeNotices.add(id);
  // A tab opened during deletion may see only the outcome. Reset once per deletion, whichever arrives first.
  const start = `start:${token}`;
  if (state === 'start' || !wipeNotices.has(start)) {
    wipeNotices.add(start);
    resetRoom();
    app.store.forgetTab();
    renderRound();
    drawLog();
    renderTopics();
    if (app.view === 'settings') renderSettings();
  }
  if (state === 'done') {
    renderOffline('removed');
    toast('Everything was deleted in another tab.', null, 8000);
  } else if (state === 'partial') {
    renderOffline('failed');
    toast('Another tab could not delete everything. Try Delete all again.', null, 8000);
  } else toast('Another tab is deleting everything.', null, 8000);
}

/** Hands a file to the browser's downloads; nothing leaves the device. */
function download(name, content, type) {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = el('a', { download: name, className: 'visually-hidden', textContent: name });
  a.href = url;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function showResult(id, text, tone = '') {
  const box = byId(id);
  box.textContent = text;
  if (tone) box.dataset.tone = tone;
  else delete box.dataset.tone;
  box.hidden = !text;
}

async function exportLog(kind) {
  let rounds;
  try {
    rounds = await app.store.rounds.list();
  } catch (e) {
    showResult('export-result', `The log could not be read for the export: ${e && e.message ? e.message : 'storage did not answer'}. Nothing was changed; reload the page and try again.`, 'error');
    return;
  }
  if (rounds.length === 0) {
    showResult('export-result', 'There are no rounds to export yet. A round you score is added to the log.', 'caution');
    return;
  }
  const name = exportFileName(kind);
  try {
    if (kind === 'json') download(name, toJSON(rounds, { appVersion: formats.updated }), 'application/json');
    else download(name, toCSV(rounds, formats.ballot.categories), 'text/csv');
  } catch (e) {
    showResult('export-result', `The file could not be made: ${e && e.message ? e.message : 'an unknown problem'}. Your log is untouched; try again.`, 'error');
    return;
  }
  showResult('export-result', `Your browser is saving ${name}, with ${T.count(rounds.length, 'round')}. Look in your downloads folder.`);
}

async function askWipe() {
  const c = await app.store.counts();
  const parts = [T.count(c.rounds, 'round'), T.count(c.recordings, 'recording'), T.count(c.topics, 'topic')];
  byId('wipe-what').textContent = `This deletes ${parts.join(', ')}, your settings, any round in progress and the offline copy from this browser. It cannot be undone.`;
  byId('wipe-confirm').hidden = false;
  showResult('wipe-result', '');
  byId('wipe-no').focus();
}

async function wipe() {
  byId('wipe-confirm').hidden = true;
  // The other tabs are told first, then this room resets at once, before anything is awaited: a timer or a
  // recording that ends during the deletion must not save the round back into it.
  const token = Math.random().toString(36).slice(2);
  app.store.notifyWipe('start', token);
  resetRoom();
  const c = await app.store.counts();
  await app.recSaving;
  // A worker still saving its files would put them back after the caches are cleared; let it finish first.
  await Promise.race([app.offlineSettled, new Promise((ok) => setTimeout(ok, 3000))]);
  const result = await app.store.wipeAll();
  const workerGone = await forget();
  renderOffline(workerGone ? 'removed' : app.offline);
  renderLog();
  const failed = [...result.failed, ...(workerGone ? [] : ['the offline copy'])];
  app.store.notifyWipe(failed.length ? 'partial' : 'done', token);
  if (failed.length === 0) {
    showResult('wipe-result', `Everything Prepdraw kept in this browser is deleted: ${T.count(c.rounds, 'round')}, ${T.count(c.recordings, 'recording')}, ${T.count(c.topics, 'topic')}, your settings and the offline copy. Reload with a connection to use it offline again.`);
  } else if (failed.includes('the browser database')) {
    const other = failed.filter((name) => name !== 'the browser database');
    const more = other.length ? ` Also not cleared: ${other.join(', ')}.` : '';
    showResult('wipe-result', `Prepdraw cannot reach the browser database, so cannot tell what is there.${more} Clear this site's data to be sure.`, 'error');
  } else {
    showResult('wipe-result', `Some of it could not be deleted (${failed.join(', ')}). Close any other Prepdraw tab, reload this page and press Delete all again, or clear this site's data in your browser's settings.`, 'error');
  }
  focusTitle('log-title');
}

// Settings --------------------------------------------------------------------------------------------------------

function settingsSaved() {
  const s = byId('settings-saved');
  const message = T.settingsStatus(app.store.status.settings, app.unsavedSettings.patch);
  s.textContent = message;
  setTimeout(() => {
    if (s.textContent === message) s.textContent = '';
  }, 2500);
}

function parseMmss(text) {
  const m = /^\s*(\d{1,2})(?::([0-5]\d))?\s*$/.exec(text);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2] || 0);
}

function renderSettings() {
  for (const r of document.querySelectorAll('input[name="theme"]')) /** @type {HTMLInputElement} */ (r).checked = r.value === app.settings.theme;
  byId('s-motion').checked = app.settings.motion === 'reduce';
  byId('s-sound').checked = app.settings.sound;
  const blocked = recordingBlocked();
  byId('s-record').checked = app.settings.record && !blocked;
  byId('s-record').disabled = !!blocked;
  if (blocked) {
    byId('s-record-problem').textContent = blocked;
    byId('s-record-problem').hidden = false;
  }
  byId('s-decision').checked = app.settings.decisionCue;
  byId('s-decision-seconds').value = String(app.settings.decisionSeconds);
  byId('s-decision-seconds').disabled = !app.settings.decisionCue;
  byId('s-decision-hint').textContent = formats.practice.decision.text;
  // Milestone times read as the prep clock shows them, counting down, the same as the list beside the clock. They
  // are kept as seconds into prep (atSeconds), so a shorter or longer prep scales them (decision D27).
  const ref = formats.practice.prepReferenceSeconds;
  byId('s-prep-hint').textContent = `Each time is what the prep clock shows as it counts down from ${T.mmss(ref)}. A shorter or longer prep scales them, so ${T.mmss(ref - 720)} in a ${T.mmss(ref)} prep is ${T.mmss((ref - 720) / 2)} in a ${T.mmss(ref / 2)} prep. ${formats.practice.label}`;
  const box = byId('s-prep-cues');
  box.replaceChildren();
  prepCueSpecs().forEach((c, i) => {
    const time = el('input', { type: 'text', id: `s-cue-time-${i}`, value: T.mmss(ref - c.atSeconds), inputMode: 'numeric', autocomplete: 'off', maxLength: 5 });
    const label = el('input', { type: 'text', id: `s-cue-label-${i}`, value: c.label, autocomplete: 'off', maxLength: 80 });
    const onChange = () => saveCue(i, time.value, label.value);
    time.addEventListener('change', onChange);
    label.addEventListener('change', onChange);
    box.append(
      el('fieldset', { className: 'cue-edit' }, [
        el('legend', { textContent: `Milestone ${i + 1}` }),
        el('div', { className: 'field' }, [el('label', { htmlFor: `s-cue-time-${i}`, textContent: 'Time left' }), time]),
        el('div', { className: 'field' }, [el('label', { htmlFor: `s-cue-label-${i}`, textContent: 'What should be done by then' }), label]),
      ]),
    );
  });
}

function saveCue(i, timeText, labelText) {
  const problem = byId('s-prep-problem');
  const ref = formats.practice.prepReferenceSeconds;
  const left = parseMmss(timeText);
  const max = ref - 1;
  if (left === null || left < 1 || left > max) {
    problem.textContent = `Write the time the prep clock shows, in minutes and seconds like 18:00, from 0:01 to ${T.mmss(max)}.`;
    problem.hidden = false;
    return;
  }
  const label = labelText.trim();
  if (!label) {
    problem.textContent = 'Each milestone needs a few words saying what should be done by then.';
    problem.hidden = false;
    return;
  }
  problem.hidden = true;
  const cues = prepCueSpecs().map((c, k) => (k === i ? { ...c, atSeconds: ref - left, label } : c));
  saveSettings({ prepCues: cues });
  // Tidy the two fields in place; rebuilding the editor here would take focus from the field Tab just moved to.
  byId(`s-cue-time-${i}`).value = T.mmss(left);
  byId(`s-cue-label-${i}`).value = label;
  settingsSaved();
}

function bindSettings() {
  for (const r of document.querySelectorAll('input[name="theme"]')) {
    r.addEventListener('change', () => {
      saveSettings({ theme: /** @type {HTMLInputElement} */ (r).value });
      applyLook();
      settingsSaved();
    });
  }
  byId('s-motion').addEventListener('change', () => {
    saveSettings({ motion: byId('s-motion').checked ? 'reduce' : 'system' });
    applyLook();
    settingsSaved();
  });
  byId('s-sound').addEventListener('change', () => {
    saveSettings({ sound: byId('s-sound').checked });
    byId('loading').hidden = true;
    if (app.settings.sound) {
      sound.unlock();
      sound.tone('cue');
    }
    settingsSaved();
  });
  byId('s-record').addEventListener('change', async () => {
    const box = byId('s-record');
    const problem = byId('s-record-problem');
    const say = (text) => {
      problem.textContent = text;
      problem.hidden = !text;
    };
    if (!box.checked) {
      saveSettings({ record: false });
      const active = app.recorder || app.round?.recording === 'starting';
      finishRecording();
      const note = active ? RECORDING_STOPPED : '';
      if (active) setRecording('stopped', note);
      say(note);
      settingsSaved();
      return;
    }
    const blocked = recordingBlocked();
    if (blocked) {
      box.checked = false;
      say(blocked);
      return;
    }
    // The one moment Prepdraw asks for the microphone: the speaker has just turned recording on.
    box.disabled = true;
    const started = generation;
    try {
      await checkMicrophone();
      if (started !== generation) return;
      saveSettings({ record: true });
      say('');
      settingsSaved();
      askToKeep();
    } catch (e) {
      if (started !== generation) return;
      box.checked = false;
      saveSettings({ record: false });
      say(micProblem(e));
    } finally {
      box.disabled = false;
    }
  });
  byId('s-decision').addEventListener('change', () => {
    saveSettings({ decisionCue: byId('s-decision').checked });
    renderSettings();
    settingsSaved();
  });
  byId('s-decision-seconds').addEventListener('change', () => {
    const n = Math.round(Number(byId('s-decision-seconds').value));
    if (Number.isFinite(n) && n >= 10 && n <= 300) {
      saveSettings({ decisionSeconds: n });
      settingsSaved();
    }
    renderSettings();
  });
  byId('s-prep-reset').addEventListener('click', () => {
    saveSettings({ prepCues: null });
    byId('s-prep-problem').hidden = true;
    renderSettings();
    settingsSaved();
  });
}

// Keys and wiring -------------------------------------------------------------------------------------------------

function onKey(e) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  // A key held down repeats, and each step moves the focus to the next button. Only a new press counts, or one long
  // press on Finish prep would also start the speech and stop it.
  if (e.repeat && (e.key === ' ' || e.key === 'Enter') && e.target instanceof Element && e.target.closest('button')) {
    e.preventDefault();
    return;
  }
  if (typingInto(e.target, e.key)) return;
  if (app.view !== 'round' || app.busy) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const p = phase();
  if (e.repeat) {
    if (k === ' ' && (p === 'prep' || p === 'speech')) e.preventDefault();
    return;
  }
  let handled = true;
  if (p === 'setup' && k === 'd' && !byId('deal').disabled) deal();
  else if (p === 'draw' && /^[1-9]$/.test(k) && Number(k) <= app.round.cards.length) choose(Number(k) - 1);
  else if (p === 'draw' && k === 'r') redeal();
  else if (p === 'prep' && k === ' ') togglePause();
  else if (p === 'prep' && k === 's') finishPrep();
  else if (p === 'speech' && k === ' ') {
    if (app.round.speech.status === 'idle') startSpeaking();
    else stopSpeaking();
  } else if (p === 'speech' && k === 'f') toggleFullscreen();
  else handled = false;
  if (handled) e.preventDefault();
}

function redeal() {
  if (phase() !== 'draw' || app.busy) return;
  // Check first: when the bank can no longer fill the format, the dealt cards stay on the table and still work, and
  // the reason is shown here, beside Deal again, not on the hidden setup screen.
  const plan = planDeal();
  if (!plan.cards) {
    const p = byId('redeal-problem');
    p.textContent = shortBankText(plan, 'draw');
    p.hidden = false;
    // On a phone the cards fill the screen and the notice sits below them; bring it into view, clear of the toast.
    p.scrollIntoView({ block: 'center' });
    return;
  }
  deal(plan);
}

/** After the tab was hidden or the laptop slept: re-anchor the clock and redraw at once. */
function wake() {
  clock.resync();
  if (app.view === 'topics' && !document.hidden) refreshTopics();
  const r = app.round;
  if (!r) return;
  if (app.ticker && r.phase === 'prep' && app.ticker.kind === 'prep') app.ticker.update(r.prep);
  if (app.ticker && r.phase === 'speech' && app.ticker.kind === 'speech') app.ticker.update(r.speech);
  if (app.decisionTicker && r.phase === 'draw' && r.decision) app.decisionTicker.update(r.decision);
}

function wire() {
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) wake();
  });
  window.addEventListener('focus', wake);
  window.addEventListener('pageshow', wake);
  document.addEventListener('resume', wake);
  window.addEventListener('storage', (e) => {
    // Another tab saved settings or deleted everything: its choice is the newer one.
    if (e.key === null || e.key === `${PREFIX}settings`) app.unsavedSettings = { seen: null, patch: {} };
    if (app.round && app.store.current.taken(e.key)) saveRound();
  });
  byId('deal').addEventListener('click', () => deal());
  byId('empty-starter').addEventListener('click', () => addStarter());
  byId('draw-from').addEventListener('change', () => {
    saveSettings({ drawFrom: byId('draw-from').value });
    byId('deal-problem').hidden = true;
  });
  for (const id of ['c-draw', 'c-prep', 'c-speech', 'c-grace']) byId(id).addEventListener('change', readCustom);
  byId('redeal').addEventListener('click', redeal);
  byId('change-format').addEventListener('click', () => {
    if (app.decisionTicker) app.decisionTicker.stop();
    app.decisionTicker = null;
    app.round = null;
    saveRound();
    renderRound();
    focusTitle('setup-title');
  });
  byId('prep-pause').addEventListener('click', togglePause);
  byId('prep-finish').addEventListener('click', finishPrep);
  byId('prep-abandon').addEventListener('click', () => abandon('abandon'));
  bindOutline();
  byId('speech-start').addEventListener('click', startSpeaking);
  byId('speech-stop').addEventListener('click', stopSpeaking);
  byId('speech-full').addEventListener('click', (e) => {
    toggleFullscreen();
    // A mouse click leaves the focus here, and Space would then press this button again. Give the key back to Start or
    // Stop, which say Space. A click made with the keyboard (detail 0) keeps its focus.
    if (e.detail > 0) byId(app.round && app.round.speech.status === 'running' ? 'speech-stop' : 'speech-start').focus();
  });
  byId('speech-abandon').addEventListener('click', () => abandon('abandon'));
  byId('b-notes').addEventListener('input', () => {
    if (phase() !== 'ballot') return;
    app.round = R.setBallot(app.round, setNotes(app.round.ballot, byId('b-notes').value));
    saveRound();
  });
  byId('ballot-save').addEventListener('click', saveBallot);
  byId('ballot-discard').addEventListener('click', () => abandon('discard'));
  byId('t-add').addEventListener('click', addPasted);
  byId('t-file').addEventListener('change', addFile);
  byId('t-starter').addEventListener('click', addStarter);
  byId('t-filter').addEventListener('change', () => {
    app.tagFilter = byId('t-filter').value;
    renderTopics();
  });
  byId('t-download').addEventListener('click', async () => {
    const tag = app.tagFilter;
    if (!(await refreshTopics())) return;
    const shown = shownTopics(tag);
    if (!shown.length) return result([tag ? `No topics are tagged ${tag} now, so nothing was downloaded.` : 'There are no topics yet, so nothing was downloaded.']);
    download('prepdraw-topics.txt', shown.map((t) => t.text).join('\n') + '\n', 'text/plain;charset=utf-8');
  });
  byId('toast-undo').addEventListener('click', async (event) => {
    const undo = app.undo;
    app.undo = null;
    byId('toast').hidden = true;
    if (undo) await undo(event);
  });
  byId('ballot-rec-download').addEventListener('click', async () => {
    const rec = await getRecording(app.round && app.round.id);
    if (rec) download(recordingName(rec, app.round.startedAt), rec.blob, rec.mime);
  });
  byId('ballot-rec-delete').addEventListener('click', () => {
    if (!app.round) return;
    const id = app.round.id;
    deleteRecording(id, async (event) => {
      if (app.round && app.round.id === id) {
        await renderBallotRecording();
        if (event && !byId('ballot-audio').hidden) focusAfterUndo(byId('ballot-audio'), event);
      }
    });
  });
  byId('log-rec-download').addEventListener('click', async () => {
    const round = app.playing;
    const rec = round ? await getRecording(round.id) : null;
    if (rec) download(recordingName(rec, round.at), rec.blob, rec.mime);
  });
  byId('log-rec-delete').addEventListener('click', () => {
    const round = app.playing;
    if (!round) return;
    closeLogPlayer();
    deleteRecording(round.id, async () => {
      renderLog();
      focusTitle('log-title');
    });
  });
  byId('log-player-close').addEventListener('click', () => {
    closeLogPlayer();
    focusTitle('log-title');
  });
  byId('export-json').addEventListener('click', () => exportLog('json'));
  byId('export-csv').addEventListener('click', () => exportLog('csv'));
  byId('wipe').addEventListener('click', askWipe);
  byId('wipe-no').addEventListener('click', () => {
    byId('wipe-confirm').hidden = true;
    byId('wipe').focus();
  });
  byId('wipe-yes').addEventListener('click', wipe);
  bindSettings();
}

async function boot() {
  window.addEventListener('storage', (e) => {
    if (e.key === `${PREFIX}wipe` && e.newValue) {
      let notice;
      try {
        notice = JSON.parse(e.newValue);
      } catch {
        notice = e.newValue;
      }
      otherTabWiped(notice);
    }
  });
  let storage = null;
  let session = null;
  let idb = null;
  let cacheStorage = null;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  try {
    session = window.sessionStorage;
  } catch {
    session = null;
  }
  try {
    idb = window.indexedDB || null;
  } catch {
    idb = null;
  }
  try {
    cacheStorage = window.caches || null;
  } catch {
    cacheStorage = null;
  }
  let storageManager = null;
  try {
    storageManager = navigator.storage || null;
  } catch {
    storageManager = null;
  }
  let broadcast = null;
  try {
    broadcast = typeof window.BroadcastChannel === 'function' ? window.BroadcastChannel : null;
  } catch {
    broadcast = null;
  }
  app.store = await openStore({ storage, session, indexedDB: idb, caches: cacheStorage, storageManager, broadcast, onWipe: otherTabWiped });
  app.settings = normalizeSettings(app.store.settings.get(DEFAULT_SETTINGS));
  applyLook();
  if (app.store.status.temporary) warn(MESSAGES.unavailable);
  else if (app.store.status.settings === 'memory') warn('This browser cannot save settings or the round in progress. Keep this page open until you save the round.');
  else if (app.store.status.mergeProblem) warn(app.store.status.mergeProblem);
  try {
    app.bank = await app.store.topics.list();
    app.rounds = await app.store.rounds.list();
    app.roundsLoaded = true;
  } catch (e) {
    warn(e && e.message ? e.message : MESSAGES.unavailable);
  }
  // A delete-all that started while this tab opened leaves nothing to go back to, and restoring would save it again.
  if (!pendingWipes.length) app.round = R.restoreRound(app.store.current.get(finished), formats.ballot.categories);
  // A recording cannot carry on across a reload; what it kept up to then stays with the round.
  if (app.round && (app.round.recording === 'on' || app.round.recording === 'starting')) app.round = { ...app.round, recording: 'interrupted' };
  await sweepRecordings();
  byId('notice').textContent = formats.notice;
  wire();
  opening = false;
  for (const id of pendingWipes) otherTabWiped(id);
  route();
  // On another screen the clocks and announcements still run. Tones wait for a gesture below.
  if (app.view !== 'round') {
    if (phase() === 'prep') renderPrep();
    if (phase() === 'speech') renderSpeech();
    if (phase() === 'draw') startDecisionTicker();
  }
  // Only reads whether the browser has agreed to keep the data; the request waits for a save (D41).
  app.store.keep.state().then(renderKeep);
  document.documentElement.dataset.ready = 'true';
  waitForSound();
  if (app.round && loggedCopies(app.round).length) toast('This round is already in the Log, but this copy is different. Saving it keeps both.', null, 8000);
  if (pendingWipes.length) return;
  renderOffline('checking');
  app.offlineSettled = keepOffline();
  // A wipe while the worker answers has already said the copy is removed; a late answer must not overwrite that.
  const started = generation;
  const offline = await app.offlineSettled;
  if (started === generation) renderOffline(offline);
}

/** The Offline line in Settings, and data-offline on the page for the tests. */
function renderOffline(state) {
  app.offline = state;
  document.documentElement.dataset.offline = state;
  byId('s-offline-state').textContent = OFFLINE_TEXT[state] || OFFLINE_TEXT.failed;
}

boot().catch((e) => {
  const loading = document.getElementById('loading');
  if (loading) loading.hidden = true;
  warn(`Prepdraw could not start: ${e && e.message ? e.message : 'an unknown problem'}. Your saved rounds are not touched; reload the page to try again.`);
  document.documentElement.dataset.ready = 'error';
});
