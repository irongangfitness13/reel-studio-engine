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
  return lengthsAnd(efforts, a);
}
// The state for F_MUSCLES: the efforts given, and each length from the joint angles by RATES.
function lengthsAnd(efforts, a) {
  const deg = { hip: a.hipExt, knee: a.kneeFlex, er: a.femurER, lumbar: a.lumbarExt, flare: a.ribFlare };
  const out = {};
  for (const name of F_MUSCLES) {
    const len = 1 + Object.entries(RATES[name]).reduce((sum, [j, r]) => sum + r * deg[j], 0);
    out[name] = { act: clamp(efforts[name], 0, 1.2), len };
  }
  return out;
}

// ---------- Week 8: the kettlebell deadlift ----------------------------------------------------------------------------
/*
  deadliftMuscleState(FS, p) -> { [name]: { act, len } } for F_MUSCLES and DL_MUSCLES (the shoulder girdle's three).
  Lengths as above (the leg and trunk ones by the same rates; the girdle's by the blade's commanded angles: elevation
  + lifted, retraction + pulled back). Efforts (the Week 8 row: "push the floor away, your arms are ropes"; "the
  shoulders should do nothing; some lat tension keeps the weight close"), with lever = how level the trunk is
  (sin of its forward lean) and top = the lockout share of the rep:
    Glute max, Hamstrings, Adductors   the hip extenders: grow with the lever; the glutes also finish the lockout,
                                       less when the lean finishes it instead (fYank) and with less leg drive.
    Rectus femoris                     the legs pushing the floor away: with the knee bend and the leg drive.
    Erector spinae                     holds the back against the lever, more with any arch.
    Rectus abdominis, Obliques         the brace: less as the ribs flare.
    Psoas                              with the pelvis tipped forward.
    Upper trapezius                    the shrug (fShrug at the top); quiet in Ideal.
    Mid trap + rhomboids               the yank back (fYank at the top).
    Lats                               the steady tension that keeps the bell close; the yank adds a little.
*/
export const DL_MUSCLES = ['Upper trapezius', 'Mid trap + rhomboids', 'Lats'];
const DL_RATES = {
  'Upper trapezius':      { elev: -0.006, retr: -0.001 },
  'Mid trap + rhomboids': { elev: -0.001, retr: -0.006 },
  'Lats':                 { elev: 0.003, retr: -0.002 },
};
const smoothTop = s => { const t = clamp((s - 0.55) / 0.45, 0, 1); return t * t * (3 - 2 * t); };

export function deadliftMuscleState(FS, p = {}) {
  const q = { ...F_DEFAULTS, ...p };
  const shrug = clamp(Number(q.fShrug) || 0, 0, 1), yank = clamp(Number(q.fYank) || 0, 0, 1);
  const drive = clamp(Number.isFinite(Number(q.fLegDrive)) ? Number(q.fLegDrive) : 1, 0, 1);
  const s = FS.phase, a = FS.angles, top = smoothTop(s);
  const lever = Math.sin(Math.max(0, a.trunkLean) * Math.PI / 180);
  const ribsDown = 1 - clamp(a.ribFlare / 25, 0, 1);
  const lumbar = Math.max(0, a.lumbarExt), tilt = Math.max(0, a.pelvicTilt);
  const knee = Math.sin(clamp(a.kneeFlex, 0, 90) * Math.PI / 180);
  const efforts = {
    'Glute max': 0.20 + 0.45 * lever + 0.35 * top * (1 - 0.7 * yank) * (0.6 + 0.4 * drive),
    'Hamstrings': 0.20 + 0.50 * lever,
    'Adductors': 0.15 + 0.30 * lever,
    'Erector spinae': 0.20 + 0.45 * lever + 0.015 * lumbar,
    'Rectus abdominis': 0.10 + 0.30 * ribsDown,
    'Obliques': 0.10 + 0.25 * ribsDown,
    'Psoas': 0.08 + 0.015 * tilt,
    'Rectus femoris': 0.12 + 0.55 * drive * knee,
    'Upper trapezius': 0.15 + 0.85 * shrug * top + 0.15 * yank * top,
    'Mid trap + rhomboids': 0.20 + 0.70 * yank * top + 0.10 * shrug * top,
    'Lats': 0.40 + 0.10 * lever + 0.20 * yank * top - 0.15 * shrug * top,
  };
  const deg = { hip: a.hipExt, knee: a.kneeFlex, er: a.femurER, lumbar: a.lumbarExt, flare: a.ribFlare,
    elev: a.elevation, retr: a.retraction };
  const out = {};
  for (const name of [...F_MUSCLES, ...DL_MUSCLES]) {
    const rates = RATES[name] || DL_RATES[name];
    const len = 1 + Object.entries(rates).reduce((sum, [j, r]) => sum + r * deg[j], 0);
    out[name] = { act: clamp(efforts[name], 0, 1.2), len };
  }
  return out;
}

// ---------- Week 9: standing posture -----------------------------------------------------------------------------------
/*
  standingMuscleState(FS, p) -> { [name]: { act, len } } for F_MUSCLES. Quiet standing: every effort is low in Ideal.
  Lengths by the same rates as above, so they say what the POSTURE does to the line from origin to insertion, not how
  long the person's muscle is (the Week 9 row: "Tight is a feeling. It doesn't tell you how long the muscle is.").
    Psoas, Rectus femoris    the front of the hip: busier as the pelvis tips forward (as in Hip extension).
    Erector spinae           with the lumbar arch.
    Glute max, Hamstrings    hold the back of the pelvis down: less as it tips forward.
    Rectus abdominis, Obliques   keep the ribs down: less as they flare.
*/
export function standingMuscleState(FS) {
  const a = FS.angles;
  const ribsDown = 1 - clamp(a.ribFlare / 25, 0, 1), held = 1 - clamp(a.pelvicTilt / 25, 0, 1);
  const lumbar = Math.max(0, a.lumbarExt), tilt = Math.max(0, a.pelvicTilt);
  const efforts = {
    'Glute max': 0.08 + 0.17 * held,
    'Hamstrings': 0.08 + 0.22 * held,
    'Adductors': 0.12,
    'Erector spinae': 0.15 + 0.016 * lumbar,
    'Rectus abdominis': 0.06 + 0.20 * ribsDown,
    'Obliques': 0.06 + 0.22 * ribsDown,
    'Psoas': 0.10 + 0.032 * tilt,
    'Rectus femoris': 0.10 + 0.020 * tilt,
  };
  return lengthsAnd(efforts, a);
}

// ---------- Week 8 (client question): half kneeling rotation -------------------------------------------------------------
/*
  rotationMuscleState(FS, leg) -> { [name]: { act, len } } for F_MUSCLES and one leg of FS.hips (the two legs are bent
  differently, so the leg muscles' lengths are each leg's own). Efforts:
    Adductors                 the squeeze on the ball that holds the hips still.
    Obliques                  turn the rib cage on the pelvis: with the trunk's share of the turn (less when the hips turn).
    the rest                  a quiet base that holds the position; the stack terms are Standing's.
  The lengths leave the turn itself out (this model has one oblique line a side, not its crossing layers).
*/
export function rotationMuscleState(FS, leg) {
  const a = FS.angles, ribsDown = 1 - clamp(a.ribFlare / 25, 0, 1);
  const tilt = Math.max(0, a.pelvicTilt);
  return lengthsAnd({
    'Glute max': 0.25,
    'Hamstrings': 0.18,
    'Adductors': 0.12 + 0.75 * a.squeeze,
    'Erector spinae': 0.18 + 0.016 * Math.max(0, a.lumbarExt),
    'Rectus abdominis': 0.10 + 0.18 * ribsDown,
    'Obliques': 0.15 + 0.014 * Math.abs(a.trunkTurn),
    'Psoas': 0.10 + 0.032 * tilt,
    'Rectus femoris': 0.12 + 0.020 * tilt,
  }, { ...a, hipExt: leg.hipExt, kneeFlex: leg.kneeFlex, femurER: 0 });
}
