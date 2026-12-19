// The client face's pure side: which pattern the face shows, its block (headline, one cue, the feel check), the Why
// card with its one measured line, the Studio story behind the pattern and how a story step poses the client's own
// figure. Works on a review document and the card copy mirror. No DOM, no three.
import { CARD_COPY } from './card-copy.js';
import { fill, formatValue } from './units.js';
import { cardFor } from './cards.js';
import { anatomyPanes } from './breakdown-logic.js';
import { STORIES } from '../anatomy-studio/stories/goblet-squat.js';
import { applyCave } from '../anatomy-studio/lower/model.js';

export const TAGS = { you: 'You', goal: 'The goal' };
export const LEGEND = 'Bright muscles are working. Grey ones have let go.';
export const OLD_REVIEW_NOTE = 'Reviewed before each pattern got its own figure, so Show them uses the suggested pattern.';

export const copyFor = review => CARD_COPY[cardFor(review.exercise)?.id] ?? null;

const hasStudios = review => !!review.suggestion.studios;
// The active chip when the client's body can show it (the suggested pattern, or one with measured settings); else
// the suggested pattern. The Ideal chip is never "You": it gives the suggested pattern before the studios check, since
// a 1.21 review's studios keys every pattern, the Ideal too. Only a review whose suggested pattern is the Ideal shows it.
export function clientPattern(review, active) {
  const s = review.suggestion;
  if (active === s.pattern) return active;
  if (active === 'Ideal') return s.pattern;
  if (s.studios && Object.hasOwn(s.studios, active)) return active;
  return s.pattern;
}
// The coach's note under Show them: only when an old review (no studios) made the face swap a fault chip for the lead.
export const faceNote = (review, active) =>
  clientPattern(review, active) !== active && active !== 'Ideal' && !hasStudios(review) ? OLD_REVIEW_NOTE : '';

export const faceLayout = hasStudio => (hasStudio ? 'anatomy' : 'beside');

// A fault: its headline, the first fix and the feel check (dropped when empty), with a Why. The Ideal: the good spot
// line and no Why. A pattern the card has no words for: null (the breakdown then offers no Show them).
export function clientBlock(copy, pattern) {
  const c = copy.cues[pattern];
  if (!c) return null;
  if (pattern === 'Ideal') return { headline: c.headline, lines: [c.also], why: false };
  return { headline: c.headline, lines: [c.fix[0], c.feel].filter(Boolean), why: true };
}

// Per side rows of a per rep read, as lesson.py _rows.
const rows = r => ('left' in r ? [r.left, r.right] : [r]);
const summaryUnit = (review, rid) => {
  const s = review.reads?.summary?.[rid];
  return s ? (s.unit ?? s.left?.unit ?? s.right?.unit) : undefined;
};
// The one measured line under the Why, by the lesson video's rule (reel_engine/body/lesson.py pick_freezes and
// _fault_way): the pattern's primary evidence read, judged by the pattern's own extreme (WORST_KEY_OF) against the
// pattern's band (PATTERN_THRESHOLDS over the review's THRESHOLDS); a rep counts only when it points the fault way
// (PATTERN_SIGN, else FAULT_SIGN, else either way) and passes the band. The largest wins. Otherwise no line.
// A value the engine inferred reads "about" before it, as every client string does.
export function measuredLine(review, copy, pattern) {
  const rid = copy.evidence[pattern]?.[0];
  const template = rid && copy.cues[pattern]?.freeze?.[rid];
  if (!template) return null;
  const key = copy.worstKeyOf[pattern]?.[rid] ?? 'worst';
  const sign = copy.patternSign[pattern]?.[rid] ?? copy.faultSign[rid] ?? null;
  const band = copy.patternThresholds[pattern]?.[rid] ?? review.thresholds?.[rid] ?? copy.thresholds[rid];
  if (band == null) return null;
  let best = null;
  for (const rep of review.reads?.per_rep ?? []) {
    if (!rep?.[rid]) continue;
    for (const row of rows(rep[rid])) {
      const w = row?.[key];
      if (!Number.isFinite(w) || (sign != null && w * sign <= 0) || Math.abs(w) <= band) continue;
      if (!best || Math.abs(w) > Math.abs(best.w)) best = { w, unit: row.unit ?? summaryUnit(review, rid), tag: row.tag };
    }
  }
  if (!best || best.unit == null) return null;
  const about = best.tag !== 'measured' && formatValue(Math.abs(best.w), best.unit) !== '';
  return fill(about ? template.replaceAll('{value}', 'about {value}') : template, Math.abs(best.w), best.unit);
}

export const whyCard = (review, copy, pattern) => {
  const c = copy.cues[pattern];
  if (!c) return null;
  return { lines: [c.cost, c.fix[1], measuredLine(review, copy, pattern)].filter(Boolean) };
};

// The Studio story behind the pattern's preset; none without a Studio figure, for the Ideal, or for a pattern the
// Studio draws as the Ideal.
export function faceStory(review, pattern, hasStudio) {
  if (!hasStudio || pattern === 'Ideal') return null;
  const preset = review.suggestion.presets?.[pattern];
  if (!preset || preset === 'Ideal') return null;
  return STORIES[preset] ?? null;
}

// A story step on the client's own figure: the left pane's settings with only the cave table moved; their measured
// pelvisTilt, femurBias, lean and uDepthMax stay.
export function storyPaneSettings(review, pattern, step) {
  const settings = { ...anatomyPanes(review, pattern)[0].settings };
  if (typeof step?.figure?.cave === 'number') applyCave(settings, step.figure.cave);
  return settings;
}

// 0 standing to 1 at the client's own bottom.
export const storyPhase = step => step.figure.depth;
