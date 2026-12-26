// Small DOM helpers. Elements are built with textContent only (never innerHTML), so no text from a topic list can
// ever become markup.

/** @param {string} id @returns {any} */
export function byId(id) {
  const el = document.getElementById(id);
  if (!el) throw new Error(`the page is missing #${id}`);
  return el;
}

/** The only elements the page builds, each written out so the network check can read the tag name. */
const MAKE = Object.freeze({
  a: () => document.createElement('a'),
  b: () => document.createElement('b'),
  blockquote: () => document.createElement('blockquote'),
  button: () => document.createElement('button'),
  dd: () => document.createElement('dd'),
  details: () => document.createElement('details'),
  div: () => document.createElement('div'),
  dl: () => document.createElement('dl'),
  dt: () => document.createElement('dt'),
  fieldset: () => document.createElement('fieldset'),
  h2: () => document.createElement('h2'),
  h3: () => document.createElement('h3'),
  input: () => document.createElement('input'),
  kbd: () => document.createElement('kbd'),
  label: () => document.createElement('label'),
  legend: () => document.createElement('legend'),
  li: () => document.createElement('li'),
  ol: () => document.createElement('ol'),
  p: () => document.createElement('p'),
  span: () => document.createElement('span'),
  strong: () => document.createElement('strong'),
  summary: () => document.createElement('summary'),
  td: () => document.createElement('td'),
  th: () => document.createElement('th'),
  time: () => document.createElement('time'),
  tr: () => document.createElement('tr'),
  ul: () => document.createElement('ul'),
});

const UNSAFE_PROPS = new Set(['src', 'srcset', 'poster', 'action', 'formAction', 'href', 'innerHTML', 'outerHTML']);

/**
 * Builds an element. `props` sets plain properties (className, type, value, textContent...); addresses and markup
 * are refused here, so they can only be written where the network check can read them.
 * @param {string} tag
 * @param {Record<string, any>} [props]
 * @param {(Node | string | null | undefined | false)[]} [children]
 */
export function el(tag, props = {}, children = []) {
  const make = MAKE[/** @type {keyof typeof MAKE} */ (tag)];
  if (!make) throw new TypeError(`el() does not build <${tag}>`);
  const node = make();
  for (const [k, v] of Object.entries(props)) {
    if (UNSAFE_PROPS.has(k)) throw new TypeError(`el() does not set ${k}`);
    /** @type {any} */ (node)[k] = v;
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) node.append(c);
  return node;
}

/** True when the reader asked for less motion, in the system or in Prepdraw's own settings. */
export function reducedMotion() {
  return document.documentElement.getAttribute('data-motion') === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Waits for the next frame (twice, so a style change has been applied before an animation starts). */
export function nextFrame() {
  return new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(undefined))));
}

/** True when a key press is going to a text field or a control that already uses that key. */
export function typingInto(target, key) {
  if (!(target instanceof Element)) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"]')) {
    const input = /** @type {HTMLInputElement} */ (target);
    // Radio and checkbox only use Space and the arrows; letters and digits stay shortcuts there.
    if (input.tagName === 'INPUT' && (input.type === 'radio' || input.type === 'checkbox')) return key === ' ' || key.startsWith('Arrow');
    return true;
  }
  if ((key === ' ' || key === 'Enter') && target.closest('button, a, summary')) return true;
  return false;
}

// The user may have moved on while storage was putting the item back.
export function focusAfterUndo(target, event) {
  const doc = target.ownerDocument;
  if (doc.activeElement !== doc.body && doc.activeElement !== doc.getElementById('toast-undo')) return;
  // Keyboard activation has detail zero. A click or tap should leave the page where it is.
  target.focus({ preventScroll: event.detail > 0 });
}
