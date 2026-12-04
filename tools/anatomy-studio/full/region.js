// The Full region: the whole-body studio (the Region contract is documented at the top of core/state.js; lower/region.js
// is the reference, upper/region.js the pattern for positions and presets). Positions: hip extension. The figure and
// the side panel are full/rig.js's.
import { V } from '../core/math.js';
import { F_DEFAULTS, F_PRESETS, F_POSITIONS, presetsFor, applyPreset } from './model.js';
import { FullRig, renderFullReadout } from './rig.js';

// A link's unknown position becomes the default; slider values out of range are clamped; a pattern the position
// doesn't offer falls back to Ideal (your side) / the position's first other pattern (the Left figure).
const RANGES = { fRib: [0, 1], fTilt: [-1, 1], fHipFinish: [0, 1], fSqueeze: [0, 1], fPhase: [0, 1] };
export function sanitize(P) {
  if (!F_POSITIONS.includes(P.fPosition)) P.fPosition = F_DEFAULTS.fPosition;
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = Number(P[k]);
    P[k] = Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : F_DEFAULTS[k];
  }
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
};

// Folders in order: Position, Trunk stack, Position options, View.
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
  const vw = gui.addFolder('View');
  vw.add(P, 'colorBy', ['Activity', 'Length']).name('Muscle colour').onChange(touch);
  for (const [k, n] of [['bones', 'Bones'], ['muscles', 'Muscles'], ['ghost', 'Body outline'], ['loads', 'Joint load glow'], ['ground', 'Floor']])
    vw.add(P, k).name(n).onChange(touch);
  return { folders: [fp, ft, fo, vw], view: vw };
}

// Side by side, each figure (its bench included, BENCH_HALF to each side) stands this far from the middle: the two
// benches don't overlap, and from 'Side, above' the far figure's body sits wholly above the near one's (tested).
export const COMPARE_GAP = 0.85;
// Each side-by-side label sits just beyond its own figure's feet, at shin height: from 'Side, above' (where the figures
// are stacked, near below far) each label stays level with its own figure, and from Front / Back the two stand apart.
export const LABEL_ANCHOR = V(0, 0.25, 1.25);

const slug = s => s.replace(/\W+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export const full = {
  id: 'Full', DEFAULTS: F_DEFAULTS, PRESETS: F_PRESETS,
  presetKey: 'fPreset', compareKey: 'fCompareTo', phaseKey: 'fPhase',
  cams: P => CAMS, defaultCam: 'Side, above', labelY: P => 1.1, labelAnchor: P => LABEL_ANCHOR.clone(),
  makeRig: scene => new FullRig(scene),
  paramsFor: (P, which) => which === 'A' ? applyPreset(P, P.fCompareTo) : P,
  compareOptions: P => presetsFor(P.fPosition),
  compareGap: P => COMPARE_GAP,
  sanitize,
  buildGui,
  renderReadout: (el, P, rigA, rigB, camName) => renderFullReadout(el, P, rigA, rigB, CAMS[camName] || CAMS['Side, above']),
  exportName: (P, W, H) => `anatomy_${slug(P.fPosition)}_${slug(P.fPreset)}_${W}x${H}.zip`,
};
