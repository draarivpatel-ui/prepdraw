// Fakes of the browser storage APIs that src/engine/store.js uses, for Node (which has no IndexedDB). They cover
// only the parts the store calls, with the behaviour that matters: localStorage throws QuotaExceededError when full
// and keeps the old value; an IndexedDB transaction applies all of its writes or none of them, and aborts with
// QuotaExceededError when the database would grow past its quota. test/browser.test.js runs the same store on the
// real APIs in Chrome.

function domError(name, message = name) {
  const e = new Error(message);
  e.name = name;
  return e;
}

/** @param {{quotaChars?: number, refuse?: boolean}} [options] */
export function fakeLocalStorage({ quotaChars = Infinity, refuse = false } = {}) {
  /** @type {Map<string, string>} */
  const data = new Map();
  const guard = () => {
    if (refuse) throw domError('SecurityError', 'The operation is insecure.');
  };
  const size = () => [...data].reduce((n, [k, v]) => n + k.length + v.length, 0);
  return {
    get length() {
      guard();
      return data.size;
    },
    key(i) {
      guard();
      return [...data.keys()][i] ?? null;
    },
    getItem(k) {
      guard();
      return data.has(k) ? /** @type {string} */ (data.get(k)) : null;
    },
    setItem(k, v) {
      guard();
      const value = String(v);
      const old = data.get(k);
      const next = size() - (old === undefined ? 0 : k.length + old.length) + k.length + value.length;
      if (next > quotaChars) throw domError('QuotaExceededError', 'The quota has been exceeded.');
      data.set(k, value);
    },
    removeItem(k) {
      guard();
      data.delete(k);
    },
    clear() {
      guard();
      data.clear();
    },
    /** test access */
    _data: data,
  };
}

function sizeOf(value) {
  return JSON.stringify(value, (_, x) => (x instanceof Blob ? 'b'.repeat(x.size) : x)).length;
}

/**
 * @param {{quotaBytes?: number, failOpen?: boolean, hangOpen?: boolean, abortDelete?: string}} [options]
 */
export function fakeIndexedDB({ quotaBytes = Infinity, failOpen = false, hangOpen = false, abortDelete } = {}) {
  /** @type {Map<string, {version: number, stores: Map<string, Map<string, any>>}>} */
  const dbs = new Map();

  function makeDb(rec) {
    let closed = false;
    const db = {
      objectStoreNames: { contains: (n) => rec.stores.has(n) },
      createObjectStore(n, { keyPath }) {
        if (keyPath !== 'id') throw new Error('this fake supports keyPath "id" only');
        rec.stores.set(n, new Map());
      },
      close() {
        closed = true;
      },
      onversionchange: null,
      transaction(names, mode) {
        if (closed) throw domError('InvalidStateError', 'The database connection is closing.');
        const list = Array.isArray(names) ? names : [names];
        for (const n of list) if (!rec.stores.has(n)) throw domError('NotFoundError', `No object store ${n}`);
        /** staged copies of every store in the transaction, taken when it starts running */
        const stage = new Map(list.map((n) => [n, new Map()]));
        const ops = [];
        let finished = false;
        const tx = {
          error: null,
          oncomplete: null,
          onerror: null,
          onabort: null,
          abort() {
            if (finished) throw domError('InvalidStateError', 'The transaction has finished.');
            finished = true;
            tx.error = tx.error || domError('AbortError');
            setTimeout(() => tx.onabort && tx.onabort({ target: tx }), 0);
          },
          objectStore(n) {
            if (!stage.has(n)) throw domError('NotFoundError', `${n} is not in this transaction`);
            const rows = /** @type {Map<string, any>} */ (stage.get(n));
            const request = (fn) => {
              const req = { result: undefined, error: null, onsuccess: null, onerror: null };
              ops.push(() => {
                req.result = fn();
                if (req.onsuccess) req.onsuccess({ target: req });
              });
              return req;
            };
            const write = () => {
              if (mode !== 'readwrite') throw domError('ReadOnlyError', 'The transaction is read-only.');
            };
            return {
              transaction: tx,
              put(value) {
                write();
                if (!value || typeof value.id !== 'string') throw domError('DataError', 'The object has no id.');
                const copy = structuredClone(value);
                return request(() => {
                  rows.set(copy.id, copy);
                  return copy.id;
                });
              },
              get(key) {
                return request(() => (rows.has(key) ? structuredClone(rows.get(key)) : undefined));
              },
              delete(key) {
                write();
                return request(() => {
                  if (n === abortDelete) tx.abort();
                  else rows.delete(key);
                });
              },
              getAll() {
                return request(() => [...rows.values()].map((v) => structuredClone(v)));
              },
              getAllKeys() {
                return request(() => [...rows.keys()]);
              },
              clear() {
                write();
                return request(() => {
                  rows.clear();
                });
              },
            };
          },
        };
        setTimeout(() => {
          if (finished) return;
          for (const [n, rows] of stage) for (const [k, v] of /** @type {Map<string, any>} */ (rec.stores.get(n))) rows.set(k, v);
          for (const op of ops) op();
          if (finished) return;
          if (mode === 'readwrite') {
            let total = 0;
            for (const [n, rows] of rec.stores) {
              const r = stage.has(n) ? stage.get(n) : rows;
              for (const v of /** @type {Map<string, any>} */ (r).values()) total += sizeOf(v);
            }
            if (total > quotaBytes) {
              finished = true;
              tx.error = domError('QuotaExceededError', 'The quota has been exceeded.');
              if (tx.onerror) tx.onerror({ target: tx, preventDefault() {} });
              if (tx.onabort) tx.onabort({ target: tx });
              return;
            }
            for (const [n, rows] of stage) rec.stores.set(n, rows);
          }
          finished = true;
          if (tx.oncomplete) tx.oncomplete({ target: tx });
        }, 0);
        return tx;
      },
    };
    return db;
  }

  return {
    open(name, version) {
      const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
      if (hangOpen) return req;
      setTimeout(() => {
        if (failOpen) {
          req.error = domError('InvalidStateError', 'A mutation operation was attempted on a database that did not allow mutations.');
          if (req.onerror) req.onerror({ target: req });
          return;
        }
        let rec = dbs.get(name);
        if (!rec) {
          rec = { version: 0, stores: new Map() };
          dbs.set(name, rec);
        }
        const db = makeDb(rec);
        req.result = db;
        if (rec.version < version) {
          rec.version = version;
          if (req.onupgradeneeded) req.onupgradeneeded({ target: req });
        }
        if (req.onsuccess) req.onsuccess({ target: req });
      }, 0);
      return req;
    },
    /** test access */
    _dbs: dbs,
  };
}

/** A fake CacheStorage with named caches. */
export function fakeCaches(names = []) {
  const set = new Set(names);
  return {
    async keys() {
      return [...set];
    },
    async delete(name) {
      return set.delete(name);
    },
    _names: set,
  };
}
