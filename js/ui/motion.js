// The one authored motion moment: the draw. Cards are dealt from the deck, flip one by one, the chosen card lifts
// while the others fall away, and it lands as the topic card above the prep clock, which then starts. Everything
// here uses the Web Animations API on transform and opacity only, with an exponential ease-out, and does nothing at
// all when the reader asked for reduced motion (the caller then shows the end state at once).

import { reducedMotion } from './dom.js';

const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const EASE_IN = 'cubic-bezier(0.7, 0, 0.84, 0)';
const DEAL_MS = 560;
const DEAL_GAP_MS = 90;
const FLIP_GAP_MS = 120;
const FLIP_MS = 620;

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Deals face-down cards from where the deck was, then turns them face up one at a time.
 * @param {HTMLElement[]} cards  button.card elements, already laid out on the table with data-face="down"
 * @param {DOMRect | null} deckRect  where the deck sat before the table appeared
 */
export async function dealAndFlip(cards, deckRect) {
  if (reducedMotion() || !deckRect) {
    for (const c of cards) c.dataset.face = 'up';
    return;
  }
  const deals = cards.map((card, i) => {
    const r = card.getBoundingClientRect();
    const dx = deckRect.left + deckRect.width / 2 - (r.left + r.width / 2);
    const dy = deckRect.top + deckRect.height / 2 - (r.top + r.height / 2);
    const s = Math.max(0.5, Math.min(1, deckRect.width / Math.max(1, r.width)));
    const tilt = -7 + ((i * 5) % 11);
    return card.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) rotate(${tilt}deg) scale(${s})`, opacity: 0 },
        { opacity: 1, offset: 0.12 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: DEAL_MS, delay: i * DEAL_GAP_MS, easing: EASE_OUT, fill: 'backwards' },
    );
  });
  await Promise.all(deals.map((a) => a.finished.catch(() => undefined)));
  for (const c of cards) {
    c.dataset.face = 'up';
    await wait(FLIP_GAP_MS);
  }
  await wait(FLIP_MS - FLIP_GAP_MS);
}

/**
 * The choice: the chosen card lifts, the others fall away.
 * @param {HTMLElement} chosen
 * @param {HTMLElement[]} others
 */
export async function choose(chosen, others) {
  if (reducedMotion()) return;
  for (const o of others) {
    o.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(14px) scale(0.97)', opacity: 0 }], {
      duration: 260,
      easing: EASE_IN,
      fill: 'forwards',
    });
  }
  const lift = chosen.animate([{ transform: 'none' }, { transform: 'translateY(-8px) scale(1.03)' }], {
    duration: 320,
    easing: EASE_OUT,
    fill: 'forwards',
  });
  await lift.finished.catch(() => undefined);
}

/**
 * The chosen card arrives as the topic card (from where it sat on the table), and the clock comes up under it.
 * @param {HTMLElement} topicCard
 * @param {DOMRect | null} fromRect
 * @param {HTMLElement} clockEl
 */
export function arrive(topicCard, fromRect, clockEl) {
  if (reducedMotion() || !fromRect) return;
  const to = topicCard.getBoundingClientRect();
  const dx = fromRect.left - to.left;
  const dy = fromRect.top - to.top;
  const sx = fromRect.width / Math.max(1, to.width);
  const sy = fromRect.height / Math.max(1, to.height);
  topicCard.animate([{ transformOrigin: 'top left', transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` }, { transformOrigin: 'top left', transform: 'none' }], {
    duration: 560,
    easing: EASE_OUT,
  });
  clockEl.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], {
    duration: 420,
    delay: 220,
    easing: EASE_OUT,
    fill: 'backwards',
  });
}
