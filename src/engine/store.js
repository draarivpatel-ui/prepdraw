// The one module that touches browser storage. Everything Prepdraw keeps lives on this device only:
//
//   localStorage (small, synchronous, so it can be written while the page is closing)
//     settings, and the round in progress (so a refresh in the middle of prep restores the round)
//   sessionStorage (this tab only)
//     which round in progress is this tab's, when there is more than one
//   IndexedDB database "prepdraw" (larger, transactional)
//     rounds       the log, one record per finished round
//     topics       the topic bank
//     recordings   audio self-recordings (used from milestone M2)
//
// When IndexedDB cannot be opened (blocked, private mode in an old browser, or missing), the log and the bank fall
// back to localStorage; when localStorage is refused too, everything is held in memory for this visit and `status`
// says so, so the screen can warn that nothing will be kept. A write that fails because storage is full throws a
// StoreError with code "quota" and leaves what was already stored untouched (IndexedDB transactions are atomic, and
// a failed localStorage.setItem keeps the old value).
//
// Both backends are injected, so the tests run this module in Node with fakes and in Chrome with the real thing.

import { newRoundId, normalizeRound } from './ballot.js';
import { mergeTopics, topicKey } from './bank.js';
import { isTimer } from './clock.js';

export const PREFIX = 'prepdraw:v1:';
export const DB_NAME = 'prepdraw';
export const DB_VERSION = 1;
export const TABLES = Object.freeze(['rounds', 'topics', 'recordings']);
/** Cache Storage names the service worker (M2) uses all start with this, so "Delete all" can find them. */
export const CACHE_PREFIX = 'prepdraw-';

export class StoreError extends Error {
  /**
   * @param {'quota' | 'unavailable' | 'corrupt' | 'bad-input'} code
   * @param {string} message
   * @param {unknown} [cause]
   */
  constructor(code, message, cause) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'StoreError';
    this.code = code;
  }
}

export const MESSAGES = Object.freeze({
  quota: 'This device is out of storage space for Prepdraw. Your saved rounds are safe. Export the log, then delete old recordings or rounds to make room.',
  quotaNoDatabase: 'This browser has no storage space left for Prepdraw. Your saved rounds are safe. Export the log, then delete old rounds or topics to make room.',
  quotaSmall: 'This browser has no storage space left for your settings and the round in progress, so a reload would lose your latest changes. Your saved rounds are safe. Keep this page open until the round you are on is saved.',
  unavailable: 'This browser is not letting Prepdraw save anything, so rounds will be lost when you close the page. Private windows often do this; open Prepdraw in a normal window to keep your log.',
  mergeWaiting: 'Some rounds or topics saved while the browser\'s database was closed could not be moved into it yet. They are still kept, and Prepdraw tries again each time it opens. If this stays, free some space on this device or remove topics you no longer need.',
});

/**
 * True for the errors browsers throw when storage is full.
 * @param {any} e
 */
export function isQuotaError(e) {
  if (!e || typeof e !== 'object') return false;
  if (e instanceof StoreError) return e.code === 'quota';
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014;
}

function wrap(e, what, full = MESSAGES.quota) {
  if (e instanceof StoreError) return e;
  if (isQuotaError(e)) return new StoreError('quota', full, e);
  return new StoreError('unavailable', `Prepdraw could not ${what}. ${MESSAGES.unavailable}`, e);
}

// ---------------------------------------------------------------------------------------------------------------
// localStorage, with JSON and a memory fallback

/**
 * A JSON key-value store over a Storage object (localStorage). When `storage` is missing or refuses access, it
 * keeps values in memory and `persistent` is false.
 * @param {Storage | null | undefined} storage
 */
export function kvStore(storage) {
  /** @type {Map<string, string>} */
  const memory = new Map();
  let backend = /** @type {Storage | null} */ (null);
  try {
    if (storage) {
      const probe = `${PREFIX}probe`;
      storage.setItem(probe, '1');
      storage.removeItem(probe);
      backend = storage;
    }
  } catch (e) {
    // A full store still reads fine; only a refusal (SecurityError, no storage) means memory only.
    if (isQuotaError(e) && storage) backend = storage;
    else backend = null;
  }
  /** Keys whose stored text was not valid JSON, backed up once before being overwritten. */
  const corrupt = new Set();

  const rawGet = (k) => (backend ? backend.getItem(k) : memory.has(k) ? /** @type {string} */ (memory.get(k)) : null);

  return {
    persistent: backend !== null,
    /** What to say when this storage is full. It depends on what is kept here, which openStore knows. */
    fullMessage: MESSAGES.quotaNoDatabase,
    /** @param {string} key @param {any} fallback */
    get(key, fallback = null) {
      let text;
      try {
        text = rawGet(PREFIX + key);
      } catch {
        return fallback;
      }
      if (text === null) return fallback;
      try {
        return JSON.parse(text);
      } catch {
        corrupt.add(key);
        return fallback;
      }
    },
    /** @param {string} key @param {any} value */
    set(key, value) {
      const text = JSON.stringify(value);
      if (!backend) {
        memory.set(PREFIX + key, text);
        return;
      }
      try {
        if (corrupt.has(key)) {
          const old = backend.getItem(PREFIX + key);
          if (old !== null) backend.setItem(`${PREFIX}damaged:${key}`, old);
          corrupt.delete(key);
        }
        backend.setItem(PREFIX + key, text);
      } catch (e) {
        throw wrap(e, 'save that', this.fullMessage);
      }
    },
    /** @param {string} key */
    remove(key) {
      if (!backend) {
        memory.delete(PREFIX + key);
        return;
      }
      try {
        backend.removeItem(PREFIX + key);
      } catch (e) {
        throw wrap(e, 'remove that');
      }
    },
    /** Every Prepdraw key stored now, without the prefix. */
    keys() {
      if (!backend) return [...memory.keys()].map((k) => k.slice(PREFIX.length));
      const mine = [];
      for (let i = 0; i < backend.length; i += 1) {
        const k = backend.key(i);
        if (k !== null && k.startsWith(PREFIX)) mine.push(k.slice(PREFIX.length));
      }
      return mine;
    },
    /** Removes every Prepdraw key (and nothing else). */
    clearAll() {
      if (!backend) {
        memory.clear();
        return;
      }
      for (const k of this.keys()) backend.removeItem(PREFIX + k);
    },
    /** Keys that held damaged text the last time they were read. */
    get damaged() {
      return [...corrupt];
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Tables: the same small async interface over memory, localStorage or IndexedDB. Every record has a string `id`.

/**
 * @typedef {object} Table
 * @property {(id: string) => Promise<any>} get
 * @property {(record: any) => Promise<void>} put
 * @property {(id: string) => Promise<void>} delete
 * @property {() => Promise<any[]>} all
 * @property {() => Promise<void>} clear
 * @property {(records: any[]) => Promise<void>} replaceAll   all or nothing
 * @property {(change: (records: any[]) => any[]) => Promise<any[]>} update   changes what is stored now, not a copy read earlier
 * @property {(records: any[]) => Promise<number>} [mergeMissing]   adds records whose id is new; all or nothing
 */

function checkRecord(record) {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string' || record.id === '') {
    throw new StoreError('bad-input', 'A stored record needs a text id.');
  }
}

/** @returns {Table} */
export function memoryTable() {
  /** @type {Map<string, any>} */
  const rows = new Map();
  return {
    async get(id) {
      return rows.has(id) ? structuredClone(rows.get(id)) : null;
    },
    async put(record) {
      checkRecord(record);
      rows.set(record.id, structuredClone(record));
    },
    async delete(id) {
      rows.delete(id);
    },
    async all() {
      return [...rows.values()].map((r) => structuredClone(r));
    },
    async clear() {
      rows.clear();
    },
    async replaceAll(records) {
      records.forEach(checkRecord);
      rows.clear();
      for (const r of records) rows.set(r.id, structuredClone(r));
    },
    async update(change) {
      const next = change([...rows.values()].map((r) => structuredClone(r)));
      await this.replaceAll(next);
      return next;
    },
    async mergeMissing(records) {
      records.forEach(checkRecord);
      let added = 0;
      for (const r of records) {
        if (rows.has(r.id)) continue;
        rows.set(r.id, structuredClone(r));
        added += 1;
      }
      return added;
    },
  };
}

/**
 * A table kept as one JSON object under one localStorage key. Blobs cannot be stored this way, so the recordings
 * table never uses it.
 * @param {ReturnType<typeof kvStore>} kv
 * @param {string} name
 * @returns {Table}
 */
export function localTable(kv, name) {
  const key = `table:${name}`;
  const read = () => {
    const v = kv.get(key, {});
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  };
  return {
    async get(id) {
      const rows = read();
      return Object.hasOwn(rows, id) ? rows[id] : null;
    },
    async put(record) {
      checkRecord(record);
      const rows = read();
      rows[record.id] = record;
      kv.set(key, rows);
    },
    async delete(id) {
      const rows = read();
      if (!Object.hasOwn(rows, id)) return;
      delete rows[id];
      kv.set(key, rows);
    },
    async all() {
      return Object.values(read());
    },
    async clear() {
      kv.remove(key);
    },
    async replaceAll(records) {
      records.forEach(checkRecord);
      /** @type {Record<string, any>} */
      const rows = {};
      for (const r of records) rows[r.id] = r;
      kv.set(key, rows);
    },
    async update(change) {
      // Nothing is awaited between the read and the write, so nothing else in this tab falls in between. Another tab
      // still can: local storage has no transactions. Two changes at the very same moment can then lose one of them.
      const next = change(Object.values(read()));
      await this.replaceAll(next);
      return next;
    },
  };
}

/**
 * Opens (and on first use creates) the IndexedDB database. Rejects with StoreError("unavailable") when the browser
 * refuses, and gives up after `timeoutMs` when another tab blocks the upgrade.
 * @param {IDBFactory} factory
 * @param {{name?: string, version?: number, timeoutMs?: number}} [options]
 * @returns {Promise<IDBDatabase>}
 */
export function openDatabase(factory, { name = DB_NAME, version = DB_VERSION, timeoutMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const done = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(value);
    };
    const timer = setTimeout(() => done(reject, new StoreError('unavailable', `The browser did not open Prepdraw's storage in time. ${MESSAGES.unavailable}`)), timeoutMs);
    let req;
    try {
      req = factory.open(name, version);
    } catch (e) {
      done(reject, wrap(e, 'open its storage'));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const t of TABLES) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: 'id' });
    };
    req.onsuccess = () => {
      const db = req.result;
      // Let a newer version of the app (in another tab) upgrade the database instead of waiting on this one.
      db.onversionchange = () => db.close();
      if (settled) {
        db.close();
        return;
      }
      done(resolve, db);
    };
    req.onerror = () => done(reject, wrap(req.error, 'open its storage'));
    req.onblocked = () => {
      // Wait for the other tab; the timeout above decides when to give up.
    };
  });
}

/**
 * Runs `work` inside one transaction and resolves when the transaction commits, with whatever `work` returned (a
 * request's result is read after the commit). Rejects with a StoreError when the transaction aborts.
 * @param {IDBDatabase} db
 * @param {string | string[]} store
 * @param {IDBTransactionMode} mode
 * @param {(os: IDBObjectStore) => IDBRequest | void} work
 */
function inTransaction(db, store, mode, work) {
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(store, mode);
    } catch (e) {
      reject(wrap(e, 'reach its storage'));
      return;
    }
    let request;
    try {
      request = work(tx.objectStore(Array.isArray(store) ? store[0] : store));
    } catch (e) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
      reject(wrap(e, mode === 'readonly' ? 'read its storage' : 'save that'));
      return;
    }
    tx.oncomplete = () => resolve(request ? request.result : undefined);
    // No onerror handler on purpose: calling preventDefault() on a request's error would stop the transaction from
    // aborting and commit the half that worked. An error aborts the whole transaction, and onabort reports it.
    tx.onabort = () => reject(wrap(tx.error, mode === 'readonly' ? 'read its storage' : 'save that'));
  });
}

/**
 * @param {IDBDatabase} db
 * @param {string} store
 * @returns {Table}
 */
export function idbTable(db, store) {
  return {
    async get(id) {
      const v = await inTransaction(db, store, 'readonly', (os) => os.get(id));
      return v === undefined ? null : v;
    },
    async put(record) {
      checkRecord(record);
      await inTransaction(db, store, 'readwrite', (os) => {
        os.put(record);
      });
    },
    async delete(id) {
      await inTransaction(db, store, 'readwrite', (os) => {
        os.delete(id);
      });
    },
    async all() {
      return /** @type {any[]} */ (await inTransaction(db, store, 'readonly', (os) => os.getAll()));
    },
    async clear() {
      await inTransaction(db, store, 'readwrite', (os) => {
        os.clear();
      });
    },
    async replaceAll(records) {
      records.forEach(checkRecord);
      await inTransaction(db, store, 'readwrite', (os) => {
        os.clear();
        for (const r of records) os.put(r);
      });
    },
    async update(change) {
      /** @type {any[]} */
      let next = [];
      /** @type {{error: unknown} | null} */
      let thrown = null;
      try {
        // The browser runs write transactions on one store one after another, across tabs too, so `change` always
        // sees what the last one left.
        await inTransaction(db, store, 'readwrite', (os) => {
          const all = os.getAll();
          all.onsuccess = () => {
            try {
              next = change(all.result);
              next.forEach(checkRecord);
              os.clear();
              for (const r of next) os.put(r);
            } catch (error) {
              thrown = { error };
              os.transaction.abort();
            }
          };
        });
      } catch (e) {
        if (!thrown) throw e;
        const { error } = /** @type {{error: unknown}} */ (thrown);
        throw isQuotaError(error) ? wrap(error, 'save that') : error;
      }
      return next;
    },
    /** Adds the records whose id is not stored yet, in one transaction (all or nothing); resolves with how many. */
    async mergeMissing(records) {
      records.forEach(checkRecord);
      let added = 0;
      await inTransaction(db, store, 'readwrite', (os) => {
        const keys = os.getAllKeys();
        keys.onsuccess = () => {
          const have = new Set(keys.result.map(String));
          for (const r of records) {
            if (have.has(r.id)) continue;
            os.put(r);
            added += 1;
          }
        };
      });
      return added;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Asking the browser to keep the data (D41)

/**
 * The Storage API's persistent mode. Until a browser grants it, everything Prepdraw keeps is "best-effort": the
 * browser may clear the whole site's data on its own when space runs short or the site has not been used for a while.
 * `state()` only reads the mode and never prompts, so it may run at start. `ask()` is the request: the app calls it
 * only after the student has saved something (a round, or turning recording on), never on load, and it asks at most
 * once per page load, so a browser that prompts (Firefox) is not asked again on the next save. Neither one throws.
 * The answers: 'kept' (the browser agreed), 'may-clear' (it did not), 'unknown' (no Storage API, or it failed).
 * @param {{persisted?: () => Promise<boolean>, persist?: () => Promise<boolean>} | null | undefined} manager
 *   navigator.storage, or null
 */
export function keeper(manager) {
  const has = (name) => !!manager && typeof (/** @type {any} */ (manager)[name]) === 'function';
  /** @type {Promise<'kept' | 'may-clear' | 'unknown'> | null} */
  let request = null;
  const read = async () => {
    if (!has('persisted')) return 'unknown';
    try {
      return (await /** @type {any} */ (manager).persisted()) === true ? 'kept' : 'may-clear';
    } catch {
      return 'unknown';
    }
  };
  return {
    /** @returns {Promise<'kept' | 'may-clear' | 'unknown'>} */
    state: read,
    /** @returns {Promise<'kept' | 'may-clear' | 'unknown'>} */
    ask() {
      if (request) return request;
      request = (async () => {
        if ((await read()) === 'kept') return 'kept';
        if (!has('persist')) return 'unknown';
        try {
          return (await /** @type {any} */ (manager).persist()) === true ? 'kept' : 'may-clear';
        } catch {
          return 'unknown';
        }
      })();
      return request;
    },
    /** True once this page load has made its one request. */
    get asked() {
      return request !== null;
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The round in progress

/**
 * The round in progress, saved on every change so a refresh can restore it. Each tab has its own, so two tabs never
 * write over each other's: the first is kept under `current`, one dealt while that is taken under `current:` and a few
 * random letters. A refresh keeps the note in session storage. A duplicated tab starts with a copy of that note.
 * @param {ReturnType<typeof kvStore>} kv
 * @param {ReturnType<typeof kvStore>} tab session storage
 */
function roundInProgress(kv, tab, channel = null, onWipe = () => {}) {
  const heldByOthers = new Set();
  const tabId = Math.random().toString(36).slice(2, 10);
  const read = (slot) => {
    const saved = kv.get(slot, null);
    if (!saved || typeof saved !== 'object' || saved.v !== 1) return null;
    if (saved.timer !== null && saved.timer !== undefined && !isTimer(saved.timer)) return null;
    return saved;
  };
  const idOf = (round) => round.id ?? null;
  const all = () =>
    kv
      .keys()
      .filter((k) => k === 'current' || k.startsWith('current:'))
      .map((slot) => ({ slot, round: read(slot) }))
      .filter(({ round }) => round !== null);
  // If session storage is full, keep the slot on this page so every edit updates the same draft.
  let unsavedNote = null;
  const readNote = () => unsavedNote ?? tab.get('round', null);
  const forgetNote = () => {
    unsavedNote = null;
    tab.remove('round');
  };
  /** This tab's slot, while it is empty or still holds this tab's round. */
  const mine = () => {
    const own = readNote();
    if (!own || typeof own.slot !== 'string') return null;
    const there = read(own.slot);
    return there && idOf(there) !== own.id ? null : { ...own, round: there };
  };
  const send = (msg) => {
    try {
      channel.postMessage({ ...msg, sender: tabId });
    } catch {
      // BroadcastChannel can refuse messages after close or in restricted contexts.
    }
  };
  const onMessage = (event) => {
    const msg = event && event.data;
    if (!msg || typeof msg !== 'object' || msg.sender === tabId) return;
    if (msg.type === 'who-holds') {
      const own = mine();
      if (own && own.round) send({ type: 'held', slot: own.slot });
    } else if (msg.type === 'held' && typeof msg.slot === 'string') {
      heldByOthers.add(msg.slot);
    } else if (msg.type === 'wipe') onWipe(msg.id);
  };
  if (channel) channel.addEventListener('message', onMessage);
  const note = (slot, round) => {
    const next = { slot, id: idOf(round) };
    try {
      tab.set('round', next);
      unsavedNote = null;
    } catch {
      unsavedNote = next;
    }
  };
  const write = (slot, round) => {
    kv.set(slot, round);
    note(slot, round);
    // For a tab that is starting right now: it may have asked before this round was here.
    if (channel) send({ type: 'held', slot });
  };
  /** Removes a saved round that is no longer wanted; if the browser refuses, it is only skipped. */
  const drop = (slot) => {
    try {
      kv.remove(slot);
    } catch {
      // It is looked at again on the next start.
    }
    return false;
  };
  const newSlot = () => `current:${Math.random().toString(36).slice(2, 10)}`;
  /** Asks the open tabs which saved rounds they hold, and gives them a moment to answer. A frozen tab does not. */
  const probe = (waitMs) => {
    if (!channel || all().length === 0) return Promise.resolve();
    send({ type: 'who-holds' });
    return new Promise((resolve) => setTimeout(resolve, waitMs));
  };
  const stop = () => {
    if (!channel) return;
    channel.removeEventListener('message', onMessage);
    try {
      channel.close();
    } catch {
      // Ignore errors closing an already closed channel.
    }
  };
  return {
    probe,
    stop,
    forgetNote,
    notify: (id) => send({ type: 'wipe', id }),
    api: {
      /**
       * The round to go on with: this tab's own, or else the newest one saved, which moves to this tab.
       * @param {(round: any) => boolean} [finished] true for a copy that holds nothing the log does not; it is removed
       */
      get(finished = () => false) {
        const own = mine();
        if (own && heldByOthers.has(own.slot)) {
          // A duplicated tab inherited the original's note. Never use it to save or discard the original.
          forgetNote();
          if (own.round && !finished(own.round)) {
            try {
              write(newSlot(), own.round);
              return own.round;
            } catch {
              return null; // No room for a separate copy.
            }
          }
        } else if (own && own.round && !finished(own.round)) return own.round;
        const candidates = all()
          .filter(({ slot, round }) => !finished(round) || drop(slot))
          .sort((a, b) => (Date.parse(b.round.startedAt) || 0) - (Date.parse(a.round.startedAt) || 0));
        for (const entry of candidates) {
          try {
            write(newSlot(), entry.round);
          } catch {
            // No room for a second copy; give this place up when another open tab already holds it.
            if (heldByOthers.has(entry.slot)) continue;
            note(entry.slot, entry.round);
            return entry.round;
          }
          drop(entry.slot);
          return entry.round;
        }
        return null;
      },
      /** @param {{v: 1, timer?: any} & Record<string, unknown>} round */
      set(round) {
        if (!round || typeof round !== 'object' || round.v !== 1) throw new StoreError('bad-input', 'A round in progress needs v: 1.');
        const own = mine();
        write(own ? own.slot : read('current') ? newSlot() : 'current', round);
      },
      /** Forgets this tab's round, and no other tab's. */
      clear() {
        const own = mine();
        forgetNote();
        if (own) kv.remove(own.slot);
      },
      /** The ids of every round in progress, in any tab. */
      ids() {
        return all().map(({ round }) => round.id);
      },
      /** True when another tab has a copy of this round too. @param {string} id */
      shared(id) {
        const own = readNote();
        return all().some(({ slot, round }) => round.id === id && !(own && own.slot === slot));
      },
      /**
       * True when another tab has just moved this tab's round to itself (see `get`), so this tab should save its own
       * again. `key` is the key a `storage` event names. After "Delete all" the round is nowhere, and this is false.
       * @param {string | null} key
       */
      taken(key) {
        const own = readNote();
        return !!own && key === PREFIX + own.slot && !kv.keys().includes(own.slot) && this.ids().includes(own.id);
      },
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// The store the app uses

/**
 * @param {object} [options]
 * @param {Storage | null} [options.storage]     localStorage, or null
 * @param {Storage | null} [options.session]     sessionStorage, or null
 * @param {IDBFactory | null} [options.indexedDB]
 * @param {CacheStorage | null} [options.caches]  for "Delete all" (the service worker's caches)
 * @param {any} [options.storageManager]          navigator.storage, for asking the browser to keep the data (D41)
 * @param {any} [options.broadcast]               BroadcastChannel constructor, so two tabs do not share one full slot
 * @param {(id: string) => void} [options.onWipe]  called when another tab deletes everything (the id dedups the notice)
 * @param {number} [options.broadcastWaitMs]      how long to wait for open tabs to claim saved rounds
 * @param {string} [options.dbName]
 * @param {number} [options.timeoutMs]
 */
export async function openStore({ storage = null, session = null, indexedDB = null, caches = null, storageManager = null, broadcast = null, onWipe = () => {}, broadcastWaitMs = 40, dbName = DB_NAME, timeoutMs } = {}) {
  const kv = kvStore(storage);
  const tab = kvStore(session);
  let channel = null;
  if (broadcast) {
    try {
      channel = new broadcast(`${PREFIX}round`);
    } catch {
      channel = null;
    }
  }
  const current = roundInProgress(kv, tab, channel, onWipe);
  // The tabs answer while the database opens, so the wait costs the start little.
  const answered = current.probe(broadcastWaitMs);
  /** @type {IDBDatabase | null} */
  let db = null;
  let dbProblem = null;
  if (indexedDB) {
    try {
      db = await openDatabase(indexedDB, { name: dbName, timeoutMs });
    } catch (e) {
      dbProblem = e;
    }
  }

  const isTopic = (t) => !!t && typeof t.id === 'string' && typeof t.text === 'string' && Array.isArray(t.tags);
  /** @type {Record<string, Table | null>} */
  const tables = {};
  let logWhere;
  /** Rows a localStorage fallback kept on an earlier visit (when the database would not open), moved in now. */
  const merged = { rounds: 0, topics: 0, waiting: 0 };
  let mergeProblem = null;
  if (db) {
    kv.fullMessage = MESSAGES.quotaSmall;
    for (const t of TABLES) tables[t] = idbTable(db, t);
    logWhere = 'indexeddb';
    if (kv.persistent) {
      for (const name of ['rounds', 'topics']) {
        const key = `table:${name}`;
        const read = () => {
          const rows = kv.get(key, null);
          if (!rows || typeof rows !== 'object' || Array.isArray(rows)) return null;
          return Object.values(rows).filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id !== '' && (name === 'rounds' || isTopic(r)));
        };
        const records = read();
        if (!records) continue;
        try {
          /** @type {(record: any) => boolean} */
          let arrived;
          if (name === 'rounds') {
            merged.rounds = await /** @type {any} */ (tables.rounds).mergeMissing(records);
            const ids = new Set(records.map((r) => r.id));
            arrived = (r) => ids.has(r.id);
          } else {
            // Each store gives out its own ids, so the same id can be two topics: topics are told apart by their words.
            const bank = await /** @type {Table} */ (tables.topics).update((stored) => {
              const both = mergeTopics(stored.filter(isTopic), records);
              merged.topics = both.added;
              return both.bank;
            });
            // Another tab can add tags to the same question while the transaction runs.
            const tags = new Map(bank.map((t) => [topicKey(t.text), new Set(t.tags)]));
            arrived = (t) => {
              const saved = tags.get(topicKey(t.text));
              return !!saved && t.tags.every((tag) => saved.has(tag));
            };
          }
          // Cleared only after the database has committed them, and only those: a failure, a full bank or a tab still
          // using this storage leaves the rest where they are.
          const left = (read() || []).filter((r) => !arrived(r));
          if (left.length) {
            kv.set(key, Object.fromEntries(left.map((r) => [r.id, r])));
            merged.waiting += left.length;
            mergeProblem = new StoreError('quota', MESSAGES.mergeWaiting);
          } else kv.remove(key);
        } catch (e) {
          merged.waiting += records.length;
          mergeProblem = e;
        }
      }
    }
  } else if (kv.persistent) {
    tables.rounds = localTable(kv, 'rounds');
    tables.topics = localTable(kv, 'topics');
    tables.recordings = null;
    logWhere = 'localstorage';
  } else {
    tables.rounds = memoryTable();
    tables.topics = memoryTable();
    tables.recordings = null;
    logWhere = 'memory';
  }

  const status = {
    settings: kv.persistent ? 'localstorage' : 'memory',
    log: logWhere,
    recordings: db ? 'indexeddb' : 'none',
    /** True when nothing will outlast this visit. */
    temporary: !kv.persistent && !db,
    problem: dbProblem ? /** @type {Error} */ (dbProblem).message : null,
    /** How many fallback rows were moved into the database at this start, and how many are still waiting. */
    merged,
    mergeProblem: mergeProblem ? MESSAGES.mergeWaiting : null,
  };

  const rounds = /** @type {Table} */ (tables.rounds);
  const topics = /** @type {Table} */ (tables.topics);
  const recordings = tables.recordings;
  let lastRejected = 0;
  await answered;

  return {
    status,

    /** Whether the browser has agreed to keep the data, and the one request per page load (D41). */
    keep: keeper(storageManager),

    settings: {
      /** @param {Record<string, unknown>} defaults */
      get(defaults = {}) {
        const saved = kv.get('settings', {});
        return { ...defaults, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
      },
      /** @param {Record<string, unknown>} value */
      set(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new StoreError('bad-input', 'Settings must be an object.');
        kv.set('settings', value);
      },
    },

    current: current.api,

    rounds: {
      async saveBallot(record) {
        const clean = normalizeRound(record);
        if (!clean) throw new StoreError('bad-input', 'That round could not be saved: a field is missing or out of range.');
        let there = null;
        let saved = clean;
        const choose = (raw) => {
          there = normalizeRound(raw);
          if (there && JSON.stringify(there) !== JSON.stringify(clean)) saved = { ...clean, id: newRoundId() };
        };
        if (db) {
          // A second tab must see the first ballot before deciding whether it needs a new id (D42).
          let writeError;
          await inTransaction(db, 'rounds', 'readwrite', (log) => {
            const prior = log.get(clean.id);
            prior.onsuccess = () => {
              try {
                choose(prior.result);
                log.put(saved);
              } catch (e) {
                writeError = wrap(e, 'save that');
                log.transaction.abort();
              }
            };
          }).catch((e) => {
            throw writeError || e;
          });
        } else {
          await rounds.update((rows) => {
            choose(rows.find((r) => r.id === clean.id));
            return [...rows.filter((r) => r.id !== saved.id), saved];
          });
        }
        return { saved, there, beside: saved.id !== clean.id };
      },
      /** Saves a finished round (validated first). */
      async add(record) {
        const clean = normalizeRound(record);
        if (!clean) throw new StoreError('bad-input', 'That round could not be saved: a field is missing or out of range.');
        await rounds.put(clean);
        return clean;
      },
      /** Every valid round, newest first. Damaged records are skipped and counted in `rejected`. */
      async list() {
        const all = await rounds.all();
        const good = [];
        let bad = 0;
        for (const raw of all) {
          const r = normalizeRound(raw);
          if (r) good.push(r);
          else bad += 1;
        }
        lastRejected = bad;
        return good.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
      },
      get rejected() {
        return lastRejected;
      },
      async get(id) {
        return normalizeRound(await rounds.get(id));
      },
      async remove(id) {
        if (!db) return rounds.delete(id);
        // A failed audio deletion must roll back the log deletion too.
        await inTransaction(db, ['rounds', 'recordings'], 'readwrite', (log) => {
          const audio = log.transaction.objectStore('recordings');
          log.delete(id);
          const all = audio.getAll();
          all.onsuccess = () => {
            for (const r of all.result) if (r.roundId === id) audio.delete(r.id);
          };
        });
      },
      async clear() {
        await rounds.clear();
      },
    },

    topics: {
      async list() {
        return (await topics.all()).filter(isTopic);
      },
      /**
       * Changes the bank that is stored now, which another tab may have changed since this one read it. `change` gets
       * the stored topics and returns the new list, at once (no waiting). All or nothing; resolves with the new list.
       * @param {(topics: any[]) => any[]} change
       */
      async update(change) {
        return topics.update((rows) => change(rows.filter(isTopic)));
      },
      /** Replaces the whole bank in one step (all or nothing). */
      async replace(list) {
        await topics.replaceAll(list);
      },
      async clear() {
        await topics.clear();
      },
    },

    /** Null when recordings cannot be kept (no IndexedDB). */
    recordings: recordings
      ? {
          /** @param {{id: string, roundId: string, blob: Blob, mime: string, durationMs: number}} rec */
          async put(rec) {
            if (!rec || typeof rec.id !== 'string' || typeof rec.roundId !== 'string' || typeof rec.mime !== 'string') {
              throw new StoreError('bad-input', 'A recording needs an id, a round id and a type.');
            }
            await recordings.put({ ...rec, savedAt: new Date().toISOString() });
          },
          async get(id) {
            return recordings.get(id);
          },
          async remove(id) {
            await recordings.delete(id);
          },
          async list() {
            return recordings.all();
          },
          async clear() {
            await recordings.clear();
          },
        }
      : null,

    /** How much "Delete all" would remove, for the screen to say before it asks. */
    async counts() {
      const n = async (t) => {
        if (!t) return 0;
        try {
          return (await t.all()).length;
        } catch {
          return 0;
        }
      };
      return { rounds: await n(rounds), topics: await n(topics), recordings: await n(recordings) };
    },

    /** Notify open tabs by channel and, where that is missing, a short-lived storage key. */
    notifyWipe(state) {
      const id = state + ':' + Math.random().toString(36).slice(2);
      current.notify(id);
      try {
        kv.set('wipe', id);
        kv.remove('wipe');
      } catch {
        // Full or refused storage: the broadcast already carries the notice.
      }
    },

    /** Forgets this tab's own small keys: the note naming its round in progress, and its session storage. */
    forgetTab() {
      try {
        current.forgetNote();
        tab.clearAll();
      } catch {
        // Session storage can refuse; the wipe itself does not depend on this.
      }
    },

    /**
     * "Delete all": the log, the bank, the recordings, settings, the round in progress and the app's caches.
     * Returns what it could not clear, so the screen can say so instead of claiming success.
     */
    async wipeAll() {
      const failed = [];
      // Clearing fallback storage cannot clear rounds or recordings kept in a database this visit cannot open.
      if (!db) failed.push('the browser database');
      for (const [name, t] of Object.entries(tables)) {
        if (!t) continue;
        try {
          await t.clear();
        } catch {
          failed.push(name);
        }
      }
      try {
        kv.clearAll();
        current.forgetNote();
        tab.clearAll();
      } catch {
        failed.push('settings');
      }
      // Clearing the memory fallback cannot remove a previous visit's local data.
      if (!kv.persistent) failed.push('settings and the round in progress');
      if (caches) {
        try {
          for (const key of await caches.keys()) if (key.startsWith(CACHE_PREFIX)) await caches.delete(key);
        } catch {
          failed.push('caches');
        }
      }
      return { ok: failed.length === 0, failed };
    },

    /** Closes the database (tests, and before deleting it). */
    close() {
      current.stop();
      if (db) db.close();
    },
  };
}
