// The Full region: the whole-body studio (the Region contract is documented at the top of core/state.js; lower/region.js
// is the reference, upper/region.js the pattern for positions and presets). Positions: hip extension. Task 1 is the
// shell: the settings, the GUI and the cameras. The figure (makeRig) and the readout are placeholders until the
// drawing lands.
import * as THREE from 'three';
import { V } from '../core/math.js';
import { F_DEFAULTS, F_PRESETS, F_POSITIONS, presetsFor, applyPreset } from './model.js';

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

// Cameras: the standing figure is ~1.75 m tall; the low back close-up looks at the waist from behind and above.
const CAMS = {
  'Front': [V(0, .95, 3.1), V(0, .9, 0)], 'Side': [V(3.1, .95, .1), V(0, .9, 0)],
  '45°': [V(2.2, 1.1, 2.2), V(0, .9, 0)], 'Back': [V(0, 1.0, -3.1), V(0, .9, 0)],
  'Lower back close-up': [V(.5, 1.15, -1.1), V(0, 1.0, 0)],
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

// Placeholder figure until the drawing lands: an empty group, so the region can be shown and switched to.
class PlaceholderRig {
  constructor(scene) { this.root = new THREE.Group(); scene.add(this.root); }
  update() {}
}

const slug = s => s.replace(/\W+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export const full = {
  id: 'Full', DEFAULTS: F_DEFAULTS, PRESETS: F_PRESETS,
  presetKey: 'fPreset', compareKey: 'fCompareTo', phaseKey: 'fPhase',
  cams: P => CAMS, defaultCam: 'Side', labelY: P => 1.9,
  makeRig: scene => new PlaceholderRig(scene),
  paramsFor: (P, which) => which === 'A' ? applyPreset(P, P.fCompareTo) : P,
  compareOptions: P => presetsFor(P.fPosition),
  sanitize,
  buildGui,
  renderReadout: (el, P) => { el.innerHTML = '<h1>Full body</h1><p>Drawing arrives in a later step.</p>'; },
  exportName: (P, W, H) => `anatomy_${slug(P.fPosition)}_${slug(P.fPreset)}_${W}x${H}.zip`,
};
