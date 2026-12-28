// The Full region's settings and the whole-body pose/load model (pure: imports only 'three', core/math.js and sibling
// pure modules, so Node can load it for tests; no DOM, no drawing here).
/*
  A teaching model, not measured data. World axes as everywhere: +x = the subject's LEFT, +y = up, +z = forward.
  Metres; angles in degrees. Loads are relative (0 .. 1.2, shown as 0-100 %+), calibrated so Ideal reads low (<= .35).

  Settings (F_DEFAULTS): fPosition, fPhase (0..1 through the rep), fPreset / fCompareTo (pattern names), and the four
  story sliders: fRib (0 ribs down .. 1 flared), fTilt (-1 posterior .. 1 anterior pelvis), fHipFinish (0..1 how far
  the hip finishes extending), fSqueeze (0..1 adductor squeeze).

  solveFull(p) -> FS = { position, phase, stack, bench, contact, pelvis, hips, trunk, rib, angles, loads }:
    stack    stackAngles(p) for the pattern (the rib/pelvis stack at full value; `angles` ramps it in with the phase).
    bench    { height: 0.40, edge }: edge is the front edge of the bench top on the midline (x 0, y .40, z 0); the
             bench top runs from it toward -z, under the shoulders and head.
    contact  the back of the rib cage at shoulder-blade level (rib-cage local y CONTACT_Y, on the midline): where the
             upper back rests on the bench. The rib cage pivots on the edge: this point stays TISSUE (shoulder blades,
             muscle and skin) off the edge, along the rib surface's outward normal there.
    pelvis   { pos, q, tilt }: pos is the hip-joint midpoint (Phase 1's pelvis origin), q the pelvis frame (+x left, +y
             up toward the trunk, +z forward, as lower/model.js), tilt = angles.pelvicTilt (+ anterior).
    hips     [{ side, hip, knee, ankle, footPos, footQ, hipExt, kneeFlex, femurER }], left (+1) first, as Upper.
             footPos is on the floor under the ankle, footQ the foot's frame (flat: a turn about +y only, toes TOE_OUT
             out; lower/model.js FOOT_PTS fit it). hipExt (+ extension) and kneeFlex (+ the knee bends forward, as it
             should) are measured on that leg's bones; femurER is the commanded turn-out.
    trunk    { lumbarBase, t12, dir }: the lumbar segment from its base on the pelvis (Upper's LUMBAR_BASE, in the
             pelvis frame) to the rib cage's base (T12), LUMBAR long, dir its unit direction (same shape as Upper's).
    rib      upper/skeleton.js thorax(t12, dir, thoracicExt) = { origin, q, axes, base } plus flare, so a drawing can
             reuse Upper's rib cage (and spineAt / projectToRibs); base is trunk.t12, flare is angles.ribFlare.
    angles   { hipExt, lumbarExt, pelvicTilt, ribFlare, thoracicExt, kneeFlex, femurER } (the left leg for the leg
             ones).
    loads    { lowBack, frontHip, highGlute } (loadLevel, 0 .. 1.2).

  Kettlebell deadlift ('Deadlift', Week 8): full/deadlift.js (solveDeadlift), the standing hinge with the shoulder
  blades and the arms; the same FS shape plus sides, bell and its own angles and loads (documented there).
  Standing posture ('Standing', Week 9): full/standing.js (solveStanding), ribs stacked over the pelvis or flared with
  the pelvis tipped forward; the deadlift's shape without the bell.
  Half kneeling rotation (Week 8's client question): full/rotation.js (solveRotation), the shoulders turning over
  still hips or the hips turning with them; fSqueeze is what holds the hips.

  Shoulder-elevated hip extension ('Hip extension'; the Week 5 row: an object squeezed between the thighs; "exhale,
  ribs down, push your feet through the floor"):
    The feet are fixed flat on the floor (ankles FOOT_Z in front of the bench edge, FOOT_HALF off the midline) and the
    upper back pivots on the bench edge. Between them: rib cage -> lumbar segment -> pelvis -> hips, then each knee by
    two-bone IK (lower/model.js ik, the pole up the front of the leg) from the hip to its fixed ankle.
    s = fPhase (0 = hips low at the bottom, 1 = the top). With the pattern's stack (pelvicTilt, lumbarExt, ribFlare)
    and the part of the hip's finish that is missing, U = HIP_FINISH * (1 - fHipFinish):
      hipExt     = BOTTOM_HIP (1 - s) + s (-U - TILT_AT_HIP * stack.pelvicTilt)
                   (a pelvis tipped forward keeps the hip from finishing; Ideal's slight posterior tilt adds a little)
      lumbarExt  = s (stack.lumbarExt + U)   (what the hip doesn't finish is made up in the low back)
      pelvicTilt = s stack.pelvicTilt,  ribFlare = s stack.ribFlare
    Relative angles compose about the left-right axis: the lumbar segment tips back lumbarExt from the pelvis' up
    axis, and the rib cage tips back on the pelvis by the larger of ribFlare and lumbarExt (as Upper's overhead, where
    the flare is the cage tipping back on the pelvis): thoracicExt = max(0, ribFlare - lumbarExt) is the thorax
    extension on the lumbar segment. (Adding the whole flare on top of an arched low back would tip the cage head-down
    into the bench.) The one unknown is the rib cage's pitch on the edge: it is solved (walk, then bisection) so the
    hip angle the IK leg gives is hipExt. The rib cage's back stays at least TISSUE above the bench top.
    Turn-out: femurER = ER_MAX (1 - fSqueeze) (the adductor squeeze removes the external rotation bias). The feet stay
    put, so the knee swings out about the hip-ankle line by femurER; the bones keep their length.
    Loads (teaching heuristics): lowBack grows with the rep, lumbar extension and rib flare; frontHip with the rep, the
    turn-out and anterior tilt (the femoral head pushed forward at the end of extension); highGlute (the coach's
    "high glute pinch", a sign, not a diagnosis) with the rep, lumbar extension and the turn-out.
*/
import * as THREE from 'three';
import { V, clamp, DEG } from '../core/math.js';
import { L1, L2, ANKLE_H, HIP_HALF, ik } from '../lower/model.js';
import { UA, thorax } from '../upper/skeleton.js';
import { LUMBAR, LUMBAR_BASE } from '../upper/model.js';
import { stackAngles } from './stack.js';
import { solveDeadlift } from './deadlift.js';
import { solveStanding } from './standing.js';
import { solveRotation } from './rotation.js';

export const F_POSITIONS = ['Hip extension', 'Deadlift', 'Standing', 'Half kneeling rotation'];

// Hip extension's patterns set its four sliders; the deadlift's set those and the deadlift's three (fShrug, fYank,
// fLegDrive). Ideal (shared) sets all seven: its deadlift values change nothing in Hip extension, which never reads
// them. Ideal must stay first: core/state.js falls back to a region's first preset.
export const DL_IDEAL = { fShrug: 0, fYank: 0, fLegDrive: 1 };
export const F_PRESETS = {
  'Ideal': { fRib: 0, fTilt: -0.1, fHipFinish: 1, fSqueeze: 1, ...DL_IDEAL },
  'Low back arching': { fRib: 0.9, fTilt: 0.8, fHipFinish: 0.4, fSqueeze: 1 },
  'No adductor squeeze': { fRib: 0.2, fTilt: 0.2, fHipFinish: 0.8, fSqueeze: 0 },
  'Shrugging at the top': { fRib: 0.1, fTilt: 0, fHipFinish: 1, fSqueeze: 1, fShrug: 1, fYank: 0, fLegDrive: 0.5 },
  'Yanking back and leaning': { fRib: 0.6, fTilt: 0.4, fHipFinish: 1, fSqueeze: 1, fShrug: 0.3, fYank: 1, fLegDrive: 0.4 },
  'Ribs flared, pelvis tipped forward': { fRib: 0.8, fTilt: 0.7, fHipFinish: 1, fSqueeze: 1, ...DL_IDEAL },
  'Hips turning with the shoulders': { fRib: 0, fTilt: -0.1, fHipFinish: 1, fSqueeze: 0, ...DL_IDEAL },
};
export const F_PRESET_POSITIONS = {
  'Ideal': F_POSITIONS, 'Low back arching': ['Hip extension'], 'No adductor squeeze': ['Hip extension'],
  'Shrugging at the top': ['Deadlift'], 'Yanking back and leaning': ['Deadlift'],
  'Ribs flared, pelvis tipped forward': ['Standing'],
  'Hips turning with the shoulders': ['Half kneeling rotation'],
};
export const presetsFor = position => Object.keys(F_PRESETS).filter(n => F_PRESET_POSITIONS[n].includes(position));
// The settings with a pattern's slider values applied (unknown names leave P unchanged apart from the name).
export const applyPreset = (P, name) => ({ ...P, ...(F_PRESETS[name] || {}), fPreset: name });

export const F_DEFAULTS = { fPosition: 'Hip extension', fPhase: 1, fPreset: 'Ideal', fCompareTo: 'Low back arching',
  fPointers: true, ...F_PRESETS['Ideal'] };   // fPointers: the rotation's hips and chest pointers (drawing only)

export const loadLevel = v => clamp(v, 0, 1.2);

export const BENCH_H = 0.40;
export const FOOT_Z = 0.88;          // ankles this far in front of the bench edge (shins about vertical at the top)
export const FOOT_HALF = 0.11;       // ankles this far off the midline (about hip width)
const TOE_OUT = 8;                   // deg the feet turn out
const CONTACT_Y = 0.06;              // rib-cage local height of the bench contact (shoulder-blade level, ~T5)
const TISSUE = 0.025;                // blade + muscle + skin between the rib cage's back and the bench edge
const BOTTOM_HIP = -60;              // hipExt at the bottom of the rep
const HIP_FINISH = 10;               // deg of hip extension a fHipFinish of 0 leaves unfinished
const TILT_AT_HIP = 0.6;             // share of the pelvic tilt that shows up as hip flexion at the top
const ER_MAX = 15;                   // deg femur turn-out with no adductor squeeze
const KNEE_POLE = V(0, 1, 0.2);      // the knees point up (the front of the leg), a little toward the feet
const PITCH_START = 0, PITCH_END = -180, PITCH_STEP = 2;   // deg: the rib-cage pitch walk

const X = V(1, 0, 0), Y = V(0, 1, 0);
const qx = deg => new THREE.Quaternion().setFromAxisAngle(X, deg * DEG);
const sag = v => Math.atan2(v.z, v.y) / DEG;                     // sagittal angle: 0 up, 90 forward, +-180 down
const wrap = a => ((a + 540) % 360) - 180;
const [, RB, RC] = UA.rib;
const RIB_UP = 0.10, SPINE_Z = 0.05;                             // as upper/skeleton.js thorax()
// The contact point and the pivot (where the bench edge sits) in rib-cage local coordinates (origin its centre).
const CONTACT_L = V(0, CONTACT_Y, -RC * Math.sqrt(1 - (CONTACT_Y / RB) ** 2));
const PIVOT_L = CONTACT_L.clone()
  .add(V(0, CONTACT_L.y / (RB * RB), CONTACT_L.z / (RC * RC)).normalize().multiplyScalar(TISSUE));
const EDGE = V(0, BENCH_H, 0);

// The body from the bench edge to the hips, for a rib-cage pitch (its up axis as a sagittal angle) and the angles.
function chain(pitch, lumbarExt, thoracicExt) {
  const rq = qx(pitch);
  const origin = EDGE.clone().sub(PIVOT_L.clone().applyQuaternion(rq));
  const t12 = origin.clone().sub(V(0, RIB_UP, SPINE_Z).applyQuaternion(rq));
  const dirDeg = pitch + thoracicExt, pelvisDeg = dirDeg + lumbarExt;
  const dir = Y.clone().applyQuaternion(qx(dirDeg));
  const lumbarBase = t12.clone().sub(dir.clone().multiplyScalar(LUMBAR));
  const pelvisQ = qx(pelvisDeg);
  const pelvis = lumbarBase.clone().sub(LUMBAR_BASE.clone().applyQuaternion(pelvisQ));
  return { t12, dir, lumbarBase, pelvisQ, pelvis, pelvisDeg, contact: CONTACT_L.clone().applyQuaternion(rq).add(origin) };
}

const ankleOf = side => V(side * FOOT_HALF, ANKLE_H, FOOT_Z);
const hipOf = (c, side) => V(side * HIP_HALF, 0, 0).applyQuaternion(c.pelvisQ).add(c.pelvis);
// Hip extension on the bones: the femur's sagittal angle from the pelvis' down axis (+ extension, - flexion).
const hipExtOf = (hip, knee, pelvisDeg) => wrap(sag(knee.clone().sub(hip)) - pelvisDeg - 180);

function solveHipExtension(q) {
  const s = clamp(Number(q.fPhase), 0, 1);
  const stack = stackAngles(q);
  const U = HIP_FINISH * (1 - clamp(q.fHipFinish, 0, 1));
  const pelvicTilt = s * stack.pelvicTilt, ribFlare = s * stack.ribFlare;
  const lumbarExt = s * (stack.lumbarExt + U);
  const thoracicExt = Math.max(0, ribFlare - lumbarExt);
  const hipTarget = BOTTOM_HIP * (1 - s) + s * (-U - TILT_AT_HIP * stack.pelvicTilt);
  const femurER = ER_MAX * (1 - clamp(q.fSqueeze, 0, 1));

  // The rib cage's pitch on the edge (its up axis: -90 lies level, head toward the bench). Lowering it tips the chain
  // about the edge, lifting the hips and opening the hip. Walk down from the hips low until the hip reaches its
  // target (the leg still in reach of the foot), then bisect that step.
  const hipAt = pitch => {
    const c = chain(pitch, lumbarExt, thoracicExt), hip = hipOf(c, 1), ankle = ankleOf(1);
    if (hip.distanceTo(ankle) > L1 + L2 - 1e-3) return Infinity;
    return hipExtOf(hip, ik(hip, ankle, KNEE_POLE).knee, c.pelvisDeg);
  };
  let hi = PITCH_START, lo = hi;
  while (lo > PITCH_END && hipAt(lo) < hipTarget) { hi = lo; lo -= PITCH_STEP; }
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (hipAt(mid) < hipTarget) hi = mid; else lo = mid;
  }
  const c = chain((lo + hi) / 2, lumbarExt, thoracicExt);

  const hips = [1, -1].map(side => {
    const hip = hipOf(c, side), ankle = ankleOf(side);
    const plane = ik(hip, ankle, KNEE_POLE).knee;                 // the knee with no turn-out: the hip angle
    const er = femurER * DEG;
    const { knee } = ik(hip, ankle, V(side * Math.sin(er), Math.cos(er), KNEE_POLE.z));
    const kneeFlex = wrap(sag(ankle.clone().sub(knee)) - sag(knee.clone().sub(hip)));
    return { side, hip, knee, ankle, footPos: V(ankle.x, 0, ankle.z),
      footQ: new THREE.Quaternion().setFromAxisAngle(Y, side * TOE_OUT * DEG),
      hipExt: hipExtOf(hip, plane, c.pelvisDeg), kneeFlex, femurER };
  });
  const L = hips[0];
  const angles = { hipExt: L.hipExt, lumbarExt, pelvicTilt, ribFlare, thoracicExt, kneeFlex: L.kneeFlex, femurER };
  const loads = {
    lowBack: loadLevel(0.08 + 0.10 * s + 0.012 * Math.max(0, lumbarExt) + 0.004 * ribFlare),
    frontHip: loadLevel(0.06 + 0.10 * s + 0.008 * femurER * s + 0.005 * Math.max(0, pelvicTilt)),
    highGlute: loadLevel(0.05 + 0.10 * s + 0.006 * Math.max(0, lumbarExt) + 0.012 * femurER * s),
  };
  return { position: 'Hip extension', phase: s, stack,
    bench: { height: BENCH_H, edge: EDGE.clone() }, contact: c.contact,
    pelvis: { pos: c.pelvis, q: c.pelvisQ, tilt: pelvicTilt }, hips,
    trunk: { lumbarBase: c.lumbarBase, t12: c.t12, dir: c.dir },
    rib: { ...thorax(c.t12, c.dir, thoracicExt), flare: ribFlare }, angles, loads };
}

export function solveFull(p) {
  const q = { ...F_DEFAULTS, ...p };
  if (q.fPosition === 'Deadlift') return solveDeadlift(q);
  if (q.fPosition === 'Half kneeling rotation') return solveRotation(q);
  return q.fPosition === 'Standing' ? solveStanding(q) : solveHipExtension(q);
}
