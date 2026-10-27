// A stand-in microphone and recorder for headless Chrome, installed before the page's own scripts run. On the build
// Mac, headless Chrome's audio does not run at all (measured on 2026-10-27: getUserMedia never answers, even with
// --use-fake-device-for-media-stream and the permission granted or denied, and neither Web Audio nor an <audio>
// element ever moves its clock), so the recording tests replace exactly two browser parts: getUserMedia returns a
// stream object, and MediaRecorder hands out, every time slice, the next piece of a real WAV file made here. Everything
// after that is the app's own code on the real browser: IndexedDB, Blob URLs, the <audio> element decoding the file.
// test/recording.test.js also runs the real path when this machine's headless audio works (see audioRuns()).

/**
 * @param {{seconds?: number, refuse?: string}} [options] refuse: the DOMException name getUserMedia rejects with
 * @returns {string} a script for Page.addScriptToEvaluateOnNewDocument
 */
export function fakeMicScript({ seconds = 6, refuse = '' } = {}) {
  return `(() => {
  window.__mic = { asked: 0, open: 0 };
  const SECONDS = ${Number(seconds)};
  const REFUSE = ${JSON.stringify(refuse)};
  const rate = 8000, n = rate * SECONDS;
  const wav = new ArrayBuffer(44 + n * 2), v = new DataView(wav);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(6000 * Math.sin(2 * Math.PI * 330 * i / rate)), true);
  const bytes = new Uint8Array(wav);
  const md = navigator.mediaDevices || {};
  md.getUserMedia = (c) => {
    window.__mic.asked += 1;
    if (REFUSE) return Promise.reject(new DOMException('refused by the test', REFUSE));
    window.__mic.open += 1;
    const track = { kind: 'audio', stop() { window.__mic.open -= 1; } };
    return Promise.resolve({ getTracks: () => [track], getAudioTracks: () => [track] });
  };
  if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: md });
  class StandInRecorder {
    static isTypeSupported(t) { return t === 'audio/wav'; }
    constructor(stream) { this.stream = stream; this.state = 'inactive'; this.mimeType = 'audio/wav'; this.sent = 0; }
    start(slice) {
      this.state = 'recording';
      // Each slice hands over the next 2 seconds of the file, as a real recorder hands over what it has encoded.
      const step = rate * 2 * 2;
      this.timer = setInterval(() => this.give(Math.min(bytes.length, this.sent + step)), slice);
    }
    give(to) {
      if (to <= this.sent) return;
      const data = new Blob([bytes.slice(this.sent, to)], { type: 'audio/wav' });
      this.sent = to;
      if (this.ondataavailable) this.ondataavailable({ data });
    }
    stop() {
      if (this.state === 'inactive') return;
      clearInterval(this.timer);
      this.state = 'inactive';
      this.give(bytes.length);
      setTimeout(() => this.onstop && this.onstop(), 0);
    }
  }
  window.MediaRecorder = StandInRecorder;
})();`;
}
