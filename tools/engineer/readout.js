// The breakdown's readout, as the Mac Body Engineer page shows it: per read the client's value, the Ideal's value
// and the difference, in client units. Rows run in the card's evidence order first (the reads behind the suggested
// pattern), then the summary's order. Red follows the Mac page (panel.js): where the Ideal has a value, the difference
// past the card's threshold; else the client's own value past it. Pure; no DOM.
import { READ_LABELS, SIGNED } from './breakdown-logic.js';
import { readValue, diffText } from './units.js';

const SIDES = ['left', 'right'];
const isSided = r => !!r && ('left' in r || 'right' in r);
// A value with its sign, so the client, the Ideal and the difference agree (readValue drops the sign of a length).
// A minus in a number is the U+2212 sign, never a hyphen.
const signed = (v, text) => (v != null && v < 0 && /[1-9]/.test(text) && !/^(about )?[-\u2212]/.test(text) ? text.replace(/^(about )?/, '$1-') : text)
  .replace(/^(about )?-/, '$1\u2212');

// One value in the phone's own words where it has them (the knee line inside or outside, hip above or below the knee,
// trunk more upright or forward than the shin, arch drop in inches: breakdown-logic.js SIGNED), else readValue with
// its sign. A twist shows its size only, as the reads list did: its sign is a side the engine keeps for itself. The
// Difference column stays a signed number for every read.
const SIZE_ONLY = new Set(['rib_twist', 'hip_twist']);
const valueText = (id, v, unit, tag) => (v == null ? 'no read' : SIGNED[id] ? SIGNED[id](v, tag)
  : SIZE_ONLY.has(id) ? readValue(Math.abs(v), unit, tag) : signed(v, readValue(v, unit, tag)));

// The figure segment a read lights, as the card's SEGMENT_OF (reel_engine/body/cards/squat.py).
const SEGMENT_OF = { knee_vs_toe_line: s => `shin-${s}`, heel_lift: s => `foot-${s}`, shin_angle: () => 'shin-left' };
const segmentOf = (id, side) => (SEGMENT_OF[id] ? SEGMENT_OF[id](side) : 'trunk');

export function readOrder(review) {
  const ids = Object.keys(review.reads?.summary ?? {});
  const first = (review.suggestion?.evidence ?? []).filter((id, i, a) => ids.includes(id) && a.indexOf(id) === i);
  return [...first, ...ids.filter(id => !first.includes(id))];
}

// repIdx null: the whole set (each read's mean); else that rep's own value.
export function readoutRows(review, repIdx, idealReads) {
  const summary = review.reads?.summary ?? {}, rep = repIdx != null ? review.reads?.per_rep?.[repIdx] ?? {} : null;
  const th = review.thresholds ?? {};
  const rows = [];
  for (const id of readOrder(review)) {
    const s = summary[id], r = rep ? rep[id] : s;
    const sides = isSided(s) ? SIDES : [null];
    for (const side of sides) {
      const one = side ? r?.[side] : r, meta = (side ? s[side] : s) ?? {};
      const v = one ? (rep ? one.value : one.mean) : null;
      const unit = one?.unit ?? meta.unit, tag = one?.tag ?? meta.tag;
      const g = side ? idealReads?.[id]?.[side] : idealReads?.[id];
      const gv = Number.isFinite(g?.value) ? g.value : null, has = Number.isFinite(v);
      rows.push({
        id, side, label: side ? `${READ_LABELS[id] || id}, ${side}` : READ_LABELS[id] || id,
        client: valueText(id, has ? v : null, unit, tag),
        ideal: gv != null ? valueText(id, gv, unit, 'measured') : 'no figure value',
        diff: has && gv != null ? diffText(v - gv, unit) : '',
        red: th[id] != null && has && Math.abs(gv != null ? v - gv : v) > th[id],
        segment: segmentOf(id, side),
      });
    }
  }
  return rows;
}

// The rep whose value for this read (and side) is largest in size, or null when no rep has one.
export function worstRep(review, id, side) {
  let best = null, size = -1;
  (review.reads?.per_rep ?? []).forEach((rep, i) => {
    const r = side ? rep?.[id]?.[side] : rep?.[id], v = r?.value;
    if (Number.isFinite(v) && Math.abs(v) > size) { size = Math.abs(v); best = i; }
  });
  return best;
}

// The middle of that rep's hold, in seconds (the hold is the [from, to] phaseAt reads), or null.
export function seekTime(review, repIdx) {
  const rep = repIdx != null ? review.reps?.[repIdx] : null;
  return rep && rep.hold ? (rep.hold[0] + rep.hold[1]) / 2 : null;
}
