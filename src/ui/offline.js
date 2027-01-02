// Offline use: registers the service worker (site/sw.js), which keeps the site's own files in this browser, and
// reports what happened in words the Settings screen shows. The worker never touches the log, the topics or the
// recordings. "Delete all" removes the worker and its files too (store.wipeAll and forget() below).

export const OFFLINE_TEXT = Object.freeze({
  checking: 'Checking whether Prepdraw is saved for offline use.',
  unknown: 'Prepdraw could not check the offline copy. Reload with a connection to check again.',
  ready: 'Saved in this browser. The practice room opens with the Wi-Fi off.',
  unsupported: 'This browser cannot keep Prepdraw for offline use. It still runs while this page is open, with or without a connection.',
  failed: 'Prepdraw could not save itself for offline use. It still runs while this page is open; reload it with a connection to try again.',
  removed: 'The offline copy was deleted. Reload this page with a connection to save it again.',
});

/** @returns {ServiceWorkerContainer | null} */
function container() {
  try {
    return 'serviceWorker' in navigator ? navigator.serviceWorker : null;
  } catch {
    return null;
  }
}

/**
 * Asks the active worker whether the offline copy is truly whole, over a MessageChannel. An activated worker only
 * means its install finished; a file the browser later dropped from the cache (or a copy cleared by hand) is found
 * here. With `repair` the worker saves the copy again before answering. Resolves 'ready' only when the worker itself
 * answers true. A missing copy is 'failed'; no reply is 'unknown'. Never throws.
 * @param {boolean} [repair]
 * @param {number} [timeoutMs]
 */
export async function checkOffline(repair = false, timeoutMs = 3000) {
  try {
    const sw = container();
    if (!sw) return 'failed';
    const scope = new URL('../', location.href).href;
    const reg = await sw.getRegistration(scope);
    if (!reg || reg.scope !== scope) return 'failed';
    // A first visit still saving its files is no failure.
    if (!reg.active) return reg.installing || reg.waiting ? 'unknown' : 'failed';
    const worker = reg.active;
    return await new Promise((ok) => {
      const channel = new MessageChannel();
      const finish = (state) => {
        clearTimeout(timer);
        channel.port1.close();
        ok(state);
      };
      const timer = setTimeout(() => finish('unknown'), timeoutMs);
      channel.port1.onmessage = (event) => finish(event.data === true ? 'ready' : 'failed');
      try {
        worker.postMessage({ type: 'offline-copy', repair }, [channel.port2]);
      } catch {
        finish('failed');
      }
    });
  } catch {
    return 'failed';
  }
}

/**
 * Registers the worker and resolves with 'ready', 'unsupported', 'unknown' or 'failed'. Never throws. 'ready' is the worker's
 * own answer that the copy is whole (repairing it first), never the activation alone.
 * @param {number} [timeoutMs]
 */
export async function keepOffline(timeoutMs = 20000) {
  const sw = container();
  if (!sw) return 'unsupported';
  try {
    // The page is app/index.html, so the worker one folder up covers the home, privacy and app pages.
    const reg = await sw.register('../sw.js', { scope: '../' });
    // A previous release can still be active and not understand the copy check. Give the browser a bounded
    // chance to find its replacement, without waiting on the network indefinitely on an offline visit.
    const checkMs = Math.min(timeoutMs, 3000);
    if (reg.active && !reg.installing && !reg.waiting) {
      let timer;
      try {
        await Promise.race([reg.update(), new Promise((ok) => { timer = setTimeout(ok, checkMs); })]);
      } catch {
        // Offline: the installed worker can still answer from its cache.
      } finally {
        clearTimeout(timer);
      }
    }
    const worker = reg.installing || reg.waiting;
    if (!worker) return reg.active ? checkOffline(true, checkMs) : 'failed';
    // A worker whose files could not all be saved ends 'redundant'; one that saved them ends 'activated'.
    return await new Promise((ok) => {
      const finish = () => {
        clearTimeout(timer);
        worker.removeEventListener('statechange', look);
        ok(reg.active ? checkOffline(true, checkMs) : worker.state === 'redundant' ? 'failed' : 'unknown');
      };
      const look = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') finish();
      };
      const timer = setTimeout(finish, reg.active ? checkMs : timeoutMs);
      worker.addEventListener('statechange', look);
      look();
    });
  } catch {
    return 'failed';
  }
}

/** Removes Prepdraw's service worker (for "Delete all"). Resolves true when none is left. */
export async function forget() {
  const sw = container();
  if (!sw) return true;
  try {
    const regs = await sw.getRegistrations();
    // Other apps on this origin can have their own workers, including one at the site root.
    const scope = new URL('../', location.href).href;
    const results = await Promise.all(regs.filter((r) => r.scope === scope).map((r) => r.unregister()));
    return results.every(Boolean);
  } catch {
    return false;
  }
}
