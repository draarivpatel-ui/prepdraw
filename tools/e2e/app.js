// Helpers for driving the built practice room in headless Chrome: wait until it is ready (fonts included), click,
// press keys, move a saved round back in time (so a screenshot or test can show minute 12 of prep without waiting
// 12 minutes, through the app's own refresh-restore), and seed invented demo rounds marked "demo data".

const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** Waits for the page's boot to finish and its fonts to load. */
export async function ready(page) {
  return page.evaluate(`new Promise((ok, fail) => {
    const t0 = Date.now();
    const tick = async () => {
      const r = document.documentElement.dataset.ready;
      const isApp = !!document.getElementById('view-round');
      if (!isApp || r) {
        await document.fonts.ready;
        ok({ ready: r || 'static', fonts: [document.fonts.check('16px Gloock'), document.fonts.check('600 16px Barlow')] });
        return;
      }
      if (Date.now() - t0 > 10000) { fail(new Error('the app did not start')); return; }
      setTimeout(tick, 20);
    };
    tick();
  })`);
}

/** Records uncaught errors and rejected promises inside the page (watchPage misses some promise rejections). */
export async function trapErrors(page) {
  await page.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.__errors = []; addEventListener('error', (e) => window.__errors.push(String(e.message))); addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason && e.reason.stack || e.reason)));`,
  });
}

export async function pageErrors(page) {
  return page.evaluate('window.__errors || []');
}

export async function goto(page, url) {
  await page.goto(url);
  return ready(page);
}

export async function click(page, selector) {
  const ok = await page.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.click(); return true; })()`);
  if (!ok) throw new Error(`nothing to click at ${selector}`);
}

/** Clicks the middle of an element with the mouse, so focus moves as it does for a person (`click` above moves none). */
export async function mouseClick(page, selector) {
  const at = await page.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!at) throw new Error(`nothing to click at ${selector}`);
  for (const type of ['mousePressed', 'mouseReleased']) await page.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
}

export async function wait(page, expression, timeoutMs = 10000) {
  const t0 = Date.now();
  for (;;) {
    if (await page.evaluate(`!!(${expression})`)) return;
    if (Date.now() - t0 > timeoutMs) throw new Error(`timed out waiting for ${expression}`);
    await sleep(40);
  }
}

/** Presses one key through the DevTools input domain, as a keyboard would. */
export async function press(page, key) {
  const named = {
    Tab: { code: 'Tab', keyCode: 9 },
    Enter: { code: 'Enter', keyCode: 13, text: '\r' },
    ' ': { code: 'Space', keyCode: 32, text: ' ' },
    Escape: { code: 'Escape', keyCode: 27 },
    ArrowRight: { code: 'ArrowRight', keyCode: 39 },
    ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
    ArrowDown: { code: 'ArrowDown', keyCode: 40 },
    ArrowUp: { code: 'ArrowUp', keyCode: 38 },
    Backspace: { code: 'Backspace', keyCode: 8 },
  };
  const info = named[key] || { code: `Key${key.toUpperCase()}`, keyCode: key.toUpperCase().charCodeAt(0), text: key };
  const base = { key, code: info.code, windowsVirtualKeyCode: info.keyCode, nativeVirtualKeyCode: info.keyCode };
  await page.send('Input.dispatchKeyEvent', { type: info.text ? 'keyDown' : 'rawKeyDown', ...base, text: info.text, unmodifiedText: info.text });
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

/**
 * Moves the saved round's running clocks back by `ms` and reloads, so the app restores the round as if that much
 * time had passed. Uses the app's own storage key; nothing in the app is changed for this.
 */
export async function shiftRound(page, ms) {
  await page.evaluate(`(() => {
    const key = 'prepdraw:v1:current';
    const r = JSON.parse(localStorage.getItem(key));
    for (const name of ['decision', 'prep', 'speech']) {
      const t = r[name];
      if (t && t.startedAt !== null && t.status !== 'stopped') { t.startedAt -= ${ms}; if (t.pausedAt !== null) t.pausedAt -= ${ms}; }
    }
    localStorage.setItem(key, JSON.stringify(r));
  })()`);
  await reload(page);
}

/** Reloads the page (a same-address goto with a hash would not reload) and waits for the app. */
export async function reload(page) {
  const loaded = page.waitFor('Page.loadEventFired', { timeoutMs: 20000 });
  loaded.catch(() => undefined); // awaited below, unless the reload itself fails first
  await page.send('Page.reload', {});
  await loaded;
  return ready(page);
}

/** Invented practice rounds for screenshots, each marked demo: true so the log shows "Demo data". */
export async function seedDemoRounds(page) {
  return page.evaluate(`(async () => {
    const S = await import(new URL('../js/engine/store.js', location.href).href);
    const B = await import(new URL('../js/engine/ballot.js', location.href).href);
    const F = await import(new URL('../js/engine/formats.js', location.href).href);
    const data = (await import(new URL('../js/engine/formats-data.js', location.href).href)).default;
    const { STARTER } = await import(new URL('../js/engine/starter.js', location.href).href);
    const store = await S.openStore({ storage: localStorage, indexedDB });
    const day = 24 * 3600 * 1000;
    const plan = [
      ['uil-informative', 0, 1754, 401, [3, 3, 2, 3, 3, 2, 3], 'Rushed the second point. Name the source and its date.'],
      ['uil-persuasive', 21, 1800, 433, [3, 4, 3, 3, 3, 3, 3], 'Ran 13 seconds over 7:00. Cut the third example.'],
      ['nsda-usx', 2, 1690, 412, [4, 3, 3, 4, 3, 4, 3], ''],
      ['uil-informative', 4, 1800, 398, [4, 4, 4, 3, 4, 3, 4], 'Cleaner preview. Slow down in the conclusion.'],
      ['tfa-ix', 32, 1720, 446, [4, 4, 3, 4, 4, 4, 3], 'Into the grace period. Time the intro.'],
      ['uil-persuasive', 25, 1800, 419, [4, 5, 4, 4, 4, 4, 4], ''],
    ];
    const cats = data.ballot.categories;
    let i = 0;
    for (const [id, topicNo, prep, speech, scores, notes] of plan) {
      const preset = F.getPreset(data, id);
      let ballot = B.emptyBallot(cats);
      cats.forEach((c, k) => { ballot = B.setScore(ballot, c.id, scores[k], data.ballot.scale); });
      ballot = B.setNotes(ballot, notes);
      const rec = B.makeRoundRecord({ id: 'demo' + i, at: new Date(Date.now() - (plan.length - i + 1) * 2 * day).toISOString(), preset, topic: STARTER.topics[topicNo].text, drawn: [], prepUsedMs: prep * 1000, speechMs: speech * 1000, ballot, demo: true });
      await store.rounds.add(rec);
      i += 1;
    }
    store.close();
    return i;
  })()`);
}

/** A full-page screenshot as a PNG buffer. */
export async function screenshot(page) {
  const m = /** @type {any} */ (await page.send('Page.getLayoutMetrics'));
  const size = m.cssContentSize || m.contentSize;
  const r = /** @type {any} */ (
    await page.send('Page.captureScreenshot', {
      format: 'png',
      captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1 },
    })
  );
  return Buffer.from(r.data, 'base64');
}
