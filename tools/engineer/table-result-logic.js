// A table test's result in words: what the coach reads, the client's lines from the card copy, and the notes. Pure:
// works on the engine's table review document and the card copy mirror. No DOM, no three.
import { CARD_COPY } from './card-copy.js';
import { cardFor } from './cards.js';

export const BAND_WORDS = { tertiary: 'Tertiary layer', secondary: 'Secondary layer', gate: 'Meets the exit gate', gate_not_met: 'Exit gate not met', goal: 'At the goal' };

const copyOf = review => CARD_COPY[cardFor(review.exercise).id];
const hasValue = read => Number.isFinite(read.value);

// Every table read comes from video, so its number always says about. No value: No read, never a number.
export const aboutDeg = value => (Number.isFinite(value) ? `about ${Math.round(value)} degrees` : 'No read');

// One row per read, for the coach; `about` is the value in words.
export const resultRows = review => review.reads.map(r => ({
  id: r.id, label: r.label, clientLabel: r.client_label, value: r.value, about: aboutDeg(r.value), goal: r.goal,
  band: r.band, bandWords: BAND_WORDS[r.band] ?? '',
}));

// One entry per read with a value: the card's own line for its band, with the number in it.
export const clientLines = review => review.reads.filter(hasValue).map(r => ({
  clientLabel: r.client_label, number: aboutDeg(r.value), goal: r.goal,
  line: copyOf(review).cues[r.id][r.band].replace(/\bN\b/, Math.round(r.value)),
}));

export const videoNote = review => copyOf(review).videoNote;

// The engine names no side when it could not tell; that is not a different side.
export const sideNote = (review, pickedSide) => (review.side && pickedSide && review.side !== pickedSide
  ? `The clip shows the ${review.side} side, not the ${pickedSide} you picked.` : null);

// A flag shows its note only: its value is degrees for some flags and a share for others.
export const warningLines = review => [...review.warnings, ...review.flags.map(f => f.note), ...review.coach_notes];

// The side the engine read, else the one the coach picked.
export const resultSide = (review, pickedSide) => review.side ?? pickedSide ?? null;

// The whole result in one line, for the Sets list. Two reads are told apart by the client's label.
export function resultText(review, pickedSide) {
  const lower = s => s[0].toLowerCase() + s.slice(1);
  const reads = resultRows(review).map(r => lower(review.reads.length > 1 ? `${r.clientLabel} ${lower(r.about)}` : r.about));
  return [cardFor(review.exercise).name, resultSide(review, pickedSide), ...reads].filter(Boolean).join(', ');
}
