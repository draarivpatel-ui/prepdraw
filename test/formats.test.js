import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REQUIRED_RULES,
  customPreset,
  getPreset,
  listPresets,
  prepCuesFor,
  ruleInfo,
  signalLabel,
  speechCuesFor,
  speechStanding,
  validateFormats,
} from '../src/engine/formats.js';
import { loadFormats } from './helpers/formats.js';

const formats = loadFormats();

test('formats.json passes its schema', () => {
  const { ok, errors } = validateFormats(formats);
  assert.deepEqual(errors, []);
  assert.equal(ok, true);
});

test('the six league presets from APP-PLAN are all there, named after their sources', () => {
  assert.deepEqual(
    formats.presets.map((p) => p.id),
    ['uil-informative', 'uil-persuasive', 'nsda-usx', 'nsda-ix', 'tfa-usx', 'tfa-ix'],
  );
  // TFA's own constitution names the divisions "United States and International", not Domestic and Foreign.
  assert.ok(formats.presets.filter((p) => p.league === 'TFA').every((p) => /United States|International/.test(p.name)));
});

test('every preset names a source with an https URL, a version and a read time', () => {
  for (const p of formats.presets) {
    const s = formats.sources[p.source];
    assert.ok(s, `${p.id} has a source`);
    assert.match(s.url, /^https:\/\//);
    assert.ok(s.version.length > 0);
    assert.match(s.read, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/, `${p.id} source read time`);
  }
});

test('every verified rule quotes its source; every other rule says why it is not', () => {
  for (const p of formats.presets) {
    for (const [name, r] of Object.entries(p.rules)) {
      if (r.status === 'verified') assert.ok(typeof r.quote === 'string' && r.quote.length > 20, `${p.id}.${name} quote`);
      else assert.ok(r.quote === null && typeof r.text === 'string' && r.text.length > 0, `${p.id}.${name} explains itself`);
    }
    for (const name of REQUIRED_RULES) assert.ok(p.rules[name], `${p.id} has ${name}`);
  }
});

test('the numbers match the rule sources read for this build', () => {
  const table = {
    'uil-informative': [5, 1, 1800, 420, 'finish-sentence', 0],
    'uil-persuasive': [5, 1, 1800, 420, 'finish-sentence', 0],
    'nsda-usx': [3, 1, 1800, 420, 'grace', 30],
    'nsda-ix': [3, 1, 1800, 420, 'grace', 30],
    'tfa-usx': [3, 1, 1800, 420, 'grace', 30],
    'tfa-ix': [3, 1, 1800, 420, 'grace', 30],
  };
  for (const [id, want] of Object.entries(table)) {
    const p = getPreset(formats, id);
    assert.deepEqual([p.draw, p.choose, p.prepSeconds, p.speechMaxSeconds, p.overtimeMode, p.graceSeconds], want, id);
    assert.equal(p.runnable, true);
  }
});

test('the quotes say what the numbers say', () => {
  const quote = (id, rule) => formats.presets.find((p) => p.id === id).rules[rule].quote;
  assert.match(quote('uil-informative', 'draw'), /draw five topics, select one and have thirty minutes/);
  assert.match(quote('uil-informative', 'speechMaxSeconds'), /not be longer than seven minutes/);
  assert.match(quote('nsda-usx', 'draw'), /draws three questions and chooses one/);
  assert.match(quote('nsda-usx', 'speechMaxSeconds'), /seven minutes with a 30-second/);
  assert.match(quote('tfa-ix', 'draw'), /draw three topics, choose one/);
  assert.match(quote('tfa-ix', 'speechMaxSeconds'), /seven minutes maximum with a thirty-second grace period/);
});

test('the validator catches a verified rule without a quote', () => {
  const bad = loadFormats();
  bad.presets[0].rules.draw.quote = null;
  const { ok, errors } = validateFormats(bad);
  assert.equal(ok, false);
  assert.ok(errors.some((e) => /exact sentence/.test(e)));
});

test('the validator catches a verified rule whose source was never read', () => {
  const bad = loadFormats();
  bad.sources['uil-ccr'].read = null;
  assert.ok(validateFormats(bad).errors.some((e) => /no read date/.test(e)));
});

test('an unverified preset must say so and must not claim a quote', () => {
  const bad = loadFormats();
  const p = bad.presets[2];
  p.rules.draw.status = 'unverified';
  assert.ok(validateFormats(bad).errors.some((e) => /status is verified but a required rule is not/.test(e)));
  p.status = 'unverified';
  assert.ok(validateFormats(bad).errors.some((e) => /only a verified rule may carry a quote/.test(e)));
  p.rules.draw.quote = null;
  assert.deepEqual(validateFormats(bad).errors, []);
});

test('the validator catches broken URLs, ids, numbers and dates', () => {
  const bad = loadFormats();
  bad.sources['nsda-manual'].url = 'http://example.org/manual';
  bad.presets[1].id = 'UIL Persuasive';
  bad.presets[3].rules.prepSeconds.value = -30;
  bad.presets[4].rules.choose.value = 9;
  bad.sources['tfa-constitution'].read = '27 Oct 2026';
  const errors = validateFormats(bad).errors.join('\n');
  assert.match(errors, /nsda-manual needs an https url/);
  assert.match(errors, /id must be lower-case/);
  assert.match(errors, /value must be a whole number/);
  assert.match(errors, /cannot choose more topics than are drawn/);
  assert.match(errors, /read must be null or a UTC time/);
  assert.equal(validateFormats(null).ok, false);
});

test('a preset with an unreadable source is listed but cannot run', () => {
  const data = loadFormats();
  const p = data.presets[5];
  p.status = 'unverified';
  for (const name of ['draw', 'choose', 'prepSeconds', 'speechMaxSeconds']) p.rules[name] = { value: null, status: 'unverified', quote: null };
  assert.deepEqual(validateFormats(data).errors, []);
  assert.equal(getPreset(data, p.id).runnable, false);
  assert.equal(ruleInfo(data, p.id, 'draw').warning, data.unverifiedText);
});

test('Custom takes the user numbers within limits and the defaults otherwise', () => {
  assert.deepEqual(
    [customPreset(formats, {}).draw, customPreset(formats, {}).prepSeconds, customPreset(formats, {}).speechMaxSeconds],
    [3, 1800, 420],
  );
  const c = customPreset(formats, { draw: 99, prepSeconds: 5, speechMaxSeconds: 300.4, graceSeconds: 15 });
  assert.equal(c.draw, 10);
  assert.equal(c.prepSeconds, 60);
  assert.equal(c.speechMaxSeconds, 300);
  assert.equal(c.overtimeMode, 'grace');
  assert.equal(customPreset(formats, { draw: Number.NaN }).draw, 3);
  assert.equal(customPreset(formats, { graceSeconds: 0 }).overtimeMode, 'finish-sentence');
  assert.equal(listPresets(formats).at(-1).kind, 'custom');
});

test('prep milestones sit at 5, 12, 22 and 27 minutes of a 30-minute prep and scale with shorter prep', () => {
  const p = getPreset(formats, 'uil-persuasive');
  assert.deepEqual(prepCuesFor(formats, p).map((c) => c.atMs / 1000), [300, 720, 1320, 1620]);
  const short = customPreset(formats, { prepSeconds: 900 });
  assert.deepEqual(prepCuesFor(formats, short).map((c) => c.atMs / 1000), [150, 360, 660, 810]);
});

test('speech signals fit the speech length; grace end only where the rules give grace', () => {
  const uil = speechCuesFor(formats, getPreset(formats, 'uil-informative'));
  assert.deepEqual(uil.map((c) => c.label), ['6 minutes left', '5 minutes left', '4 minutes left', '3 minutes left', '2 minutes left', '1 minute left', '30 seconds left', 'Time']);
  const tfa = speechCuesFor(formats, getPreset(formats, 'tfa-usx'));
  assert.equal(tfa.at(-1).id, 'grace-end');
  assert.equal(tfa.at(-1).atMs, 450_000);
  const five = speechCuesFor(formats, customPreset(formats, { speechMaxSeconds: 300 }));
  assert.equal(five[0].label, '4 minutes left');
  assert.equal(signalLabel(90), '1:30 left');
});

test('speech standing follows each league: finish the sentence for UIL, a grace window for NSDA and TFA', () => {
  const uil = getPreset(formats, 'uil-informative');
  const nsda = getPreset(formats, 'nsda-ix');
  assert.equal(speechStanding(uil, 419_999), 'within');
  assert.equal(speechStanding(uil, 420_000), 'sentence');
  assert.equal(speechStanding(uil, 500_000), 'sentence');
  assert.equal(speechStanding(nsda, 420_000), 'grace');
  assert.equal(speechStanding(nsda, 449_999), 'grace');
  assert.equal(speechStanding(nsda, 450_000), 'grace');
  assert.equal(speechStanding(nsda, 450_001), 'over');
});

test('ruleInfo gives the info panel the quote and its source, or the unverified warning', () => {
  const info = ruleInfo(formats, 'uil-informative', 'notes');
  assert.equal(info.status, 'verified');
  assert.match(info.quote, /one notecard/);
  assert.equal(info.source.url, 'https://www.uiltexas.org/policy/constitution/academics/speech-debate');
  assert.equal(info.source.section, 'Section 1004');
  const signals = ruleInfo(formats, 'uil-informative', 'timeSignals');
  assert.equal(signals.status, 'unverified');
  assert.equal(signals.warning, "Unverified, check your league's rules");
  assert.equal(ruleInfo(formats, 'nope', 'draw'), null);
});

test('the ballot categories are the UIL headings, with the scale note and both question sets', () => {
  const b = formats.ballot;
  assert.deepEqual(
    b.categories.map((c) => c.label),
    ['Analysis and Content', 'Introduction', 'Body', 'Conclusion', 'Language Style', 'Vocal Delivery', 'Physical Delivery'],
  );
  assert.equal(b.scaleNote, "UIL judges rank, they do not score; this scale is Prepdraw's own.");
  assert.equal(b.categories[0].questions.persuasive[1], 'Was the content persuasive?');
  assert.equal(b.categories[0].questions.informative[1], 'Was the content informative?');
});

test('practice cues are labelled as Prepdraw cues, not rules', () => {
  assert.match(formats.practice.label, /not rules/);
  assert.match(formats.practice.speechSignals.label, /not every league gives them/);
  assert.match(formats.practice.decision.text, /No rule we read sets one/);
  assert.match(formats.notice, /not affiliated with or endorsed by UIL, the NSDA or TFA/);
});

test('short custom prep keeps milestones set near the start and end inside the timer', () => {
  const data = structuredClone(formats);
  data.practice.prepCues[0].atSeconds = 1;
  data.practice.prepCues[3].atSeconds = 1799;
  const preset = customPreset(data, { prepSeconds: 60 });
  assert.deepEqual(prepCuesFor(data, preset).map((c) => c.atMs), [1000, 24000, 44000, 59000]);
});
