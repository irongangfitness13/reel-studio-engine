// The Lower region: everything main.js needs to run the Phase 1 lower-body studio (the Region contract is documented at the top of core/state.js).
// The GUI folders and ranges are Phase 1's; since 1.10 the labels follow the coach's foot model (big-toe ball and inside
// heel, knee against the big-toe line). `buildGui` takes a fourth argument, `hooks`, for the one
// thing the shared page owns that a folder control needs: `hooks.onPlay(on)` (restarts the rep clock).
import { V } from '../core/math.js';
import { PRESETS, DEFAULTS, applyAliases } from './model.js';
import { LowerRig, renderLowerReadout } from './rig.js';

const CAMS = {
  Front: [V(0, .85, 3.1), V(0, .6, 0)], Side: [V(3.1, .85, .1), V(0, .6, 0)], '45°': [V(2.2, 1.0, 2.2), V(0, .6, 0)],
  Back: [V(0, .9, -3.1), V(0, .6, 0)], 'Feet (front, low)': [V(0, .62, 1.2), V(0, .08, .05)], 'Knee close-up': [V(.25, .55, 1.25), V(.1, .4, 0)],
  'Foot pressure (above)': [V(0, 1.25, .95), V(0, 0, .12)],
};

// Folders in order: Exercise, Foot, Hip & knee, View. Returns { folders, view }: `view` receives the shared Camera
// control (appended by main.js).
function buildGui(gui, P, touch, hooks) {
  const fx = gui.addFolder('Exercise');
  fx.add(P, 'exercise', ['Squat', 'Single-leg squat']).name('Movement').onChange(touch);
  fx.add(P, 'depth', 0, 1, .01).name('Depth').onChange(touch);
  fx.add(P, 'playing').name('Play the rep').onChange(v => hooks.onPlay(v));
  fx.add(P, 'repSeconds', 1.5, 8, .5).name('Rep length (s)');
  fx.add(P, 'preset', Object.keys(PRESETS)).name('Pattern').onChange(v => { Object.assign(P, PRESETS[v]); gui.controllersRecursive().forEach(c => c.updateDisplay()); touch(); });
  const ff = gui.addFolder('Foot');
  ff.add(P, 'heel', 0, 1, .01).name('Pressure: inside heel').onChange(touch);
  ff.add(P, 'big', 0, 1, .01).name('Pressure: big-toe ball').onChange(touch);
  ff.add(P, 'little', 0, 1, .01).name('Pressure: little-toe side').onChange(touch);
  ff.add(P, 'pronation', 0, 1, .01).name('Pronation (arch lowering)').onChange(touch);
  ff.add(P, 'stance', .06, .25, .005).name('Stance (half width, m)').onChange(touch);
  ff.add(P, 'toeOut', 0, 35, 1).name('Toe-out (°)').onChange(touch);
  const hk = gui.addFolder('Hip & knee');
  hk.add(P, 'knee', -1, 1, .01).name('Knee vs big-toe line (in ↔ out)').onChange(touch);
  hk.add(P, 'gluteMed', 0, 1, .01).name('Glute med weakness').onChange(touch);
  hk.add(P, 'lean', -15, 25, 1).name('Extra trunk lean (°)').onChange(touch);
  const vw = gui.addFolder('View');
  vw.add(P, 'colorBy', ['Activity', 'Length']).name('Muscle colour').onChange(touch);
  for (const [k, n] of [['bones', 'Bones'], ['muscles', 'Muscles'], ['ghost', 'Body outline'], ['pressure', 'Foot pressure'],
    ['force', 'Ground force'], ['loads', 'Joint load glow'], ['toeLine', 'Big-toe line + knee marker'], ['cutaway', 'Cutaway (left leg only)'], ['ground', 'Floor']])
    vw.add(P, k).name(n).onChange(touch);
  return { folders: [fx, ff, hk, vw], view: vw };
}

// The GUI's ranges: a link with a slider out of range or not a number gets it clamped / put back to its default.
const RANGES = { depth: [0, 1], heel: [0, 1], big: [0, 1], little: [0, 1], pronation: [0, 1],
  stance: [.06, .25], toeOut: [0, 35], knee: [-1, 1], gluteMed: [0, 1], lean: [-15, 25] };
const EXERCISES = ['Squat', 'Single-leg squat'];
function sanitize(P) {
  if (!EXERCISES.includes(P.exercise)) P.exercise = DEFAULTS.exercise;
  for (const [k, [lo, hi]] of Object.entries(RANGES)) {
    const v = P[k];
    P[k] = typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEFAULTS[k];
  }
}

export const lower = {
  id: 'Lower', DEFAULTS, PRESETS,
  presetKey: 'preset', compareKey: 'compareTo', phaseKey: 'depth',
  cams: P => CAMS, defaultCam: '45°', labelY: P => 1.75,
  makeRig: scene => new LowerRig(scene),
  paramsFor: (P, which) => which === 'A' ? { ...P, ...PRESETS[P.compareTo] } : P,
  buildGui,
  aliases: applyAliases,
  sanitize,
  renderReadout: renderLowerReadout,
  exportName: (P, W, H) => `anatomy_${P.exercise.replace(/\W+/g, '-').toLowerCase()}_${P.preset.replace(/\W+/g, '-').toLowerCase()}_${W}x${H}.zip`,
};
