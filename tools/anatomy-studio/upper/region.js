// The Upper region: what main.js needs to run the upper-body studio (the Region contract is documented at the top of
// core/state.js; lower/region.js is the reference). Positions: the back squat bar hold, the overhead reach, the push-up, the goblet squat, the dumbbell skull crusher.
//
// Beyond the contract it offers two optional members main.js uses when present:
//   compareOptions(P) -> the pattern names the Left figure may show (only the current position's patterns);
//   compareGap(P) -> how far each figure stands from the middle side by side (default 0.55, Phase 1's);
//   hooks.onPosition() (called by buildGui when the position changes): main.js rebuilds the Left figure list and
//   re-lays out the pair and re-frames the camera, since all three depend on the position.
import { V } from '../core/math.js';
import { U_DEFAULTS, U_PRESETS, U_POSITIONS, U_BARS, presetsFor, applyPreset, solveUpper } from './model.js';
import { footFolder, hipKneeFolder } from '../lower/region.js';
import { presetsFor as lowerPresetsFor, PRESETS as LOWER_PRESETS } from '../lower/model.js';
import { UpperRig, renderUpperReadout, headCentre, PUSH_SHIFT, BAR_HALF } from './rig.js';

// When a position doesn't offer the Left figure's pattern: a pinned pattern becomes plain Pinned shoulder blades
// (offered in every shoulder position, the Goblet's included); anything else becomes the position's own story (the
// push-up's and the Goblet's are the pinned blades, the skull crusher's the wrist bent back).
const STORY = { 'Bar hold': 'Limited shoulder ER', 'Overhead': 'Tight lats', 'Push-up': 'Pinned shoulder blades',
  'Goblet': 'Pinned shoulder blades', 'Skull crusher': 'Wrist bent back' };
const offers = (position, name) => presetsFor(position).includes(name);
export function fallbackPattern(name, position) {
  if (offers(position, name)) return name;
  return /pinned/i.test(name) && offers(position, 'Pinned shoulder blades') ? 'Pinned shoulder blades' : STORY[position];
}
// When a position doesn't offer your (right-hand) pattern: Ideal, except Limited ER + pinned blades, which keeps its
// pinning as Pinned shoulder blades where that is offered (the shoulder positions).
export function presetFallback(name, position) {
  if (offers(position, name)) return name;
  return name === 'Limited ER + pinned blades' && offers(position, 'Pinned shoulder blades') ? 'Pinned shoulder blades' : 'Ideal';
}
// Make P's patterns fit its position: an offered pattern is kept as it is; one that isn't is replaced by its fallback
// (presetFallback for the right-hand figure, whose sliders take the fallback's values so the label says what the
// figure shows; fallbackPattern for the Left figure).
export function fitPatterns(P) {
  const pos = P.uPosition;
  const pre = presetFallback(P.uPreset, pos);
  if (pre !== P.uPreset) Object.assign(P, applyPreset(P, pre));
  P.uCompareTo = fallbackPattern(P.uCompareTo, pos);
  return P;
}

// A link's unknown position or bar becomes the default (solveUpper can't draw it), the skull crusher's hand and wrist
// sliders are pulled into range (a link from before they existed gets Ideal's), then the patterns fit the position.
const inRange = (v, lo, hi, dflt) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : dflt);
export function sanitize(P) {
  if (!U_POSITIONS.includes(P.uPosition)) P.uPosition = U_DEFAULTS.uPosition;
  if (!U_BARS.includes(P.uBar)) P.uBar = U_DEFAULTS.uBar;
  // The Goblet's two sliders: out of range is clamped, not a number is put back to its default.
  for (const [k, lo, hi] of [['uLoad', 0, 0.6], ['uDepthMax', 0, 1]])
    P[k] = typeof P[k] === 'number' && Number.isFinite(P[k]) ? Math.min(hi, Math.max(lo, P[k])) : U_DEFAULTS[k];
  // Its legs follow the Lower region's squat patterns (P.preset).
  if (P.uPosition === 'Goblet' && !lowerPresetsFor('Squat').includes(P.preset)) P.preset = 'Ideal';
  P.uPinky = inRange(P.uPinky, 0, 1, U_DEFAULTS.uPinky);
  P.uWristBack = inRange(P.uWristBack, 0, 40, U_DEFAULTS.uWristBack);
  return fitPatterns(P);
}

// Side by side, each figure stands this far from the middle (m): the bar is 1.6 m long and the flared push-up's elbows
// reach ~0.52 m out, so those pairs stand further apart than Phase 1's 0.55 (tested: nothing crosses the middle).
// The skull crusher's dumbbells reach ~.36 m out from the middle (tested).
export const COMPARE_GAP = { 'Bar hold': 0.9, 'Overhead': 0.55, 'Push-up': 0.6, 'Goblet': 0.7, 'Skull crusher': 0.6 };

const PHASE_NAME = { 'Bar hold': 'Squat depth', 'Overhead': 'Arms: down → overhead', 'Push-up': 'Push-up: top → bottom',
  'Goblet': 'Squat depth', 'Skull crusher': 'Skull crusher: lockout → bottom' };

// Cameras: the same names in every position, aimed at that position's figure for the current settings (the push-up
// lies along z, shifted PUSH_SHIFT by the rig, so its targets sit low). The four whole-figure views frame everything
// the rep can reach (phase 0 and phase 1: head, fingertips, elbows, the bar's ends, the feet on the floor): each backs off
// until those points fit the 32° view with a margin, at an aspect of 1 (so a wide window has room to spare), and never
// comes closer than the 3.1 m it used to stand.
const FOV = 32, FIT_MARGIN = 0.12, MIN_DIST = 3.1;
function reach(P) {
  const pts = [];
  for (const uPhase of [0, 1]) {
    const US = solveUpper({ ...P, uPhase });
    pts.push(headCentre(US.T), ...US.sides.flatMap(({ arm: a }) =>    // fingertips: ~10 cm on from the palm's centre
      [a.hand.clone().addScaledVector(a.hand.clone().sub(a.wrist).normalize(), 0.1), a.elbow, a.shoulder]));
    if (US.bar) for (const e of [-BAR_HALF, BAR_HALF]) pts.push(US.bar.centre.clone().addScaledVector(US.bar.axis, e));
    if (US.held) {                                                   // the Goblet's held load: its extremes on each axis
      const { centre: c, radius: r } = US.held;
      for (const [x, y, z] of [[r, 0, 0], [-r, 0, 0], [0, r, 0], [0, -r, 0], [0, 0, r], [0, 0, -r]]) pts.push(c.clone().add(V(x, y, z)));
    }
    const feet = US.plank ? US.plank.feet : US.lower.sides.map(f => f.toWorld([0, 0, 0.05]));
    pts.push(...feet.map(f => V(f.x, 0, f.z)));
  }
  if (P.uPosition === 'Push-up') pts.forEach(q => { q.z += PUSH_SHIFT; });
  return pts;
}
// How far back along `dir` (unit, target -> camera) the camera must stand to see every point.
export function fitDistance(pts, target, dir) {
  const right = V(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right), t = Math.tan(FOV / 2 * Math.PI / 180);
  let need = MIN_DIST;
  for (const q of pts) {
    const d = q.clone().sub(target), depth = d.dot(dir);
    const half = Math.max(Math.abs(d.dot(right)), Math.abs(d.dot(up))) + FIT_MARGIN;
    need = Math.max(need, half / t + depth);
  }
  return need;
}
function cams(P) {
  const US = solveUpper(P), T = US.T, a = US.sides[0].arm;
  const push = US.position === 'Push-up';
  const shift = V(0, 0, push ? PUSH_SHIFT : 0);
  const pts = reach(P);
  const lo = pts.reduce((m, q) => m.min(q), pts[0].clone()), hi = pts.reduce((m, q) => m.max(q), pts[0].clone());
  const mid = lo.clone().add(hi).multiplyScalar(0.5).setX(0);
  const back = V(0, 0, -1).applyQuaternion(T.q), up = V(0, 1, 0).applyQuaternion(T.q);
  const blades = T.origin.clone().addScaledVector(up, 0.06).add(shift);
  const elbow = a.elbow.clone().add(shift);
  const at = (tgt, off) => [tgt.clone().add(off), tgt.clone()];
  const whole = off => { const dir = off.clone().normalize(); return at(mid, dir.multiplyScalar(fitDistance(pts, mid, dir))); };
  return {
    'Front': whole(V(0, push ? 0.6 : 0.15, 3.1)), 'Side': whole(V(3.1, push ? 0.6 : 0.15, 0.1)),
    '45°': whole(V(2.2, push ? 0.9 : 0.35, 2.2)), 'Back': whole(V(0, push ? 0.6 : 0.25, -3.1)),
    'Shoulder blades (behind)': at(blades, back.multiplyScalar(1.05).addScaledVector(up, 0.25)),
    'Elbow close-up': at(elbow, push ? V(0.6, 0.35, 0.55) : V(0.55, 0.05, 0.7)),
    // The left hand and wrist from the subject's left, all but straight side on (leaning a little toward the back of the
    // hand, so the near dumbbell head, which the semi-pronated grip swings to the palm side, stays off the hand all
    // through the rep), as the pose stands: a close-up of a held pose, so export it with Hold this pose and Fit figure
    // to frame off.
    'Wrist close-up (side)': at(a.wrist.clone().lerp(a.hand, 0.5).add(shift),
      V(1, 0, 0).applyQuaternion(a.handQ).setX(0).multiplyScalar(0.25).setX(0.85)),
  };
}

// Folders in order: Position, Shoulder (hidden for the skull crusher, which does not read it), Position options
// (hidden when the position has none), Load, Foot, Hip & knee (the last three only for the Goblet), View.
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
  let fl, ff, hk;                                                    // the Goblet's folders (built after the options)
  const fo = gui.addFolder('Position options');
  const grip = fo.add(P, 'uGrip', .36, .60, .005).name('Grip (hand from the middle, m)').onChange(touch);
  const barKind = fo.add(P, 'uBar', U_BARS).name('Bar').onChange(touch);
  const flare = fo.add(P, 'uFlare', 15, 80, 1).name('Elbow flare (°)').onChange(touch);
  const pinky = fo.add(P, 'uPinky', 0, 1, .01).name('Hand pressure: index + thumb ↔ pinky side').onChange(touch);
  const wristBack = fo.add(P, 'uWristBack', 0, 40, 1).name('Wrist bent back (°)').onChange(touch);
  function showOptions() {
    const pos = P.uPosition, sc = pos === 'Skull crusher';
    grip.show(pos === 'Bar hold'); barKind.show(pos === 'Bar hold'); flare.show(pos === 'Push-up');
    pinky.show(sc); wristBack.show(sc);
    fo.show(pos !== 'Overhead' && pos !== 'Goblet');
    fs.show(!sc);
    for (const f of [fl, ff, hk]) f?.show(pos === 'Goblet');
  }
  // The Goblet's own controls, then Phase 1's Foot and Hip & knee folders (the legs squat the same body).
  fl = gui.addFolder('Load');
  fl.add(P, 'uLoad', 0, 0.6, .01).name('Load (× body weight)').onChange(touch);
  fl.add(P, 'uDepthMax', 0, 1, .01).name('Depth reached').onChange(touch);
  fl.add(P, 'preset', lowerPresetsFor('Squat')).name('Lower pattern (feet, knees, hips)').onChange(v => { Object.assign(P, LOWER_PRESETS[v]); refresh(); touch(); });
  ff = footFolder(gui, P, touch); hk = hipKneeFolder(gui, P, touch);
  for (const c of hk.stanceCtls) c.hide();                           // the stance-only controls do nothing here
  showOptions();
  const vw = gui.addFolder('View');
  vw.add(P, 'colorBy', ['Activity', 'Length']).name('Muscle colour').onChange(touch);
  for (const [k, n] of [['bones', 'Bones'], ['muscles', 'Muscles'], ['ghost', 'Body outline'], ['loads', 'Joint load glow'], ['ground', 'Floor']])
    vw.add(P, k).name(n).onChange(touch);
  // `fo` and `fs` are shown/hidden with the position as well as with the region: main.js's region switch shows every
  // folder, so it calls `afterShow` to hide them again where the position has no use for them.
  return { folders: [fp, fs, fo, fl, ff, hk, vw], view: vw, afterShow: showOptions };
}

const slug = s => s.replace(/\W+/g, '-').replace(/^-|-$/g, '').toLowerCase();

export const upper = {
  id: 'Upper', DEFAULTS: U_DEFAULTS, PRESETS: U_PRESETS,
  presetKey: 'uPreset', compareKey: 'uCompareTo', phaseKey: 'uPhase',
  cams, defaultCam: '45°',
  labelY: P => ({ 'Bar hold': 1.9, 'Overhead': 2.3, 'Push-up': 0.8, 'Goblet': 1.9, 'Skull crusher': 1.5 })[P.uPosition] ?? 1.9,
  makeRig: scene => new UpperRig(scene),
  // The left figure: the compared pattern's sliders on the same position, phase, grip and bar.
  paramsFor: (P, which) => which === 'A' ? applyPreset(P, P.uCompareTo) : P,
  compareOptions: P => presetsFor(P.uPosition),
  sanitize,
  compareGap: P => COMPARE_GAP[P.uPosition] ?? 0.55,
  buildGui,
  renderReadout: renderUpperReadout,
  // The Goblet is named by the Lower pattern (P.preset): the legs' pattern is what the clip shows.
  exportName: (P, W, H) => `anatomy_${slug(P.uPosition)}_${slug(P.uPosition === 'Goblet' ? P.preset : P.uPreset)}_${W}x${H}.zip`,
};
