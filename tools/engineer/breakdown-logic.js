// The breakdown's pure logic: plain labels, read and warning lines in client units, the pattern choices, the Studio
// sliders for a pattern and the handover into the Studio shell. Works on a review document (schema 3). No DOM.
import { pickStudio, presetSliders } from '../body-engineer/review.js';
import { renderYaw } from '../body-engineer/camera.js';
import { PRESETS } from '../anatomy-studio/lower/model.js';
import { saveState } from '../anatomy-studio/core/state.js';
import { readValue } from './units.js';

export const READ_LABELS = {
  pelvis_lateral_tilt: 'Pelvis drops to one side', rib_lateral_tilt: 'Rib cage leans', rib_twist: 'Rib cage turns',
  hip_twist: 'Hips turn', knee_vs_toe_line: 'Knee against the big toe line', lateral_shift: 'Weight shifts sideways',
  stance_half: 'Stance, half width', toe_out: 'Toes turned out', pronation: 'Arch drops', load_drift: 'Load drifts',
  com_over_midfoot: 'Centre of mass over the midfoot', rib_tilt: 'Rib cage tips', pelvis_tilt: 'Pelvis tips',
  hip_drop: 'Hip drop', hip_below_knee: 'Hip below the knee', trunk_angle: 'Trunk lean', shin_angle: 'Shin lean',
  trunk_minus_shin: 'Trunk against shin', load_over_midfoot: 'Load over the midfoot', heel_lift: 'Heel lifts',
  knee_travel: 'Knee travels forward', bottom_tuck: 'Pelvis tucks at the bottom',
};

// One read's worst value in client units. The sign is a direction the engine keeps for itself (a turn left or right);
// the client sees the size, so the value is the magnitude.
const one = r => readValue(r.worst == null ? null : Math.abs(r.worst), r.unit, r.tag);

export function summaryLines(review) {
  const summary = (review.reads && review.reads.summary) || {};
  return Object.entries(summary).map(([id, r]) => ({
    label: READ_LABELS[id] || id,
    value: r.left || r.right ? `Left: ${r.left ? one(r.left) : 'no read'}, right: ${r.right ? one(r.right) : 'no read'}` : one(r),
  }));
}

export const warningLines = review => [...(review.warnings || [])];

export function patternChoices(review) {
  const { pattern, also, presets } = review.suggestion;
  const keys = Object.keys(presets);
  const lead = [pattern, also].filter((p, i, a) => p && keys.includes(p) && a.indexOf(p) === i && p !== 'Ideal');
  const rest = keys.filter(k => k !== 'Ideal' && !lead.includes(k));
  return [...lead, ...rest, ...(keys.includes('Ideal') ? ['Ideal'] : [])];
}

export const patternSummary = review => ({ lead: review.suggestion.pattern, also: review.suggestion.also ?? null });

// The Studio preset the review maps a pattern to (the Studio knows its own names, not the card's).
const studioPreset = (review, pattern) => review.suggestion.presets?.[pattern] ?? pattern;

export function studioFor(review, pattern) {
  const s = review.suggestion;
  if (pattern === s.pattern) return pickStudio(s, 'fault');
  if (pattern === 'Ideal') return pickStudio(s, 'ideal');
  return { ...pickStudio(s, 'ideal'), ...presetSliders(pattern, s.presets, PRESETS), preset: studioPreset(review, pattern) };
}

export function handover(review, fit, pattern) {
  return {
    region: 'Lower', exercise: 'Squat', ...studioFor(review, pattern), preset: studioPreset(review, pattern),
    ...(fit ? { fit: { height_m: fit.height_m, segments_m: fit.segments_m, stance_half_m: fit.stance_half_m, toe_out_deg: fit.toe_out_deg } } : {}),   // no fit: the Studio resets to its standard body
    yaw: renderYaw(review.camera), compare: false, playing: false,
  };
}
export const studioHash = h => '#' + saveState(h);

export const sessionPattern = (pattern, studio) => ({ name: pattern, studio });
