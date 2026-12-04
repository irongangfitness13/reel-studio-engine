// The Full region's muscles for the hip extension: how hard each works (act) and how long it is against standing (len).
// Pure: imports only core/math.js and sibling pure modules, so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data (no EMG). fullMuscleState(FS, p) -> { [name]: { act, len } } for F_MUSCLES:
    act  0 .. 1.2: what the rep and the pattern ask of the muscle (s = FS.phase, angles from FS.angles, p the settings).
    len  length as a ratio to standing rest (every joint angle 0): 1 + the sum over the joints it crosses of degrees x
         rate, the rate's sign saying whether that motion lengthens (+) or shortens (-) it. The joints are hipExt
         (+ extension), kneeFlex, femurER, lumbarExt and ribFlare.
  Efforts (the Week 5 row: "exhale, ribs down, push your feet through the floor"):
    Glute max         the hip extender: grows with the rep, but only as far as the hip actually finishes (hipExt
                      near 0 at the top); a hip left flexed (the low back doing the finish) leaves it short of work.
    Hamstrings        help the hip through the rep.
    Adductors         the squeeze on the object between the thighs (fSqueeze), a little more with the rep.
    Erector spinae    the low back: a base hold plus the lumbar extension (the arch finishing the rep).
    Rectus abdominis, Obliques   keep the ribs down: work with the rep while the ribs stay down, less as they flare.
    Psoas             pulls the pelvis into anterior tilt: grows with pelvicTilt.
    Rectus femoris    a little knee extension through the rep, more when the pelvis tips forward.
*/
import { clamp } from '../core/math.js';
import { F_DEFAULTS } from './model.js';

export const F_MUSCLES = ['Glute max', 'Hamstrings', 'Adductors', 'Erector spinae', 'Rectus abdominis', 'Obliques',
  'Psoas', 'Rectus femoris'];

// Length rates (ratio per degree) for the joints each muscle crosses.
const RATES = {
  'Glute max':        { hip: -0.004, er: -0.002 },
  'Hamstrings':       { hip: -0.003, knee: -0.0025 },
  'Adductors':        { hip: -0.001, er: 0.004 },
  'Erector spinae':   { lumbar: -0.004 },
  'Rectus abdominis': { lumbar: 0.003, flare: 0.004 },
  'Obliques':         { lumbar: 0.002, flare: 0.003 },
  'Psoas':            { hip: 0.003, lumbar: -0.001 },
  'Rectus femoris':   { hip: 0.002, knee: 0.0018 },
};

export function fullMuscleState(FS, p = {}) {
  const q = { ...F_DEFAULTS, ...p };
  const s = FS.phase, a = FS.angles;
  const finish = clamp(1 + a.hipExt / 30, 0, 1);                  // 1 when the hip has finished, 0 at 30 deg short
  const ribsDown = 1 - clamp(a.ribFlare / 25, 0, 1);
  const lumbar = Math.max(0, a.lumbarExt), tilt = Math.max(0, a.pelvicTilt);
  const efforts = {
    'Glute max': 0.15 + 0.85 * s * finish,
    'Hamstrings': 0.15 + 0.40 * s,
    'Adductors': 0.10 + 0.70 * clamp(q.fSqueeze, 0, 1) + 0.10 * s,
    'Erector spinae': 0.15 + 0.10 * s + 0.018 * lumbar,
    'Rectus abdominis': 0.15 + 0.45 * s * ribsDown,
    'Obliques': 0.15 + 0.35 * s * ribsDown,
    'Psoas': 0.08 + 0.015 * tilt,
    'Rectus femoris': 0.10 + 0.15 * s + 0.01 * tilt,
  };
  const deg = { hip: a.hipExt, knee: a.kneeFlex, er: a.femurER, lumbar: a.lumbarExt, flare: a.ribFlare };
  const out = {};
  for (const name of F_MUSCLES) {
    const len = 1 + Object.entries(RATES[name]).reduce((sum, [j, r]) => sum + r * deg[j], 0);
    out[name] = { act: clamp(efforts[name], 0, 1.2), len };
  }
  return out;
}
