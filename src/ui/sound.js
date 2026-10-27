// A soft tone for cues and time signals, made on the device with the Web Audio API (no sound file, no network).
// Off by default; the browser only allows sound after the user has pressed something, so unlock() is called from
// the Deal and Start buttons.

/** @type {AudioContext | null} */
let ctx = null;

export function unlock() {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext;
      if (!Ctor) return;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => undefined);
  } catch {
    ctx = null;
  }
}

/** @param {'cue' | 'end'} kind */
export function tone(kind = 'cue') {
  if (!ctx || ctx.state !== 'running') return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = kind === 'end' ? 523.25 : 659.25;
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'end' ? 1.2 : 0.6));
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + (kind === 'end' ? 1.25 : 0.65));
}
