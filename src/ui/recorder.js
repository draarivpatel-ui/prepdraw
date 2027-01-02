// Audio self-recording of the speech (APP-PLAN 7.5): off by default, feature-detected, and the microphone is asked
// for only when the speaker turns recording on in Settings (and again when a speech starts, which the browser answers
// from that choice). The audio goes into this browser's own database as it is recorded, every two seconds, so a
// refresh or a closed tab keeps what was said up to that moment. Nothing is sent anywhere.

/** Why recording cannot be used here, in the screen's words, or null when it can. */
export function recordingProblem({ canKeep }) {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (typeof MediaRecorder === 'undefined' || !md || typeof md.getUserMedia !== 'function') {
    return 'This browser cannot record audio, so recording is off. Everything else works as usual.';
  }
  if (!canKeep) {
    return "This browser is not letting Prepdraw use its database, so a recording could not be kept and recording is off. Rounds still save.";
  }
  return null;
}

/** The words for a microphone that would not start, naming the problem and the way out. */
export function micProblem(e) {
  const name = e && e.name ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
    return 'The browser did not allow the microphone, so recording is off. To record, allow the microphone for this site in the browser\'s site settings, then turn recording on again.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') {
    return 'No microphone was found, so recording is off. Connect one, then turn recording on again.';
  }
  if (name === 'TimeoutError') {
    return 'The browser did not answer the request for the microphone, so recording is off. Look for its permission prompt, or the microphone setting for this site, then turn recording on again.';
  }
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') {
    return 'The microphone is busy or could not start, so recording is off. Close any other app using it, then turn recording on again.';
  }
  return `The microphone could not be started${name ? ` (${name})` : ''}, so recording is off. Turn recording on again to retry.`;
}

/**
 * Asks for the microphone, but gives up after `ms` when the browser never answers (a prompt left open, or a browser
 * whose audio does not start). A stream that arrives after that is let go at once, so the microphone is never left on.
 */
function openMicrophone(ms) {
  return new Promise((ok, fail) => {
    let late = false;
    const timer = setTimeout(() => {
      late = true;
      const e = new Error('the browser did not answer the request for the microphone');
      e.name = 'TimeoutError';
      fail(e);
    }, ms);
    navigator.mediaDevices.getUserMedia({ audio: true }).then(
      (stream) => {
        clearTimeout(timer);
        if (late) for (const t of stream.getTracks()) t.stop();
        else ok(stream);
      },
      (e) => {
        clearTimeout(timer);
        if (!late) fail(e);
      },
    );
  });
}

/** Asks for the microphone once and lets it go at once (Settings, when recording is turned on). */
export async function checkMicrophone(ms = 15000) {
  const stream = await openMicrophone(ms);
  for (const t of stream.getTracks()) t.stop();
}

function pickType() {
  for (const t of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
    try {
      if (MediaRecorder.isTypeSupported(t)) return t;
    } catch {
      // older browsers throw for unknown types
    }
  }
  return '';
}

/** A file extension for a recording's type. */
export function extensionFor(mime) {
  if (/mp4|aac|m4a/.test(mime)) return 'm4a';
  if (/ogg/.test(mime)) return 'ogg';
  if (/wav/.test(mime)) return 'wav';
  return 'webm';
}

/**
 * Starts recording. `onData(blob)` is called every `sliceMs` with everything recorded so far, so the caller can keep
 * it; `stop()` resolves with the whole recording. Throws (rejects) when the microphone cannot be opened.
 * @param {{onData: (blob: Blob) => void, onFail: (e: unknown) => void, sliceMs?: number, waitMs?: number}} handlers
 */
export async function startRecording({ onData, onFail, sliceMs = 2000, waitMs = 10000 }) {
  const stream = await openMicrophone(waitMs);
  // Release the tracks now even if the recorder's final data and stop events arrive later.
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    for (const t of stream.getTracks()) t.stop();
  };
  const type = pickType();
  let rec;
  try {
    rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
  } catch (e) {
    release();
    throw e;
  }
  /** @type {Blob[]} */
  const parts = [];
  const mime = () => rec.mimeType || type || 'audio/webm';
  const whole = () => new Blob(parts, { type: mime() });
  let finished = null;
  const ended = new Promise((ok) => {
    finished = ok;
  });
  rec.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      parts.push(ev.data);
      onData(whole());
    }
  };
  rec.onstop = () => {
    release();
    /** @type {any} */ (finished)(whole());
  };
  rec.onerror = (ev) => {
    onFail(/** @type {any} */ (ev).error || ev);
    try {
      if (rec.state !== 'inactive') rec.stop();
    } catch {
      // already stopped
    } finally {
      release();
    }
  };
  try {
    rec.start(sliceMs);
  } catch (e) {
    // A recorder that never started will not fire onstop to release the microphone.
    release();
    throw e;
  }
  return {
    get mime() {
      return mime();
    },
    /** @returns {Promise<Blob>} */
    stop() {
      try {
        if (rec.state !== 'inactive') rec.stop();
      } finally {
        release();
      }
      return ended;
    },
  };
}
