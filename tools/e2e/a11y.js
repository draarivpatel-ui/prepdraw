// A small built-in accessibility pass, run inside the page (no npm, so no axe): it returns every visible text whose
// colour contrast is below WCAG AA (4.5:1, or 3:1 for large text), every placeholder below 4.5:1, every form control
// or button without an accessible name, every image without alt text, duplicate ids, and positive tabindex values.
// Colours are read with getComputedStyle and turned into sRGB by drawing them on a canvas, so oklch() and any other
// colour syntax is measured exactly as the browser renders it.

/** The page-side checker, as an expression that evaluates to a Promise of {checked, failures}. */
export const A11Y_CHECK = `(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const rgba = (css) => {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const over = (top, bottom) => { const a = top[3]; return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)).concat(1); };
  const background = (node) => {
    const layers = [];
    for (let n = node; n && n.nodeType === 1; n = n.parentElement) {
      const c = rgba(getComputedStyle(n).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let bg = rgba(getComputedStyle(document.documentElement).backgroundColor);
    if (bg[3] < 1) bg = [255, 255, 255, 1];
    for (let i = layers.length - 1; i >= 0; i -= 1) bg = over(layers[i], bg);
    return bg;
  };
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) return false;
      if (n.classList && n.classList.contains('visually-hidden')) return false;
    }
    return true;
  };
  const failures = [];
  let checked = 0;
  const describe = (e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\\s+/).join('.') : '')) + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 40) + '"';
  const textEls = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (t.textContent.trim() === '' || !t.parentElement) continue;
    textEls.add(t.parentElement);
  }
  for (const e of textEls) {
    if (!visible(e)) continue;
    const s = getComputedStyle(e);
    const fg = rgba(s.color);
    const bg = background(e);
    const size = parseFloat(s.fontSize);
    const bold = Number(s.fontWeight) >= 700;
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;
    const r = ratio(over(fg, bg), bg);
    checked += 1;
    if (r < need) failures.push('contrast ' + r.toFixed(2) + ' < ' + need + ': ' + describe(e));
  }
  for (const e of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (!visible(e)) continue;
    const ph = getComputedStyle(e, '::placeholder');
    const bg = background(e);
    const r = ratio(over(rgba(ph.color), bg), bg);
    checked += 1;
    if (r < 4.5) failures.push('placeholder contrast ' + r.toFixed(2) + ': ' + describe(e));
  }
  const nameOf = (e) => {
    if (e.getAttribute('aria-label')) return e.getAttribute('aria-label').trim();
    const by = e.getAttribute('aria-labelledby');
    if (by) return by.split(/\\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
    if (e.labels && e.labels.length) return [...e.labels].map((l) => l.textContent).join(' ').trim();
    if (e.tagName === 'BUTTON' || e.tagName === 'A' || e.tagName === 'SUMMARY') return e.textContent.trim();
    if (e.title) return e.title.trim();
    return '';
  };
  for (const e of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, summary, [role=timer]')) {
    if (!visible(e) && !(e.tagName === 'INPUT' && (e.type === 'radio' || e.type === 'checkbox'))) continue;
    checked += 1;
    if (!nameOf(e)) failures.push('no accessible name: ' + describe(e));
  }
  for (const e of document.querySelectorAll('img, svg[role=img]')) {
    checked += 1;
    if (e.tagName === 'IMG' && !e.hasAttribute('alt')) failures.push('image without alt: ' + describe(e));
  }
  const ids = new Map();
  for (const e of document.querySelectorAll('[id]')) ids.set(e.id, (ids.get(e.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) failures.push('duplicate id #' + id + ' (' + n + ')');
  for (const e of document.querySelectorAll('[tabindex]')) if (Number(e.getAttribute('tabindex')) > 0) failures.push('positive tabindex: ' + describe(e));
  const html = document.documentElement;
  if (!html.lang) failures.push('no lang on <html>');
  if (html.scrollWidth > html.clientWidth + 1) failures.push('page scrolls sideways: ' + html.scrollWidth + ' > ' + html.clientWidth);
  return { checked, failures };
})()`;
