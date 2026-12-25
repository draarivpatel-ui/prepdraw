// Offline use: registers the service worker (site/sw.js), which keeps the site's own files in this browser, and
// reports what happened in words the Settings screen shows. The worker never touches the log, the topics or the
// recordings. "Delete all" removes the worker and its files too (store.wipeAll and forget() below).

export const OFFLINE_TEXT = Object.freeze({
  checking: 'Checking whether Prepdraw is saved for offline use.',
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
 * Registers the worker and resolves with 'ready', 'unsupported' or 'failed'. Never throws.
 * @param {number} [timeoutMs]
 */
export async function keepOffline(timeoutMs = 20000) {
  const sw = container();
  if (!sw) return 'unsupported';
  try {
    // The page is app/index.html, so the worker one folder up covers the home, privacy and app pages.
    const reg = await sw.register('../sw.js', { scope: '../' });
    if (reg.active) return 'ready';
    const worker = reg.installing || reg.waiting;
    if (!worker) return 'failed';
    // A worker whose files could not all be saved ends 'redundant'; one that saved them ends 'activated'.
    return await new Promise((ok) => {
      const timer = setTimeout(() => ok('failed'), timeoutMs);
      const look = () => {
        if (worker.state === 'activated' || worker.state === 'redundant') {
          clearTimeout(timer);
          ok(worker.state === 'activated' ? 'ready' : 'failed');
        }
      };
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
