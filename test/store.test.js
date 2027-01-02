import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CACHE_PREFIX, DB_NAME, PREFIX, StoreError, isQuotaError, keeper, kvStore, openDatabase, openStore } from '../src/engine/store.js';
import { emptyBallot, makeRoundRecord, setScore } from '../src/engine/ballot.js';
import { createTimer, start } from '../src/engine/clock.js';
import { getPreset } from '../src/engine/formats.js';
import { LIMITS, mergeTopics, parseTopics } from '../src/engine/bank.js';
import { fakeCaches, fakeIndexedDB, fakeLocalStorage } from './helpers/fake-storage.js';
import { loadFormats } from './helpers/formats.js';

const formats = loadFormats();
const cats = formats.ballot.categories;

function round(i, extra = {}) {
  return makeRoundRecord({
    id: `round${i}`,
    at: Date.UTC(2026, 9, 1, 12, i),
    preset: getPreset(formats, 'uil-persuasive'),
    topic: `Invented question ${i}?`,
    prepUsedMs: 1_800_000,
    speechMs: 410_000,
    ballot: setScore(emptyBallot(cats), 'analysis', 1 + (i % 5), formats.ballot.scale),
    ...extra,
  });
}

/** A round in progress as the page saves it, small enough to read here. */
const live = (id, startedAt, more = {}) => ({ v: 1, id, phase: 'prep', startedAt, timer: null, ...more });

test('each tab keeps its own round in progress, and a reload brings back the one that tab had', async () => {
  const storage = fakeLocalStorage();
  const tabs = [fakeLocalStorage(), fakeLocalStorage()];
  const open = (i) => openStore({ storage, session: tabs[i], indexedDB: null });
  const one = await open(0);
  const two = await open(1);
  one.current.set(live('r1', '2027-01-05T10:00:00.000Z'));
  two.current.set(live('r2', '2027-01-05T10:05:00.000Z'));
  one.current.set(live('r1', '2027-01-05T10:00:00.000Z', { outline: 'typed after the other deal' }));
  assert.equal((await open(0)).current.get().outline, 'typed after the other deal');
  assert.equal((await open(1)).current.get().id, 'r2');
  assert.deepEqual(one.current.ids().sort(), ['r1', 'r2']);
  // A tab that ends its round leaves the other one alone, and so does a tab that never had one.
  two.current.clear();
  (await openStore({ storage, session: fakeLocalStorage(), indexedDB: null })).current.clear();
  assert.equal((await open(0)).current.get().id, 'r1');
  // Dealing again in one tab replaces that tab's round; nothing is left over.
  one.current.set(live('r3', '2027-01-05T10:10:00.000Z'));
  assert.deepEqual(one.current.ids(), ['r3']);
  one.current.clear();
  assert.deepEqual(one.current.ids(), []);
});

test('a new tab takes up the newest round left behind, and finished rounds are not brought back', async () => {
  const storage = fakeLocalStorage();
  const open = (session = fakeLocalStorage()) => openStore({ storage, session, indexedDB: null });
  (await open()).current.set(live('r1', '2027-01-05T10:00:00.000Z'));
  (await open()).current.set(live('r2', '2027-01-05T10:05:00.000Z'));
  assert.equal((await open()).current.get((r) => r.id === 'r2').id, 'r1', 'r2 is in the log already');
  assert.deepEqual((await open()).current.ids(), ['r1'], 'and its saved copy is gone');
  // The round is shared while two tabs have a copy of it, and each copy counts on its own.
  const both = [await open(), await open()];
  for (const s of both) s.current.set(live('r9', '2027-01-05T09:00:00.000Z'));
  assert.deepEqual(both.map((s) => s.current.shared('r9')), [true, true]);
  both[0].current.clear();
  assert.equal(both[1].current.shared('r9'), false);
  both[1].current.clear();
  // The round moved to the new tab. A tab that still has it on screen is told, and saves its own copy again.
  const session = fakeLocalStorage();
  const still = await open(session);
  still.current.set(live('r5', '2027-01-05T11:00:00.000Z', { outline: 'mine' }));
  const slot = [...Array(storage.length).keys()].map((i) => storage.key(i)).find((k) => storage.getItem(k).includes('mine'));
  assert.equal(still.current.taken(slot), false);
  const newer = await open();
  assert.equal(newer.current.get().id, 'r5');
  assert.equal(still.current.taken(slot), true);
  still.current.set(live('r5', '2027-01-05T11:00:00.000Z', { outline: 'mine, and more' }));
  newer.current.clear();
  assert.equal((await open(session)).current.get().outline, 'mine, and more', 'ending it in the new tab does not end it here');
  // After Delete all there is nothing to save again.
  await newer.wipeAll();
  assert.equal(still.current.taken(slot), false);
});

function fakeBroadcast() {
  const topics = new Map();
  return class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.closed = false;
      this.listeners = new Set();
      if (!topics.has(name)) topics.set(name, new Set());
      topics.get(name).add(this);
    }
    addEventListener(type, fn) {
      if (type === 'message') this.listeners.add(fn);
    }
    removeEventListener(type, fn) {
      if (type === 'message') this.listeners.delete(fn);
    }
    postMessage(data) {
      if (this.closed) return;
      const peers = [...(topics.get(this.name) || [])];
      queueMicrotask(() => {
        for (const peer of peers) {
          if (peer === this || peer.closed) continue;
          const event = { data };
          for (const fn of peer.listeners) fn(event);
        }
      });
    }
    close() {
      this.closed = true;
      const set = topics.get(this.name);
      if (set) set.delete(this);
    }
  };
}

test('a duplicated tab inherits the round but cannot overwrite or clear the original outline', async () => {
  const broadcast = fakeBroadcast();
  const storage = fakeLocalStorage();
  const open = (session) => openStore({ storage, session, broadcast, broadcastWaitMs: 5 });
  const session = fakeLocalStorage();
  const first = await open(session);
  const round = live('r1', '2027-01-05T10:00:00.000Z', { outline: 'Original answer' });
  first.current.set(round);
  // Duplicating a browser tab starts it with a copy of the original session storage.
  const copy = fakeLocalStorage();
  copy.setItem(`${PREFIX}round`, session.getItem(`${PREFIX}round`));
  const second = await open(copy);
  assert.deepEqual(second.current.get(), round);
  second.current.set({ ...round, outline: 'A different answer' });
  assert.equal(first.current.get().outline, round.outline);
  second.current.clear();
  second.close();
  first.close();
  const reloaded = await open(session);
  assert.deepEqual(reloaded.current.get(), round);
  reloaded.close();
});

test('with no room to move a round to this tab, it is still the one this tab saves and lets go', async () => {
  const old = JSON.stringify(live('r1', '2027-01-05T10:00:00.000Z', { outline: 'x'.repeat(200) }));
  const storage = fakeLocalStorage({ quotaChars: old.length + 100 });
  storage.setItem(`${PREFIX}current`, old);
  const session = fakeLocalStorage();
  const store = await openStore({ storage, session, indexedDB: null });
  const round = store.current.get();
  assert.equal(round.id, 'r1');
  store.current.set({ ...round, phase: 'ballot' });
  assert.equal((await openStore({ storage, session, indexedDB: null })).current.get().phase, 'ballot');
  store.current.clear();
  assert.equal((await openStore({ storage, session, indexedDB: null })).current.get(), null, 'a round that was let go stays gone');
});

test('when storage is full and another open tab holds the round, a new tab gives the place up instead of sharing it', async () => {
  const broadcast = fakeBroadcast();
  const firstRound = live('r1', '2027-01-05T10:00:00.000Z', { outline: 'x'.repeat(200) });
  const serialized = JSON.stringify(firstRound);
  const storage = fakeLocalStorage({ quotaChars: serialized.length + 100 });
  const sessionA = fakeLocalStorage();
  const tabA = await openStore({ storage, session: sessionA, indexedDB: null, broadcast, broadcastWaitMs: 5 });
  tabA.current.set(firstRound);

  const duplicate = fakeLocalStorage();
  duplicate.setItem(`${PREFIX}round`, sessionA.getItem(`${PREFIX}round`));
  const copy = await openStore({ storage, session: duplicate, broadcast, broadcastWaitMs: 5 });
  assert.equal(copy.current.get(), null);
  copy.current.clear();
  assert.deepEqual(tabA.current.get(), firstRound);
  copy.close();

  const tabB = await openStore({ storage, session: fakeLocalStorage(), indexedDB: null, broadcast, broadcastWaitMs: 5 });
  assert.equal(tabB.current.get(), null, 'second tab refuses to share the only saved slot');
  assert.throws(
    () => tabB.current.set(live('r2', '2027-01-05T10:05:00.000Z', { outline: 'y'.repeat(200) })),
    (e) => e instanceof StoreError && e.code === 'quota',
  );

  // Tab A still owns its saved round cleanly and can keep updating it in place.
  tabA.current.set({ ...firstRound, phase: 'speech' });
  tabA.close();
  tabB.close();
  const reloadedA = await openStore({ storage, session: sessionA, indexedDB: null, broadcast, broadcastWaitMs: 5 });
  assert.equal(reloadedA.current.get().phase, 'speech');
  reloadedA.close();

  // Once the holding tab is closed, a new tab adopts the leftover round when nobody answers.
  const tabC = await openStore({ storage, session: fakeLocalStorage(), indexedDB: null, broadcast, broadcastWaitMs: 5 });
  assert.equal(tabC.current.get().id, 'r1');
  tabC.close();
});

test('when storage is full, a round dealt in another tab while this one starts is left alone too', async () => {
  const broadcast = fakeBroadcast();
  const round = live('r1', '2027-01-05T10:00:00.000Z', { outline: 'x'.repeat(200) });
  const storage = fakeLocalStorage({ quotaChars: JSON.stringify(round).length + 100 });
  const tabA = await openStore({ storage, session: fakeLocalStorage(), indexedDB: null, broadcast, broadcastWaitMs: 5 });
  // Nothing is saved yet, so this tab does not ask; only the message from write tells it.
  const starting = await openStore({ storage, session: fakeLocalStorage(), indexedDB: null, broadcast, broadcastWaitMs: 5 });
  tabA.current.set(round);
  await new Promise((ok) => setTimeout(ok));
  assert.equal(starting.current.get(), null);
  assert.equal(tabA.current.get().id, 'r1');
  tabA.close();
  starting.close();
});

test('with both backends the log lives in IndexedDB and settings in localStorage', async () => {
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB() });
  assert.deepEqual({ ...store.status, problem: null }, { settings: 'localstorage', log: 'indexeddb', recordings: 'indexeddb', temporary: false, problem: null, merged: { rounds: 0, topics: 0, waiting: 0 }, mergeProblem: null });
  assert.ok(store.recordings);
});

test('simultaneous ballot saves keep different notes and collapse identical copies', async () => {
  for (const indexedDB of [fakeIndexedDB(), null]) {
    const storage = fakeLocalStorage();
    const one = await openStore({ storage, indexedDB });
    const two = await openStore({ storage, indexedDB });
    const [a, b] = await Promise.all([
      one.rounds.saveBallot({ ...round(1), notes: 'First' }),
      two.rounds.saveBallot({ ...round(1), notes: 'Second' }),
    ]);
    assert.deepEqual((await one.rounds.list()).map((r) => r.notes).sort(), ['First', 'Second']);
    assert.notEqual(a.saved.id, b.saved.id);
    const copy = a.beside ? a : b;
    assert.equal(copy.there.id, round(1).id);
    await Promise.all([one.rounds.saveBallot(round(2)), two.rounds.saveBallot(round(2))]);
    assert.equal((await two.rounds.list()).length, 3);
  }
});

test('a saved round reads back exactly and the log is newest first', async () => {
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB() });
  await store.rounds.add(round(1));
  await store.rounds.add(round(3));
  await store.rounds.add(round(2));
  const list = await store.rounds.list();
  assert.deepEqual(list.map((r) => r.id), ['round3', 'round2', 'round1']);
  assert.deepEqual(await store.rounds.get('round2'), round(2));
  assert.equal(await store.rounds.get('missing'), null);
});

test('the log survives closing and reopening the store', async () => {
  const storage = fakeLocalStorage();
  const idb = fakeIndexedDB();
  const a = await openStore({ storage, indexedDB: idb });
  await a.rounds.add(round(7));
  a.settings.set({ chime: false });
  a.close();
  const b = await openStore({ storage, indexedDB: idb });
  assert.deepEqual((await b.rounds.list()).map((r) => r.id), ['round7']);
  assert.deepEqual(b.settings.get({ chime: true, theme: 'auto' }), { chime: false, theme: 'auto' });
});

test('a round that fails validation is refused and nothing is stored', async () => {
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB() });
  await assert.rejects(store.rounds.add({ v: 1, id: 'x' }), (e) => e instanceof StoreError && e.code === 'bad-input');
  assert.equal((await store.rounds.list()).length, 0);
});

test('damaged records in the database are skipped and counted, not shown', async () => {
  const idb = fakeIndexedDB();
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: idb });
  await store.rounds.add(round(1));
  idb._dbs.get(DB_NAME).stores.get('rounds').set('junk', { id: 'junk', v: 1, topic: 42 });
  const list = await store.rounds.list();
  assert.deepEqual(list.map((r) => r.id), ['round1']);
  assert.equal(store.rounds.rejected, 1);
});

test('when the database is full the new round fails with a clear message and the log is untouched', async () => {
  const one = JSON.stringify(round(1)).length;
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB({ quotaBytes: one * 2 + 10 }) });
  await store.rounds.add(round(1));
  await store.rounds.add(round(2));
  await assert.rejects(store.rounds.add(round(3)), (e) => e instanceof StoreError && e.code === 'quota' && /out of storage space/.test(e.message) && /Export the log/.test(e.message));
  assert.deepEqual((await store.rounds.list()).map((r) => r.id), ['round2', 'round1']);
});

test('a log kept in localStorage while the database was closed moves into it at the next start (D36)', async () => {
  const storage = fakeLocalStorage();
  const idb = fakeIndexedDB({ failOpen: true });
  const closed = await openStore({ storage, indexedDB: idb });
  assert.equal(closed.status.log, 'localstorage');
  await closed.rounds.add(round(1));
  await closed.rounds.add(round(2));
  await closed.topics.replace(parseTopics('Fallback invented?').topics);
  // Next visit: the database opens. One round is already there under the same id; the database copy wins.
  const idb2 = fakeIndexedDB();
  const pre = await openStore({ storage: fakeLocalStorage(), indexedDB: idb2 });
  const mine = { ...round(2), notes: 'The copy already in the database.' };
  await pre.rounds.add(mine);
  const store = await openStore({ storage, indexedDB: idb2 });
  assert.deepEqual(store.status.merged, { rounds: 1, topics: 1, waiting: 0 });
  assert.deepEqual((await store.rounds.list()).map((r) => r.id), ['round2', 'round1']);
  assert.equal((await store.rounds.get('round2')).notes, 'The copy already in the database.');
  assert.deepEqual((await store.topics.list()).map((t) => t.text), ['Fallback invented?']);
  assert.equal(storage.getItem('prepdraw:v1:table:rounds'), null, 'the fallback table is gone once the database has it');
});

test('when the move into the database fails, the fallback rows stay where they are and the screen is told', async () => {
  const storage = fakeLocalStorage();
  const closed = await openStore({ storage, indexedDB: fakeIndexedDB({ failOpen: true }) });
  await closed.rounds.add(round(1));
  await closed.rounds.add(round(2));
  const before = storage.getItem('prepdraw:v1:table:rounds');
  const store = await openStore({ storage, indexedDB: fakeIndexedDB({ quotaBytes: 10 }) });
  assert.equal(store.status.merged.waiting, 2);
  assert.match(String(store.status.mergeProblem), /still kept/);
  assert.equal(storage.getItem('prepdraw:v1:table:rounds'), before, 'nothing was lost');
});

test('topics move out of the fallback by what they say, not by their id, and one that does not fit stays there', async () => {
  // Two different questions whose ids collide (test/bank.test.js). The two stores took them in opposite orders.
  const [one, two] = ['Should the Federal Reserve change vaccine research for veterans?', 'Can Brazil review visa limits during the recession?'];
  const both = (a, b) => mergeTopics([], parseTopics(`${a}\n${b}`).topics).bank;
  const storage = fakeLocalStorage();
  const indexedDB = fakeIndexedDB();
  await (await openStore({ storage: fakeLocalStorage(), indexedDB })).topics.replace(both(one, two).slice(1)); // `one` was removed
  await (await openStore({ storage, indexedDB: null })).topics.replace(both(two, one));
  const store = await openStore({ storage, indexedDB });
  assert.deepEqual((await store.topics.list()).map((t) => t.text).sort(), [two, one]);
  assert.deepEqual(store.status.merged, { rounds: 0, topics: 1, waiting: 0 });
  assert.equal(storage.getItem('prepdraw:v1:table:topics'), null);

  // With room for one more topic, one of two moves; the other is still in the fallback, and the screen is told.
  await store.topics.replace(Array.from({ length: LIMITS.bankTopics - 1 }, (_, i) => ({ id: `x${i}`, text: `Full ${i}?`, tags: [] })));
  await (await openStore({ storage, indexedDB: null })).topics.replace(parseTopics('Fits?\nWaits?').topics);
  const full = await openStore({ storage, indexedDB });
  assert.deepEqual(full.status.merged, { rounds: 0, topics: 1, waiting: 1 });
  assert.match(String(full.status.mergeProblem), /still kept/);
  assert.deepEqual((await (await openStore({ storage, indexedDB: null })).topics.list()).map((t) => t.text), ['Waits?']);
});

test('moving older numbered topics out of fallback keeps both cards and their own tags', async () => {
  const storage = fakeLocalStorage();
  const indexedDB = fakeIndexedDB();
  const fallback = await openStore({ storage, indexedDB: null });
  const pair = [
    { id: 'a', text: '1066. What changed?', tags: ['early'] },
    { id: 'b', text: '1215. What changed?', tags: ['late'] },
  ];
  await fallback.topics.replace(pair);
  (await openStore({ storage, indexedDB })).close();
  const next = await openStore({ storage, indexedDB });
  assert.deepEqual(await next.topics.list(), pair);
  assert.deepEqual(await fallback.topics.list(), []);

  // If the second card cannot fit, even identical tags on the first are not proof it arrived.
  const rest = Array.from({ length: LIMITS.bankTopics - 1 }, (_, i) => ({ id: `x${i}`, text: `Full ${i}?`, tags: [] }));
  await next.topics.replace([pair[0], ...rest]);
  const waiting = { ...pair[1], tags: ['early'] };
  await fallback.topics.replace([waiting]);
  (await openStore({ storage, indexedDB })).close();
  assert.deepEqual(await fallback.topics.list(), [waiting]);
});

test('a topic added to the fallback while the move is running is not cleared with the rest', async () => {
  const storage = fakeLocalStorage();
  const closed = await openStore({ storage, indexedDB: null });
  await closed.topics.replace(parseTopics('Early?').topics);
  const indexedDB = fakeIndexedDB();
  const opening = openStore({ storage, indexedDB });
  // The database is open and the move has begun once its topics are there to be read.
  while (!indexedDB._dbs.get(DB_NAME)) await new Promise((ok) => setTimeout(ok, 0));
  await closed.topics.update((rows) => [...rows, ...parseTopics('Late?').topics]);
  await (await opening).close();
  const texts = [...(await (await openStore({ storage: fakeLocalStorage(), indexedDB })).topics.list()), ...(await closed.topics.list())].map((t) => t.text);
  assert.deepEqual([...new Set(texts)].sort(), ['Early?', 'Late?']);
});

test('a topic change made in one tab keeps the topics another tab added, in every kind of storage', async () => {
  const kinds = { database: () => ({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB() }), 'local storage': () => ({ storage: fakeLocalStorage(), indexedDB: null }) };
  for (const [kind, make] of Object.entries(kinds)) {
    const shared = make();
    const one = await openStore(shared);
    const two = await openStore(shared);
    const [first, second, third] = parseTopics('First invented?\nSecond invented?\nThird invented?').topics;
    await one.topics.update(() => [first, second]);
    // Both tabs change the bank at the same moment, each knowing nothing of the other's change.
    const [added, removed] = await Promise.all([one.topics.update((rows) => [...rows, third]), two.topics.update((rows) => rows.filter((t) => t.id !== first.id))]);
    assert.deepEqual(added.map((t) => t.text).sort(), ['First invented?', 'Second invented?', 'Third invented?'], kind);
    assert.deepEqual(removed.map((t) => t.text).sort(), ['Second invented?', 'Third invented?'], kind);
    assert.deepEqual((await one.topics.list()).map((t) => t.text).sort(), ['Second invented?', 'Third invented?'], kind);
  }
});

test('a topic change that throws or does not fit leaves the bank as it was, with the reason', async () => {
  for (const shared of [{ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB({ quotaBytes: 4000 }) }, { storage: fakeLocalStorage({ quotaChars: 4000 }), indexedDB: null }]) {
    const store = await openStore(shared);
    await store.topics.update(() => parseTopics('First invented?').topics);
    const big = parseTopics(Array.from({ length: 300 }, (_, i) => `Bulk invented question ${i}?`).join('\n')).topics;
    await assert.rejects(store.topics.update((rows) => [...rows, ...big]), (e) => e instanceof StoreError && e.code === 'quota');
    const own = new RangeError('The change itself says no.');
    await assert.rejects(store.topics.update(() => { throw own; }), (e) => e === own);
    assert.deepEqual((await store.topics.list()).map((t) => t.text), ['First invented?']);
  }
});

test('replacing the topic bank is all or nothing', async () => {
  const bank = parseTopics('First invented?\nSecond invented?').topics;
  const big = parseTopics(Array.from({ length: 300 }, (_, i) => `Bulk invented question ${i}?`).join('\n')).topics;
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB({ quotaBytes: 4000 }) });
  await store.topics.replace(bank);
  await assert.rejects(store.topics.replace(big), (e) => e.code === 'quota');
  assert.deepEqual((await store.topics.list()).map((t) => t.text).sort(), ['First invented?', 'Second invented?']);
});

test('when IndexedDB will not open, the log falls back to localStorage and says so', async () => {
  const storage = fakeLocalStorage();
  const store = await openStore({ storage, indexedDB: fakeIndexedDB({ failOpen: true }) });
  assert.equal(store.status.log, 'localstorage');
  assert.equal(store.status.recordings, 'none');
  assert.equal(store.recordings, null);
  assert.match(store.status.problem, /could not open its storage/);
  await store.rounds.add(round(4));
  const again = await openStore({ storage, indexedDB: null });
  assert.deepEqual((await again.rounds.list()).map((r) => r.id), ['round4']);
});

test('a database that never answers is given up on after the timeout', async () => {
  await assert.rejects(openDatabase(fakeIndexedDB({ hangOpen: true }), { timeoutMs: 50 }), (e) => e.code === 'unavailable');
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB({ hangOpen: true }), timeoutMs: 50 });
  assert.equal(store.status.log, 'localstorage');
});

test('with no storage at all everything works for this visit and status says it is temporary', async () => {
  const store = await openStore({ storage: fakeLocalStorage({ refuse: true }), indexedDB: null });
  assert.equal(store.status.temporary, true);
  assert.equal(store.status.log, 'memory');
  await store.rounds.add(round(5));
  assert.equal((await store.rounds.list()).length, 1);
  store.settings.set({ a: 1 });
  assert.deepEqual(store.settings.get(), { a: 1 });
});

test('the storage-full message names only what is kept in the storage that is full, and following it makes room', async () => {
  // No database: the log and the topics share local storage, and there are no recordings to delete.
  const shared = { storage: fakeLocalStorage({ quotaChars: 3000 }), indexedDB: null };
  const store = await openStore(shared);
  await store.topics.update(() => parseTopics(Array.from({ length: 20 }, (_, i) => `Invented question number ${i}?`).join('\n')).topics);
  let full = null;
  for (let i = 1; i <= 20 && !full; i += 1) await store.rounds.add(round(i)).catch((e) => (full = e));
  assert.equal(full.code, 'quota');
  assert.doesNotMatch(full.message, /recording/i);
  assert.match(full.message, /delete old rounds or topics/);
  await store.topics.update((rows) => rows.slice(0, 1));
  await store.rounds.add(round(19));

  // With the database open, local storage holds only the settings and the round in progress: deleting rounds or
  // recordings, which are in the database, would free nothing there.
  const both = await openStore({ storage: fakeLocalStorage({ quotaChars: 200 }), indexedDB: fakeIndexedDB() });
  const small = (e) => e.code === 'quota' && !/delete/i.test(e.message) && /settings and the round in progress/.test(e.message);
  assert.throws(() => both.settings.set({ theme: 'x'.repeat(1000) }), small);
  assert.throws(() => both.current.set({ v: 1, id: 'r1', notes: 'x'.repeat(1000) }), small);
  await both.rounds.add(round(1));
});

test('a full localStorage keeps the old settings and reports the quota', async () => {
  const storage = fakeLocalStorage({ quotaChars: 400 });
  const store = await openStore({ storage, indexedDB: fakeIndexedDB() });
  store.settings.set({ theme: 'dark' });
  assert.throws(() => store.settings.set({ theme: 'x'.repeat(1000) }), (e) => e instanceof StoreError && e.code === 'quota');
  assert.deepEqual(store.settings.get(), { theme: 'dark' });
});

test('damaged settings text gives the defaults and is backed up before it is overwritten', async () => {
  const storage = fakeLocalStorage();
  storage.setItem(`${PREFIX}settings`, '{not json');
  const store = await openStore({ storage, indexedDB: fakeIndexedDB() });
  assert.deepEqual(store.settings.get({ chime: true }), { chime: true });
  store.settings.set({ chime: false });
  assert.equal(storage.getItem(`${PREFIX}damaged:settings`), '{not json');
  assert.deepEqual(store.settings.get(), { chime: false });
});

test('the round in progress is saved, restored and cleared; a damaged one is ignored', async () => {
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB() });
  const timer = start(createTimer({ durationMs: 1_800_000 }), 1000);
  store.current.set({ v: 1, phase: 'prep', timer, topic: 'Invented?' });
  assert.deepEqual(store.current.get(), { v: 1, phase: 'prep', timer, topic: 'Invented?' });
  store.current.set({ v: 1, phase: 'prep', timer: { ...timer, status: 'warp' } });
  assert.equal(store.current.get(), null);
  store.current.clear();
  assert.equal(store.current.get(), null);
  assert.throws(() => store.current.set(/** @type {any} */ ({ phase: 'prep' })), StoreError);
});

test('recordings are kept per round and go when their round is deleted', async () => {
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB() });
  await store.rounds.add(round(1));
  const blob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'audio/webm' });
  await store.recordings.put({ id: 'rec1', roundId: 'round1', blob, mime: 'audio/webm', durationMs: 4000 });
  const back = await store.recordings.get('rec1');
  assert.equal(back.mime, 'audio/webm');
  assert.equal(back.blob.size, 4);
  await store.rounds.remove('round1');
  assert.equal(await store.recordings.get('rec1'), null);
  assert.equal((await store.rounds.list()).length, 0);
});

test('Delete all reports the database it could not reach while using fallback storage', async () => {
  const storage = fakeLocalStorage();
  const indexedDB = fakeIndexedDB();
  const first = await openStore({ storage, indexedDB });
  await first.rounds.add(round(1));
  await first.recordings.put({ id: 'rec-round1', roundId: 'round1', blob: new Blob(['audio']), mime: 'audio/webm', durationMs: 100 });
  first.close();

  const fallback = await openStore({ storage, indexedDB: fakeIndexedDB({ failOpen: true }) });
  await fallback.rounds.add(round(2));
  const result = await fallback.wipeAll();
  assert.deepEqual(await fallback.rounds.list(), [], 'the fallback was cleared');
  const reopened = await openStore({ storage, indexedDB });
  assert.deepEqual(await reopened.counts(), { rounds: 1, topics: 0, recordings: 1 });
  assert.deepEqual(result, { ok: false, failed: ['the browser database'] });
});

test('Delete all clears every Prepdraw store and cache, and nothing that belongs to anyone else', async () => {
  const storage = fakeLocalStorage();
  storage.setItem('another-app:key', 'keep me');
  const caches = fakeCaches([`${CACHE_PREFIX}v1`, 'another-app-cache']);
  const store = await openStore({ storage, indexedDB: fakeIndexedDB(), caches });
  await store.rounds.add(round(1));
  await store.topics.replace(parseTopics('Invented?').topics);
  await store.recordings.put({ id: 'rec1', roundId: 'round1', blob: new Blob(['x']), mime: 'audio/webm', durationMs: 1 });
  store.settings.set({ chime: false });
  store.current.set({ v: 1, phase: 'draw', timer: null });
  const result = await store.wipeAll();
  assert.deepEqual(result, { ok: true, failed: [] });
  assert.equal((await store.rounds.list()).length, 0);
  assert.equal((await store.topics.list()).length, 0);
  assert.equal((await store.recordings.list()).length, 0);
  assert.equal(store.current.get(), null);
  assert.deepEqual(store.settings.get(), {});
  assert.equal(storage.getItem('another-app:key'), 'keep me');
  assert.deepEqual([...caches._names], ['another-app-cache']);
});

test('isQuotaError knows the shapes browsers use', () => {
  assert.equal(isQuotaError({ name: 'QuotaExceededError' }), true);
  assert.equal(isQuotaError({ name: 'NS_ERROR_DOM_QUOTA_REACHED' }), true);
  assert.equal(isQuotaError({ code: 22 }), true);
  assert.equal(isQuotaError(new StoreError('quota', 'x')), true);
  assert.equal(isQuotaError(new StoreError('unavailable', 'x')), false);
  assert.equal(isQuotaError(new Error('other')), false);
  assert.equal(isQuotaError(null), false);
});

test('kvStore keeps values in memory when localStorage refuses access', () => {
  const kv = kvStore(fakeLocalStorage({ refuse: true }));
  assert.equal(kv.persistent, false);
  kv.set('a', { b: 1 });
  assert.deepEqual(kv.get('a'), { b: 1 });
  kv.remove('a');
  assert.equal(kv.get('a', 'none'), 'none');
  assert.equal(kvStore(null).persistent, false);
});

// Asking the browser to keep the data (M2 review round 1, B2; D41). A stand-in for navigator.storage counts the calls.
function fakeManager({ persisted = false, grant = false, persistedThrows = false, persistThrows = false } = {}) {
  const calls = { persisted: 0, persist: 0 };
  let mode = persisted;
  return {
    calls,
    async persisted() {
      calls.persisted += 1;
      if (persistedThrows) throw new TypeError('storage is disabled');
      return mode;
    },
    async persist() {
      calls.persist += 1;
      if (persistThrows) throw new TypeError('storage is disabled');
      if (grant) mode = true;
      return grant;
    },
  };
}

test('keeper: reading the state never makes the request', async () => {
  const m = fakeManager();
  const k = keeper(m);
  assert.equal(await k.state(), 'may-clear');
  assert.equal(await k.state(), 'may-clear');
  assert.deepEqual(m.calls, { persisted: 2, persist: 0 });
  assert.equal(k.asked, false);
  assert.equal(await keeper(fakeManager({ persisted: true })).state(), 'kept');
});

test('keeper: a granted request answers kept, and a site already kept is not asked again', async () => {
  const m = fakeManager({ grant: true });
  const k = keeper(m);
  assert.equal(await k.ask(), 'kept');
  assert.equal(m.calls.persist, 1);
  assert.equal(await k.state(), 'kept');
  const already = fakeManager({ persisted: true });
  assert.equal(await keeper(already).ask(), 'kept');
  assert.equal(already.calls.persist, 0, 'no request when the browser already keeps the data');
});

test('keeper: a refused request answers may-clear, and the browser is asked at most once per page load', async () => {
  const m = fakeManager({ grant: false });
  const k = keeper(m);
  const first = k.ask();
  const second = k.ask();
  assert.equal(first, second, 'a second save while the first answer is pending shares it');
  assert.equal(await first, 'may-clear');
  assert.equal(await k.ask(), 'may-clear');
  assert.equal(m.calls.persist, 1, 'one request, so a browser that prompts is not asked again on the next save');
  assert.equal(k.asked, true);
});

test('keeper: no Storage API, or one that throws, answers unknown and never throws', async () => {
  for (const manager of [null, undefined, {}, { persisted: 'yes' }]) {
    const k = keeper(/** @type {any} */ (manager));
    assert.equal(await k.state(), 'unknown');
    assert.equal(await k.ask(), 'unknown');
  }
  assert.equal(await keeper(fakeManager({ persistedThrows: true })).state(), 'unknown');
  assert.equal(await keeper(fakeManager({ persistThrows: true })).ask(), 'unknown');
  // persisted() missing but persist() present: still asks.
  let asked = 0;
  assert.equal(await keeper({ persist: async () => (asked += 1, true) }).ask(), 'kept');
  assert.equal(asked, 1);
});

test('openStore carries the keeper, and makes no request while it opens', async () => {
  const m = fakeManager();
  const store = await openStore({ storage: fakeLocalStorage(), indexedDB: fakeIndexedDB(), storageManager: m, dbName: 'keep-test' });
  assert.deepEqual(m.calls, { persisted: 0, persist: 0 }, 'opening the store reads nothing and asks nothing');
  assert.equal(await store.keep.state(), 'may-clear');
  await store.rounds.add(round(1));
  assert.equal(m.calls.persist, 0, 'saving a round in the store does not ask by itself; the page asks after a save');
  store.close();
  const none = await openStore({ storage: fakeLocalStorage() });
  assert.equal(await none.keep.ask(), 'unknown');
});

test('a failed recording deletion leaves both the round and its audio in the log', async () => {
  const store = await openStore({ indexedDB: fakeIndexedDB({ abortDelete: 'recordings' }) });
  const saved = await store.rounds.add(round(1));
  await store.recordings.put({ id: 'rec1', roundId: saved.id, blob: new Blob(['speech']), mime: 'audio/webm', durationMs: 4000 });
  await assert.rejects(store.rounds.remove(saved.id), StoreError);
  assert.deepEqual(await store.rounds.get(saved.id), saved);
  assert.equal(await (await store.recordings.get('rec1')).blob.text(), 'speech');
});

test('tags added by another tab during migration survive the move out of fallback storage', async () => {
  const storage = fakeLocalStorage();
  const fallback = await openStore({ storage });
  await fallback.topics.replace(parseTopics('Early?').topics);
  const indexedDB = fakeIndexedDB();
  const opening = openStore({ storage, indexedDB });
  while (!indexedDB._dbs.get(DB_NAME)) await new Promise((ok) => setTimeout(ok, 0));
  await fallback.topics.update((rows) => mergeTopics(rows, parseTopics('Early?', { tags: ['late'] }).topics).bank);
  (await opening).close();
  const next = await openStore({ storage, indexedDB });
  assert.deepEqual((await next.topics.list())[0].tags, ['late']);
  assert.deepEqual(await fallback.topics.list(), []);
});

test('full session storage keeps one local copy of the latest outline and lets it be discarded', async () => {
  const storage = fakeLocalStorage();
  const session = fakeLocalStorage({ quotaChars: 0 });
  const store = await openStore({ storage, session });
  const draft = live('r1', '2027-01-05T10:00:00.000Z');
  store.current.set(draft);
  store.current.set({ ...draft, outline: 'A' });
  store.current.set({ ...draft, outline: 'An answer' });
  assert.deepEqual(store.current.ids(), ['r1']);
  assert.equal(store.current.shared('r1'), false);
  store.close();
  const reopened = await openStore({ storage, session });
  assert.equal(reopened.current.get().outline, 'An answer');
  reopened.current.clear();
  assert.deepEqual(reopened.current.ids(), []);
});
