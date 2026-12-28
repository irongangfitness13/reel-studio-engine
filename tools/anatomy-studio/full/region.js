// The Full region: the whole-body studio (the Region contract is documented at the top of core/state.js; lower/region.js
// is the reference, upper/region.js the pattern for positions and presets). Positions: hip extension (Week 5), the
// kettlebell deadlift (Week 8, full/deadlift.js), standing posture (Week 9, full/standing.js) and half kneeling rotation
// (Week 8's client question, full/rotation.js). The figure and the side panel are full/rig.js's.
import { V } from '../core/math.js';
import { F_DEFAULTS, F_PRESETS, F_POSITIONS, presetsFor, applyPreset } from './model.js';
import { FullRig, renderFullReadout } from './rig.js';

// A link's unknown position becomes the default; slider values out of range are clamped; a pattern the position
// doesn't offer falls back to Ideal (your side) / the position's first other pattern (the Left figure).
const RANGES = { fRib: [0, 1], fTilt: [-1, 1], fHipFinish: [0, 1], fSqueeze: [0, 1], fPhase: [0, 1],
  fShrug: [0, 1], fYank: [0, 1], fLegDrive: [0, 1] };
export function sanitize(P) {
  if (!F_POSITIONS.includes(P.fPosition)) P.fPosition = F_DEFAULTS.fPosition;
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = Number(P[k]);
    P[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : F_DEFAULTS[k];
  }
  if (typeof P.fPointers !== 'boolean') P.fPointers = F_DEFAULTS.fPointers;
  const offered = presetsFor(P.fPosition);
  if (!offered.includes(P.fPreset)) P.fPreset = offered[0];
  if (!offered.includes(P.fCompareTo)) P.fCompareTo = offered.find(n => n !== P.fPreset) || offered[0];
  return P;
}

// Cameras for the lying figure: aimed at the middle of the body between the feet (z ~0.9) and the bench edge (z 0),
// at about bench height. 'Side, above' looks down ~35 deg from the subject's left: side by side (main.js places the
// pair along x) the far figure stands clear above the near one and both backs read in profile. The low back close-up
// looks at the lumbar segment from the side.
const TARGET = V(0, 0.40, 0.42);
const aim = (dx, dy, dz) => [TARGET.clone().add(V(dx, dy, dz)), TARGET.clone()];
const DOWN = 35 * Math.PI / 180, ABOVE_D = 2.6;
const CAMS = {
  'Front': aim(0, 0.5, 2.3), 'Side': aim(2.3, 0.15, 0), 'Side, above': aim(ABOVE_D * Math.cos(DOWN), ABOVE_D * Math.sin(DOWN), 0),
  '45°': aim(1.65, 0.75, 1.65), 'Back': aim(0, 0.6, -2.3),
  'Lower back close-up': [V(1.0, 0.55, 0.3), V(0, 0.5, 0.3)],
  'Shoulders close-up': [V(1.0, 0.8, 0.25), V(0, 0.5, -0.05)],
};
// The standing deadlift: the same camera names (the Camera list is the region's, whatever the position), aimed at the
// middle of the standing figure. 'Side' is the row's self test ("film a light deadlift from the side"); the shoulders
// close-up looks at the left shoulder from the side, where the shrug and the yank show.
const DL_TARGET = V(0, 0.85, 0.02);
const dlAim = (dx, dy, dz) => [DL_TARGET.clone().add(V(dx, dy, dz)), DL_TARGET.clone()];
const DL_D = 3.4;
const DL_CAMS = {
  'Front': dlAim(0, 0.25, DL_D), 'Side': dlAim(DL_D, 0.1, 0), 'Side, above': dlAim(DL_D * Math.cos(DOWN), DL_D * Math.sin(DOWN), 0),
  '45°': dlAim(2.4, 0.6, 2.4), 'Back': dlAim(0, 0.4, -DL_D),
  'Lower back close-up': [V(1.2, 0.95, -0.15), V(0, 0.85, -0.15)],
  'Shoulders close-up': [V(1.7, 1.6, 0.15), V(0.1, 1.45, -0.02)],
};
// Half kneeling: the same names again, aimed at the middle of the kneeling figure. 'Front' is the coach's own demo view;
// 'Side, above' looks down on the turn.
const HK_TARGET = V(0.15, 0.68, 0.12);
const hkAim = (dx, dy, dz) => [HK_TARGET.clone().add(V(dx, dy, dz)), HK_TARGET.clone()];
const HK_D = 3.0;
const HK_CAMS = {
  'Front': hkAim(0, 0.35, HK_D), 'Side': hkAim(HK_D, 0.1, 0), 'Side, above': hkAim(HK_D * Math.cos(DOWN), HK_D * Math.sin(DOWN), 0),
  '45°': hkAim(2.1, 0.9, 2.1), 'Back': hkAim(0, 0.4, -HK_D),
  'Lower back close-up': [V(0, 0.95, -1.3), V(0, 0.7, -0.05)],
  'Shoulders close-up': [V(0.6, 1.7, 1.5), V(0, 1.0, 0)],
};
// Deadlift and Standing are both upright: they share the cameras, the spacing and the label places.
const kneeling = P => P.fPosition === 'Half kneeling rotation';
const upright = P => P.fPosition !== 'Hip extension' && !kneeling(P);
const camsFor = P => (kneeling(P) ? HK_CAMS : upright(P) ? DL_CAMS : CAMS);

// Folders in order: Position, Trunk stack, Position options, Deadlift, View.
function buildGui(gui, P, touch, hooks = {}) {
  const refresh = () => gui.controllersRecursive().forEach(c => c.updateDisplay());
  const fp = gui.addFolder('Position');
  let patternCtl;
  fp.add(P, 'fPosition', F_POSITIONS).name('Position').onChange(() => {
    sanitize(P); patternCtl.options(presetsFor(P.fPosition)); refresh(); hooks.onPosition?.(); touch();
  });
  fp.add(P, 'fPhase', 0, 1, .01).name('Hip extension: start → finish').onChange(touch);
  fp.add(P, 'playing').name('Play the rep').onChange(v => hooks.onPlay?.(v));
  fp.add(P, 'repSeconds', 1.5, 8, .5).name('Rep length (s)');
  patternCtl = fp.add(P, 'fPreset', presetsFor(P.fPosition)).name('Pattern')
    .onChange(v => { Object.assign(P, F_PRESETS[v]); refresh(); touch(); });
  const ft = gui.addFolder('Trunk stack');
  ft.add(P, 'fRib', 0, 1, .01).name('Rib flare').onChange(touch);
  ft.add(P, 'fTilt', -1, 1, .01).name('Pelvic tilt: posterior ↔ anterior').onChange(touch);
  const fo = gui.addFolder('Position options');
  fo.add(P, 'fHipFinish', 0, 1, .01).name('Hip finish').onChange(touch);
  fo.add(P, 'fSqueeze', 0, 1, .01).name('Adductor squeeze').onChange(touch);
  fo.add(P, 'fPointers').name('Hips and chest pointers (rotation)').onChange(touch);
  const fd = gui.addFolder('Deadlift');
  fd.add(P, 'fShrug', 0, 1, .01).name('Shrug at the top').onChange(touch);
  fd.add(P, 'fYank', 0, 1, .01).name('Yank back and lean at the top').onChange(touch);
  fd.add(P, 'fLegDrive', 0, 1, .01).name('Leg drive (push the floor away)').onChange(touch);
  const vw = gui.addFolder('View');
  vw.add(P, 'colorBy', ['Activity', 'Length']).name('Muscle colour').onChange(touch);
  for (const [k, n] of [['bones', 'Bones'], ['muscles', 'Muscles'], ['ghost', 'Body outline'], ['loads', 'Joint load glow'], ['ground', 'Floor']])
    vw.add(P, k).name(n).onChange(touch);
  return { folders: [fp, ft, fo, fd, vw], view: vw };
}

// Side by side, each figure (its bench included, BENCH_HALF to each side) stands this far from the middle: the two
// benches don't overlap, and from 'Side, above' the far figure's body sits wholly above the near one's (tested).
export const COMPARE_GAP = 0.85;
// Each side-by-side label sits just beyond its own figure's feet, at shin height: from 'Side, above' (where the figures
// are stacked, near below far) each label stays level with its own figure, and from Front / Back the two stand apart.
export const LABEL_ANCHOR = V(0, 0.25, 1.25);
// Upright (the deadlift, standing): the figures are narrow, so they stand closer; each label sits in front of its own feet.
export const DL_COMPARE_GAP = 0.5;
export const DL_LABEL_ANCHOR = V(0, 0.25, 0.4);
// Half kneeling: the plate reaches ~.55 m out to the left at the finish; the label sits in front of the front foot.
export const HK_COMPARE_GAP = 0.7;
export const HK_LABEL_ANCHOR = V(0, 0.05, 0.85);

const slug = s => s.replace(/\W+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export const full = {
  id: 'Full', DEFAULTS: F_DEFAULTS, PRESETS: F_PRESETS,
  presetKey: 'fPreset', compareKey: 'fCompareTo', phaseKey: 'fPhase',
  cams: camsFor, defaultCam: 'Side, above', labelY: P => (kneeling(P) ? 1.5 : upright(P) ? 2.0 : 1.1),
  labelAnchor: P => (kneeling(P) ? HK_LABEL_ANCHOR : upright(P) ? DL_LABEL_ANCHOR : LABEL_ANCHOR).clone(),
  makeRig: scene => new FullRig(scene),
  paramsFor: (P, which) => which === 'A' ? applyPreset(P, P.fCompareTo) : P,
  compareOptions: P => presetsFor(P.fPosition),
  compareGap: P => (kneeling(P) ? HK_COMPARE_GAP : upright(P) ? DL_COMPARE_GAP : COMPARE_GAP),
  sanitize,
  buildGui,
  renderReadout: (el, P, rigA, rigB, camName) => renderFullReadout(el, P, rigA, rigB, camsFor(P)[camName] || camsFor(P)['Side, above']),
  exportName: (P, W, H) => `anatomy_${slug(P.fPosition)}_${slug(P.fPreset)}_${W}x${H}.zip`,
};
