// The story card: one step of a chain story (title, line, read lines, notes) with previous and next, and a swipe.
import { pct } from './units.js';

const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

function lineNode({ kind, label, value, hot }) {
  const wrap = node('div');
  const row = node('div', 'row');
  row.append(node('span', null, label), node('b', null, kind === 'bar' ? pct(value) : value));
  wrap.append(row);
  if (kind === 'bar') {
    const bar = node('div', 'bar'), fill = node('i', hot ? 'hot' : null);
    fill.style.width = `${Math.min(1, Math.max(0, value)) * 100}%`;
    bar.append(fill); wrap.append(bar);
  }
  return wrap;
}

// Draws step `index` of `count` into el. lines come from shell.js readLines.
export function renderStep(el, { index, count, step, lines, onPrev, onNext }) {
  el.replaceChildren(node('div', 'count', `${index + 1} of ${count}`), node('h2', null, step.title), node('p', null, step.line));
  for (const l of lines) el.append(lineNode(l));
  for (const n of step.notes ?? []) el.append(node('div', 'note', n));
  const nav = node('div', 'nav');
  const prev = node('button', null, '◀\uFE0E Back'), next = node('button', null, 'Next ▶\uFE0E');
  prev.type = next.type = 'button';
  prev.disabled = index === 0; next.disabled = index === count - 1;
  prev.addEventListener('click', onPrev); next.addEventListener('click', onNext);
  nav.append(prev, next); el.append(nav);
}

// A horizontal swipe of more than 50 px on el: onDir(1) for a swipe left (next), onDir(-1) for a swipe right (back).
export function attachSwipe(el, onDir) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', e => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
  el.addEventListener('touchend', e => {
    if (x0 == null) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
    x0 = y0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) onDir(dx < 0 ? 1 : -1);
  }, { passive: true });
}
