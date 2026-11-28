// Headless Google Chrome over the DevTools protocol, with Node built-ins only (child_process and the global
// WebSocket). Each launch gets a throwaway profile folder under the scratch area, and close() quits Chrome and
// deletes that folder, also when the caller throws.
//
// Chrome is started with background networking, sync, extensions and component updates off, so the browser itself
// stays quiet; every request a page makes is still visible through the Network domain.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const CHROME_PATH = process.env.PREPDRAW_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
/** Scratch area for throwaway profiles (the build brief names this folder). */
export const SCRATCH = process.env.PREPDRAW_SCRATCH || (process.platform === 'darwin' ? '/private/tmp/prepdraw-build' : tmpdir());

export function chromeAvailable() {
  return existsSync(CHROME_PATH);
}

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * A minimal DevTools protocol client over one WebSocket, with flat sessions.
 */
class Cdp {
  /** @param {WebSocket} ws */
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    /** @type {Map<number, {ok: Function, fail: Function, method: string}>} */
    this.pending = new Map();
    /** @type {Set<(msg: any) => void>} */
    this.listeners = new Set();
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id !== undefined && this.pending.has(msg.id)) {
        const p = /** @type {any} */ (this.pending.get(msg.id));
        this.pending.delete(msg.id);
        if (msg.error) p.fail(new Error(`${p.method}: ${msg.error.message}`));
        else p.ok(msg.result);
        return;
      }
      for (const fn of this.listeners) fn(msg);
    });
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.fail(new Error(`${p.method}: DevTools connection closed`));
      this.pending.clear();
    });
  }

  /** @param {string} method @param {object} [params] @param {string} [sessionId] */
  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const msg = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((ok, fail) => {
      this.pending.set(id, { ok, fail, method });
      this.ws.send(JSON.stringify(msg));
    });
  }

  /** @param {(msg: any) => void} fn */
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /**
   * Waits for an event, optionally for one session and matching a test.
   * @param {string} method @param {{sessionId?: string, test?: (params: any) => boolean, timeoutMs?: number}} [options]
   */
  waitFor(method, { sessionId, test = () => true, timeoutMs = 15000 } = {}) {
    return new Promise((ok, fail) => {
      const timer = setTimeout(() => {
        off();
        fail(new Error(`timed out waiting for ${method}`));
      }, timeoutMs);
      const off = this.on((msg) => {
        if (msg.method !== method) return;
        if (sessionId && msg.sessionId !== sessionId) return;
        if (!test(msg.params)) return;
        clearTimeout(timer);
        off();
        ok(msg.params);
      });
    });
  }
}

/**
 * Starts Chrome and returns a connected client.
 * @param {{width?: number, height?: number, extraArgs?: string[], mute?: boolean}} [options]
 */
export async function launchChrome({ width = 1280, height = 900, extraArgs = [], mute = true } = {}) {
  if (!chromeAvailable()) throw new Error(`Google Chrome not found at ${CHROME_PATH}`);
  await mkdir(SCRATCH, { recursive: true });
  const profile = await mkdtemp(join(SCRATCH, 'chrome-profile-'));
  const args = [
    '--headless=new',
    `--user-data-dir=${profile}`,
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--disable-background-networking',
    '--disable-component-update',
    '--disable-default-apps',
    '--disable-domain-reliability',
    '--metrics-recording-only',
    ...(mute ? ['--mute-audio'] : []),
    '--password-store=basic',
    '--use-mock-keychain',
    `--window-size=${width},${height}`,
    ...extraArgs,
    'about:blank',
  ];
  const proc = spawn(CHROME_PATH, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  proc.stderr.on('data', (d) => {
    stderr = (stderr + String(d)).slice(-4000);
  });
  let exited = false;
  proc.on('exit', () => {
    exited = true;
  });

  const cleanup = async () => {
    if (!exited) {
      proc.kill('SIGTERM');
      for (let i = 0; i < 50 && !exited; i += 1) await sleep(100);
      if (!exited) proc.kill('SIGKILL');
      for (let i = 0; i < 20 && !exited; i += 1) await sleep(100);
    }
    for (let i = 0; ; i += 1) {
      try {
        await rm(profile, { recursive: true, force: true });
        break;
      } catch (error) {
        if (!['ENOTEMPTY', 'EBUSY', 'EPERM'].includes(error && error.code) || i === 19) throw error;
        await sleep(100);
      }
    }
  };

  try {
    // Chrome writes the port it chose to DevToolsActivePort in the profile folder.
    let portFile = null;
    for (let i = 0; i < 150 && !portFile; i += 1) {
      if (exited) throw new Error(`Chrome exited during start-up: ${stderr}`);
      try {
        portFile = await readFile(join(profile, 'DevToolsActivePort'), 'utf8');
      } catch {
        await sleep(100);
      }
    }
    if (!portFile) throw new Error('Chrome did not open its DevTools port');
    const [port, path] = portFile.trim().split('\n');
    const ws = new WebSocket(`ws://127.0.0.1:${port}${path}`);
    await new Promise((ok, fail) => {
      ws.addEventListener('open', ok, { once: true });
      ws.addEventListener('error', () => fail(new Error('could not connect to Chrome')), { once: true });
    });
    const cdp = new Cdp(ws);

    /** Opens a tab (sharing the profile, so the same storage) and returns a small client for it. */
    const openPage = async () => {
      const { targetId } = /** @type {any} */ (await cdp.send('Target.createTarget', { url: 'about:blank' }));
      const { sessionId } = /** @type {any} */ (await cdp.send('Target.attachToTarget', { targetId, flatten: true }));
      const tab = {
        sessionId,
        targetId,
        /** @param {string} method @param {object} [params] */
        send: (method, params) => cdp.send(method, params, sessionId),
        /** @param {string} method @param {{test?: (p: any) => boolean, timeoutMs?: number}} [o] */
        waitFor: (method, o = {}) => cdp.waitFor(method, { ...o, sessionId }),
        /** @param {(msg: any) => void} fn */
        on: (fn) => cdp.on((msg) => msg.sessionId === sessionId && fn(msg)),
        /**
         * Evaluates an expression in the page and returns its value (awaiting promises). Throws on an exception.
         * @param {string} expression
         */
        async evaluate(expression) {
          const r = /** @type {any} */ (await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, sessionId));
          if (r.exceptionDetails) {
            const d = r.exceptionDetails;
            throw new Error(`page threw: ${d.exception && d.exception.description ? d.exception.description : d.text}`);
          }
          return r.result.value;
        },
        /** Navigates and waits for the load event. @param {string} url */
        async goto(url) {
          const loaded = cdp.waitFor('Page.loadEventFired', { sessionId, timeoutMs: 20000 });
          const r = /** @type {any} */ (await cdp.send('Page.navigate', { url }, sessionId));
          if (r.errorText) throw new Error(`navigation to ${url} failed: ${r.errorText}`);
          await loaded;
        },
        /** Closes this tab. */
        async close() {
          await cdp.send('Target.closeTarget', { targetId });
        },
      };
      await tab.send('Page.enable');
      await tab.send('Runtime.enable');
      await tab.send('Log.enable');
      await tab.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
      return tab;
    };
    const page = await openPage();

    return {
      page,
      openPage,
      cdp,
      profile,
      async close() {
        try {
          await cdp.send('Browser.close');
        } catch {
          // already gone
        }
        try {
          ws.close();
        } catch {
          // already closed
        }
        await cleanup();
      },
    };
  } catch (e) {
    await cleanup();
    throw e;
  }
}

/**
 * Collects console errors, uncaught exceptions, CSP violations and every request a page makes.
 * @param {Awaited<ReturnType<typeof launchChrome>>['page']} page
 */
export async function watchPage(page) {
  await page.send('Network.enable');
  const errors = [];
  const requests = [];
  page.on((msg) => {
    if (msg.method === 'Runtime.exceptionThrown') errors.push(`exception: ${msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text}`);
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(`console.error: ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
    if (msg.method === 'Log.entryAdded' && (msg.params.entry.level === 'error' || msg.params.entry.source === 'security')) errors.push(`log: ${msg.params.entry.text}`);
    if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url);
  });
  return { errors, requests };
}
