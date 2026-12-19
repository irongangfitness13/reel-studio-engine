// The breakdown's pure logic: plain labels, read and warning lines in client units, the pattern choices, the Studio
// sliders for a pattern and the handover into the Studio shell. Works on a review document (schema 3). No DOM.
import { pickStudio, presetSliders } from '../body-engineer/review.js';
import { renderYaw } from '../body-engineer/camera.js';
import { idealReadsFrom } from '../body-engineer/diff.js';
import { PRESETS, DEFAULTS as LOWER_DEFAULTS } from '../anatomy-studio/lower/model.js';
import { solveUpper, U_DEFAULTS } from '../anatomy-studio/upper/model.js';
import { saveState, SHARED_DEFAULTS } from '../anatomy-studio/core/state.js';
import { kneeLineText, cmToIn, deg, pronationText } from './units.js';

export const READ_LABELS = {
  pelvis_lateral_tilt: 'Pelvis drops to one side', rib_lateral_tilt: 'Rib cage leans', rib_twist: 'Rib cage turns',
  hip_twist: 'Hips turn', knee_vs_toe_line: 'Knee against the big toe line', lateral_shift: 'Weight shifts sideways',
  stance_half: 'Stance, half width', toe_out: 'Toes turned out', pronation: 'Arch drops', load_drift: 'Load drifts',
  com_over_midfoot: 'Centre of mass over the midfoot', rib_tilt: 'Rib cage tips', pelvis_tilt: 'Pelvis tips',
  hip_drop: 'Hip drop', hip_below_knee: 'Hip and knee', trunk_angle: 'Trunk lean', shin_angle: 'Shin lean',
  trunk_minus_shin: 'Trunk against shin', load_over_midfoot: 'Load over the midfoot', heel_lift: 'Heel lifts',
  knee_travel: 'Knee travels forward', bottom_tuck: 'Pelvis tucks at the bottom',
};

// A read the engine did not see straight on is shown with "about", as readValue does.
const about = (text, tag) => (tag === 'measured' ? text : `about ${text}`);

// Reads whose sign is the story, told in direction words (never a minus sign). The engine's conventions
// (reel_engine/body/cards/squat.py): knee_vs_toe_line is + outside and minus inside the big toe line, in cm;
// hip_below_knee is hip y less knee y in image cm, y pointing down, so + is the hip below the knee; trunk_minus_shin
// is trunk angle less shin angle in degrees, each + when it leans toward the toes, so + is the trunk more forward
// than the shin and minus the trunk more upright.
export const SIGNED = {
  knee_vs_toe_line: (v, tag) => { const t = kneeLineText(v / 100); return t === 'over it' ? t : about(t, tag); },
  hip_below_knee: (v, tag) => (Math.abs(v) / 2.54 < 0.05 ? 'Hip level with the knee'
    : about(`Hip ${cmToIn(v)} ${v < 0 ? 'above' : 'below'} the knee`, tag)),
  trunk_minus_shin: (v, tag) => (Math.round(Math.abs(v)) === 0 ? 'Trunk in line with the shin'
    : about(`Trunk ${deg(Math.abs(v))} more ${v < 0 ? 'upright' : 'forward'} than the shin`, tag)),
  // Not signed, but not a bare number either: the engine's 0..1 ratio shown as inches of ankle drift (display only).
  pronation: (v, tag) => pronationText(v, tag),
};

export const warningLines = review => [...(review.warnings || [])];

export function patternChoices(review) {
  const { pattern, also, presets } = review.suggestion;
  const keys = Object.keys(presets);
  const lead = [pattern, also].filter((p, i, a) => p && keys.includes(p) && a.indexOf(p) === i && p !== 'Ideal');
  const rest = keys.filter(k => k !== 'Ideal' && !lead.includes(k));
  return [...lead, ...rest, ...(keys.includes('Ideal') ? ['Ideal'] : [])];
}

// The pattern the breakdown opens on: the one the coach confirmed for the session, when this review offers it, or
// the engine's lead.
// The pattern the breakdown opens on: the one the coach confirmed for the session, else the Ideal, as the Mac page
// does (Josh, 12/19); a review with no Ideal preset opens on the engine's lead.
export function openingPattern(review, confirmed) {
  const choices = patternChoices(review);
  if (confirmed && choices.includes(confirmed)) return confirmed;
  return choices.includes('Ideal') ? 'Ideal' : review.suggestion.pattern;
}

export const patternSummary =review => ({ lead: review.suggestion.pattern, also: review.suggestion.also ?? null });

// The Studio preset the review maps a pattern to (the Studio knows its own names, not the card's).
const studioPreset = (review, pattern) => review.suggestion.presets?.[pattern] ?? pattern;

// Every Studio setting the phone builds is at zero load: a loaded set is judged against a bodyweight Ideal (a review
// made before round two still carries the goblet's uLoad). One place, so the Beside and Over Ideal, the Anatomy panes,
// the readout's Ideal column and the Studio handover all agree.
// A review from 1.21 on carries measured Studio settings for every pattern (suggestion.studios), so any chip draws on
// the client's own body; an older review has none and falls to the preset over the client's stance.
const bodyweight = st => (st ? { ...st, uLoad: 0 } : st);
export function studioFor(review, pattern) {
  const s = review.suggestion;
  if (pattern === s.pattern) return bodyweight(pickStudio(s, 'fault'));
  if (pattern === 'Ideal') return bodyweight(pickStudio(s, 'ideal'));
  if (s.studios && Object.hasOwn(s.studios, pattern)) return bodyweight(s.studios[pattern]);
  return bodyweight({ ...pickStudio(s, 'ideal'), ...presetSliders(pattern, s.presets, PRESETS), preset: studioPreset(review, pattern) });
}

export function handover(review, fit, pattern) {
  return {
    region: 'Lower', exercise: 'Squat', ...studioFor(review, pattern), preset: studioPreset(review, pattern),
    ...(fit ? { fit: { height_m: fit.height_m, segments_m: fit.segments_m, stance_half_m: fit.stance_half_m, toe_out_deg: fit.toe_out_deg } } : {}),   // no fit: the Studio resets to its standard body
    yaw: renderYaw(review.camera), compare: false, playing: false,
  };
}
export const studioHash = h => '#' + saveState(h);

// ---------- the readout's Ideal column: always the Ideal's own settings ----------
// The whole body Ideal's settings for a pattern, on the base the Body Engineer's Ideal builds on (ideal.js).
export const idealParams = (review, pattern = 'Ideal') => ({ ...SHARED_DEFAULTS, ...LOWER_DEFAULTS, ...U_DEFAULTS, region: 'Upper', uPosition: 'Goblet', ...studioFor(review, pattern) });
// The Ideal's reads at its own bottom (phase 1, as the Mac panel), whatever pattern the figure shows: the column the
// client is measured against never follows the chosen chip or the layout. null when the review has no Ideal settings.
// The solve reads the module wide fit, so the breakdown calls it once the Ideal has applied the client's.
export const idealColumn = review => (studioFor(review, 'Ideal') ? idealReadsFrom(solveUpper({ ...idealParams(review), uPhase: 1 })) : null);

export const sessionPattern = (pattern, studio) => ({ name: pattern, studio });

// ---------- the layout: the clip and the Ideal side by side, or the Ideal laid over the clip ----------
// Beside is the phone's default whatever the clip's orientation: laid over, the figure and the client hid each other
// on the first phone test (12/17). Over stays one tap away, and the last pick is kept on this phone. The desktop Body
// Engineer keeps its own rule (review.js defaultMode: beside for a landscape clip, over for a portrait one).
export const LAYOUT_KEY = 'igt-engineer-layout';
// Anatomy (round two): the Studio's Lower figure of the client's pattern beside the Ideal, offered only when the card
// has a Studio figure; a phone that saved Anatomy opens Beside on a card without one.
export const LAYOUT_LABELS = { beside: 'Beside', overlay: 'Over', anatomy: 'Anatomy' };
export const startLayout = (saved, hasStudio = true) => (saved === 'overlay' ? 'overlay' : saved === 'anatomy' && hasStudio ? 'anatomy' : 'beside');
// A readout row's segment ('shin-left', 'foot-right', 'trunk', ...) as the Lower figure's story parts. The trunk is the
// pelvis there: the rig hides its spine on any highlight, so lighting 'spine' would light nothing.
export const partsFor = segments => [...new Set(segments.map(s => s.startsWith('shin') ? 'tibia' : s.startsWith('foot') ? 'foot' : 'pelvis'))];
// The two Anatomy panes, both the Studio's Lower figure: the chosen pattern on the left, the Ideal on the right. `tag`
// is the pane's label (the chip's own name).
export const anatomyPanes = (review, pattern) => [
  { tag: pattern, settings: { ...LOWER_DEFAULTS, ...studioFor(review, pattern) } },
  { tag: 'Ideal', settings: { ...LOWER_DEFAULTS, ...studioFor(review, 'Ideal') } },
];
export const anatomyCaption = pattern => pattern === 'Ideal' ? 'Both figures show the Ideal.' : `Left: ${pattern}. Right: the Ideal.`;
