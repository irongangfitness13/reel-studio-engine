// The phone shell's pure logic: pattern chips, story steps, read lines and figure labels. No DOM, no three.
import { PRESETS, applyCave } from '../anatomy-studio/lower/model.js';
import { STORIES } from '../anatomy-studio/stories/goblet-squat.js';
import { deg, kneeLineText } from './units.js';

export const GLUTES = ['gmax', 'gmed'];

export const chipsFor = (region, P) => region.compareOptions ? region.compareOptions(P) : Object.keys(region.PRESETS);

export const storyFor = (region, P) => region.id === 'Lower' && P.exercise === 'Squat' ? (STORIES[P.preset] ?? null) : null;

export const selectPattern = (P, region, name) => ({ ...P, ...region.PRESETS[name], [region.presetKey]: name });

export function stepFigure(P, step) {
  const f = step.figure;
  const out = { ...P, ...PRESETS[f.preset], exercise: 'Squat', preset: f.preset };
  for (const k of Object.keys(f)) if (k !== 'cave') out[k] = f[k];
  if (typeof f.cave === 'number') applyCave(out, f.cave);
  if (!step.play) out.playing = false;
  return out;
}

export const highlightFor = step => step ? [...step.highlight] : [];

export function readLines(step, S, ms) {
  const l = S.legs[0], lines = [];
  for (const id of step.read ?? []) {
    if (id === 'femurBias') lines.push({ kind: 'text', label: 'Thigh starts turned out', value: deg(l.femurBias) });
    else if (id === 'kneeLine') lines.push({ kind: 'text', label: 'Knee against the big toe line', value: kneeLineText(l.overBigToe) });
    else if (id === 'innerKnee') lines.push({ kind: 'bar', label: 'Inner knee stress, what the position asks', value: l.loads.valgus, hot: true });
    else if (id === 'hipExt') {
      lines.push({ kind: 'bar', label: 'Hip extensors, what the position asks', value: l.loads.hipExt });
      if (ms.some(e => GLUTES.includes(e.m.id) && e.l.ls === 1 && e.weak)) {
        lines.push({ kind: 'text', label: 'Glutes, what the muscle can give', value: 'under working, shown grey' });
      }
    }
  }
  return lines;
}

export const figureLabels = (region, P) => ({ left: P[region.compareKey], right: P[region.presetKey] });
