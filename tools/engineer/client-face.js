// The client face: the block (headline, lines, Why) and the Why (a card, or the story walker). DOM only, no numbers written here.
import { attachSwipe } from './story-view.js';

const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
// The element outlives its renders: one swipe listener per element, always calling the newest handler.
const SWIPE = new WeakMap();
const button = (cls, text, onClick) => { const b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };

// Replaces el's children with the block: legend (when there is one), headline, one p per line, and a Why button when the block has a why.
export function renderFace(el, { block, legend, onWhy }) {
  if (SWIPE.has(el)) SWIPE.set(el, null); // a swipe on the block does nothing
  el.replaceChildren();
  if (legend) el.append(node('p', 'bd-legend', legend));
  el.append(node('h3', null, block.headline));
  for (const line of block.lines) el.append(node('p', null, line));
  if (block.why) el.append(button('bd-why', 'Why', () => onWhy()));
}

// Replaces el's children with the Why: a card (one p per line) or a story step (dots, title, line, Back and Next, swipe), then Back to the cue.
export function renderWhy(el, { card, story, index, onStep, onBack }) {
  el.replaceChildren();
  if (card) {
    if (SWIPE.has(el)) SWIPE.set(el, null); // a swipe on the card does nothing
    for (const line of card.lines) el.append(node('p', null, line));
  } else if (story) {
    const last = story.length - 1;
    const go = to => { if (to >= 0 && to <= last) onStep(to); };
    const dots = node('div', 'bd-dots');
    story.forEach((_, i) => {
      const dot = node('span');
      if (i === index) dot.setAttribute('aria-current', 'step');
      dots.append(dot);
    });
    const step = story[index];
    const back = button(null, 'Back', () => go(index - 1)), next = button(null, 'Next', () => go(index + 1));
    back.disabled = index === 0; next.disabled = index === last;
    const nav = node('div', 'bd-nav'); nav.append(back, next);
    el.append(dots, node('h3', null, step.title), node('p', null, step.line), nav);
    if (!SWIPE.has(el)) { SWIPE.set(el, null); attachSwipe(el, d => SWIPE.get(el)?.(d)); }
    SWIPE.set(el, d => go(index + d));
  }
  el.append(button('bd-cue-back', 'Back to the cue', () => onBack()));
}
