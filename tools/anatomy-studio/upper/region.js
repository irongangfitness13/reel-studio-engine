// The Upper region: what main.js needs to run the upper-body studio (the Region contract is documented at the top of
// core/state.js; lower/region.js is the reference). Positions: the back squat bar hold, the overhead reach, the push-up.
//
// Beyond the contract it offers two optional members main.js uses when present:
//   compareOptions(P) -> the pattern names the Left figure may show (only the current position's patterns);
//   hooks.onPosition() (called by buildGui when the position changes): main.js rebuilds the Left figure list and
//   re-frames the camera, since both depend on the position.
import { V } from '../core/math.js';
import { U_DEFAULTS, U_PRESETS, U_POSITIONS, presetsFor, applyPreset, solveUpper } from './model.js';
import { UpperRig, renderUpperReadout, headCentre, PUSH_SHIFT } from './rig.js';

// When a position doesn't offer a pattern: a pinned pattern becomes plain Pinned shoulder blades (offered everywhere);
// anything else becomes the position's own story (the push-up's is the pinned blades).
const STORY = { 'Bar hold': 'Limited shoulder ER', 'Overhead': 'Tight lats', 'Push-up': 'Pinned shoulder blades' };
export function fallbackPattern(name, position) {
  if (presetsFor(position).includes(name)) return name;
  return /pinned/i.test(name) ? 'Pinned shoulder blades' : STORY[position];
}
// Make P's patterns fit its position: an offered pattern is kept as it is; one that isn't is replaced by its fallback
// (the right-hand figure's sliders take the fallback's values, so the label says what the figure shows).
export function fitPatterns(P) {
  const pos = P.uPosition;
  const pre = fallbackPattern(P.uPreset, pos);
  if (pre !== P.uPreset) Object.assign(P, applyPreset(P, pre));
  P.uCompareTo = fallbackPattern(P.uCompareTo, pos);
  return P;
}

const PHASE_NAME = { 'Bar hold': 'Squat depth', 'Overhead': 'Arms: down → overhead', 'Push-up': 'Push-up: top → bottom' };

// Cameras: the same names in every position, aimed at that position's figure for the current settings (the push-up
// lies along z, shifted PUSH_SHIFT by the rig, so its targets sit low).
function cams(P) {
  const US = solveUpper(P), T = US.T, a = US.sides[0].arm;
  const shift = V(0, 0, US.position === 'Push-up' ? PUSH_SHIFT : 0);
  const head = headCentre(T), pts = [head, ...US.sides.map(s => s.arm.hand), ...US.sides.map(s => s.arm.elbow)];
  const feet = US.plank ? US.plank.feet : US.lower.sides.map(f => f.toWorld([0, 0, 0.05]));
  pts.push(...feet.map(f => V(f.x, 0, f.z)));
  const lo = pts.reduce((m, q) => m.min(q), pts[0].clone()), hi = pts.reduce((m, q) => m.max(q), pts[0].clone());
  const mid = lo.clone().add(hi).multiplyScalar(0.5).setX(0).add(shift);
  const back = V(0, 0, -1).applyQuaternion(T.q), up = V(0, 1, 0).applyQuaternion(T.q);
  const blades = T.origin.clone().addScaledVector(up, 0.06).add(shift);
  const elbow = a.elbow.clone().add(shift);
  const at = (tgt, off) => [tgt.clone().add(off), tgt.clone()];
  const low = US.position === 'Push-up';
  return {
    'Front': at(mid, V(0, low ? 0.6 : 0.15, 3.1)), 'Side': at(mid, V(3.1, low ? 0.6 : 0.15, 0.1)),
    '45°': at(mid, V(2.2, low ? 0.9 : 0.35, 2.2)), 'Back': at(mid, V(0, low ? 0.6 : 0.25, -3.1)),
    'Shoulder blades (behind)': at(blades, back.multiplyScalar(1.05).addScaledVector(up, 0.25)),
    'Elbow close-up': at(elbow, low ? V(0.6, 0.35, 0.55) : V(0.55, 0.05, 0.7)),
  };
}

// Folders in order: Position, Shoulder, Position options (hidden when the position has none), View.
function buildGui(gui, P, touch, hooks = {}) {
  fitPatterns(P);
  const refresh = () => gui.controllersRecursive().forEach(c => c.updateDisplay());
  const fp = gui.addFolder('Position');
  let patternCtl, phaseCtl;
  fp.add(P, 'uPosition', U_POSITIONS).name('Position').onChange(() => {
    fitPatterns(P);
    patternCtl.options(presetsFor(P.uPosition));
    phaseCtl.name(PHASE_NAME[P.uPosition]);
    showOptions();
    refresh();
    hooks.onPosition?.();
    touch();
  });
  phaseCtl = fp.add(P, 'uPhase', 0, 1, .01).name(PHASE_NAME[P.uPosition]).onChange(touch);
  fp.add(P, 'playing').name('Play the rep').onChange(v => hooks.onPlay?.(v));
  fp.add(P, 'repSeconds', 1.5, 8, .5).name('Rep length (s)');
  patternCtl = fp.add(P, 'uPreset', presetsFor(P.uPosition)).name('Pattern')
    .onChange(v => { Object.assign(P, U_PRESETS[v]); refresh(); touch(); });
  const fs = gui.addFolder('Shoulder');
  fs.add(P, 'uER', 0, 110, 1).name('Shoulder joint ER available (°)').onChange(touch);
  fs.add(P, 'uBlade', 0, 1, .01).name('Shoulder blade freedom').onChange(touch);
  fs.add(P, 'uLat', 0, 1, .01).name('Lat / pec minor stiffness').onChange(touch);
  const fo = gui.addFolder('Position options');
  const grip = fo.add(P, 'uGrip', .36, .60, .005).name('Grip (hand from the middle, m)').onChange(touch);
  const barKind = fo.add(P, 'uBar', ['High bar', 'Low bar']).name('Bar').onChange(touch);
  const flare = fo.add(P, 'uFlare', 15, 80, 1).name('Elbow flare (°)').onChange(touch);
  function showOptions() {
    const pos = P.uPosition;
    grip.show(pos === 'Bar hold'); barKind.show(pos === 'Bar hold'); flare.show(pos === 'Push-up');
    fo.show(pos !== 'Overhead');
  }
  showOptions();
  const vw = gui.addFolder('View');
  vw.add(P, 'colorBy', ['Activity', 'Length']).name('Muscle colour').onChange(touch);
  for (const [k, n] of [['bones', 'Bones'], ['muscles', 'Muscles'], ['ghost', 'Body outline'], ['loads', 'Joint load glow'], ['ground', 'Floor']])
    vw.add(P, k).name(n).onChange(touch);
  // `fo` is shown/hidden with the position as well as with the region: main.js's region switch shows every folder,
  // so it calls `afterShow` to hide it again where the position has no options.
  return { folders: [fp, fs, fo, vw], view: vw, afterShow: showOptions };
}

const slug = s => s.replace(/\W+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export const upper = {
  id: 'Upper', DEFAULTS: U_DEFAULTS, PRESETS: U_PRESETS,
  presetKey: 'uPreset', compareKey: 'uCompareTo', phaseKey: 'uPhase',
  cams, defaultCam: '45°',
  labelY: P => ({ 'Bar hold': 1.9, 'Overhead': 2.3, 'Push-up': 0.8 })[P.uPosition] ?? 1.9,
  makeRig: scene => new UpperRig(scene),
  // The left figure: the compared pattern's sliders on the same position, phase, grip and bar.
  paramsFor: (P, which) => which === 'A' ? applyPreset(P, P.uCompareTo) : P,
  compareOptions: P => presetsFor(P.uPosition),
  buildGui,
  renderReadout: renderUpperReadout,
  exportName: (P, W, H) => `anatomy_${slug(P.uPosition)}_${slug(P.uPreset)}_${W}x${H}.zip`,
};
