// The Full region's kettlebell deadlift (Week 8, "Stop Pulling With Your Shoulders on Deadlifts"): the standing hinge
// from the bell on the floor to lockout, the shoulder blades and the arms hanging to the bell. Pure: imports only
// 'three', core/math.js and sibling pure modules, so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data. World axes as everywhere: +x = the subject's LEFT, +y = up, +z = forward.
  Metres; angles in degrees. Loads relative (0 .. 1.2), calibrated so Ideal reads low at every phase.

  The Week 8 Video Ideas row: "push the floor away, your arms are ropes"; whole-foot pressure like you're about to jump;
  "shoulders reaching forward into the band at the top". "The shoulders should do nothing. Some lat tension keeps the
  weight close. The fault is the shrug, the yank back, and the lean at lockout." Cause: "not driving the floor away
  with the legs".

  Settings (the Full region's F_DEFAULTS): fPhase (0 = the bell on the floor, 1 = lockout), the rib/pelvis stack
  (fRib, fTilt: stack.js, reached at lockout), and three of the deadlift's own:
    fShrug     0..1  the shoulder blades lift at lockout (elevation SHRUG_ELEV x fShrug; a little upward rotation).
    fYank      0..1  the shoulders yank back and the body leans back at lockout: the blades retract (YANK_RETRACT x
                     fYank), the hips drift forward of the ankles (LEAN_LEG) and the low back arches (LEAN_LUMBAR).
    fLegDrive  0..1  how much the legs push the floor away: at 1 the knees and hips straighten together; less, and the
                     knees straighten early (the hips shoot up), so the trunk stays nearer level for longer and the low
                     back and the shoulders are left to finish the pull.
  The shrug and the yank come in over the last part of the rep (top = smoothstep(.55, 1, s)): they are lockout faults.

  Pose. The feet are flat, ankles FOOT_HALF off the midline, fixed. Each leg is placed by two world angles: the shin
  tips forward by shin (knee in front of the ankle) and the thigh back by thigh (hip behind the knee), so the knee
  bends shin + thigh and the bones keep their length. The pelvis (origin the hip-joint midpoint, frame as
  lower/model.js) tips forward by hinge in the world; hip flexion = thigh + hinge (hipExt is its negative, as Hip
  extension). Lumbar segment (Upper's LUMBAR_BASE on the pelvis, LUMBAR long) tips back from the pelvis by lumbarExt;
  the rib cage sits on it (upper/skeleton.js thorax), tipped back further by thoracicExt = max(0, ribFlare -
  lumbarExt) as Hip extension does.
  Through the rep (ease = smoothstep): knees ek = ease(min(1, s (1 + EARLY (1 - fLegDrive)))), hips and trunk
  eh = ease(s ^ (1 + LATE (1 - fLegDrive))) (no leg drive: the knees lock early, the trunk stays level longer):
    shin   = shin0 (1 - ek) + lean,  thigh = thigh0 (1 - ek) - lean,  lean = LEAN_LEG fYank top
    hinge  = hinge0 (1 - eh) + eh stack.pelvicTilt
    lumbarExt = eh stack.lumbarExt + LEAN_LUMBAR fYank top,  ribFlare = eh stack.ribFlare,  pelvicTilt = eh stack.pelvicTilt
  The bottom (shin0, thigh0, hinge0; bottomPose) is solved once so that, with Ideal's blades and straight arms, the
  bell's handle is at HANDLE_Y over the middle of the foot (BELL_Z): the bell rests on the floor between the feet at
  the bottom for every pattern (nothing a pattern changes acts at s = 0). The shins stay near vertical (SHIN0).
  Blades (upper/skeleton.js scapula): protraction 4 + 4 top (reaching forward into the band) - YANK_RETRACT fYank top,
  elevation -2 + SHRUG_ELEV fShrug top + 4 fYank top, upward rotation 2 + 8 fShrug top, posterior tilt 0.
  Arms: straight and hanging, "arms are ropes": each hand HAND_X off the midline under its shoulder, ARM_REACH of the
  arm's full length below it (armToTarget, elbow pole back and out); palms back (pronation 90) on the bell's handle,
  which runs along x through the two hands. A shrug lifts the shoulders, so it lifts the bell.

  solveDeadlift(q) -> FS = { position: 'Deadlift', phase, stack, pelvis, hips, trunk, rib, angles, loads, sides, bell }
  with pelvis / hips / trunk / rib shaped as Hip extension's (full/model.js), plus:
    sides  [{ side, scap, clav, blade, arm }], left (+1) first, as Upper's.
    bell   { handle (centre), axis (unit, +x), bottom (lowest point's y), r, drop }.
    angles adds hinge, trunkLean (the rib cage's up axis from vertical, + forward), shoulderAhead (m, the left
           gleno-humeral centre in front of the hip-joint midpoint; - behind), elevation, retraction (the blade's
           commanded angles, + = lifted / pulled back), legDrive.
    loads  { lowBack, neck (top of the shoulders and neck), frontShoulder } (a sign of where the load goes, not a
           diagnosis).
*/
import * as THREE from 'three';
import { V, clamp, DEG } from '../core/math.js';
import { L1, L2, ANKLE_H, HIP_HALF } from '../lower/model.js';
import { UA, thorax, scapula, clavicle, arm, armToTarget } from '../upper/skeleton.js';
import { LUMBAR, LUMBAR_BASE } from '../upper/model.js';
import { stackAngles } from './stack.js';

export const DL_FOOT_HALF = HIP_HALF;   // ankles this far off the midline: hip width, under the hips
const TOE_OUT = 8;                      // deg the feet turn out
const SHIN0 = 12;                       // deg the shins tip forward at the bottom (near vertical: a hinge, not a squat)
const THIGH_RANGE = [20, 110];          // deg: where the bottom's thigh angle is looked for
export const BELL_Z = 0.05;             // the bell sits between the feet over the middle of the foot (ankles at z 0)
const EARLY = 1.6;                      // how much sooner the knees straighten with no leg drive
const LATE = 0.9;                       // how much later the trunk comes up with no leg drive
export const SHRUG_ELEV = 24;           // deg of blade elevation at fShrug 1
export const YANK_RETRACT = 22;         // deg of blade retraction at fYank 1
export const LEAN_LEG = 5;              // deg the legs tip forward (hips in front of the ankles) at fYank 1
export const LEAN_LUMBAR = 10;          // deg of extra lumbar extension at fYank 1
export const HAND_X = 0.05;             // each hand this far off the midline on the handle
const ARM_REACH = 0.9995;               // share of the arm's full length from shoulder to grip (straight, not locked)
export const BELL = { r: 0.105, below: 0.16, half: 0.065 };   // about a 24 kg bell: body radius, handle -> body centre, handle half-length
export const HANDLE_Y = BELL.below + BELL.r;                   // handle height with the bell on the floor

const X = V(1, 0, 0), Y = V(0, 1, 0);
const qx = deg => new THREE.Quaternion().setFromAxisAngle(X, deg * DEG);
const ease = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const smooth = (a, b, x) => ease((x - a) / (b - a));
const sag = v => Math.atan2(v.z, v.y) / DEG;

// The body for the given angles (degrees) and blade settings. handX(shoulder x) says where each hand hangs across the
// body, handAhead (m) how far in front of its shoulder, and pronation how the palm turns: by default on the bell's handle, palms back (standing.js hangs them at the sides).
export function pose({ shin, thigh, hinge, lumbarExt, thoracicExt, blade, handX = x => Math.sign(x) * HAND_X, handAhead = 0,
  pronation = 90 }) {
  const legs = [1, -1].map(side => {
    const ankle = V(side * DL_FOOT_HALF, ANKLE_H, 0);
    const knee = ankle.clone().add(V(0, Math.cos(shin * DEG), Math.sin(shin * DEG)).multiplyScalar(L2));
    const hip = knee.clone().add(V(0, Math.cos(thigh * DEG), -Math.sin(thigh * DEG)).multiplyScalar(L1));
    return { side, ankle, knee, hip };
  });
  // The hip-joint midpoint. The ankles are HIP_HALF off the midline, so each hip (HIP_HALF along the pelvis' x, which
  // the forward tip leaves alone) is exactly where its leg's angles put it.
  const mid = legs[0].hip.clone().lerp(legs[1].hip, 0.5);
  const pelvisQ = qx(hinge), pelvis = V(0, mid.y, mid.z);
  const dir = Y.clone().applyQuaternion(qx(hinge - lumbarExt));
  const lumbarBase = LUMBAR_BASE.clone().applyQuaternion(pelvisQ).add(pelvis);
  const t12 = lumbarBase.clone().addScaledVector(dir, LUMBAR);
  const rib = thorax(t12, dir, thoracicExt);
  const sides = [1, -1].map(side => {
    const scap = scapula(rib, side, blade);
    const shoulder = arm(scap.glenoid, scap.q, side).shoulder;
    const reach = ARM_REACH * (UA.upperArm + UA.forearm + UA.grip);
    const hx = handX(shoulder.x), dx = hx - shoulder.x;
    const target = V(hx, shoulder.y - Math.sqrt(Math.max(0, reach * reach - dx * dx - handAhead * handAhead)), shoulder.z + handAhead);
    const need = armToTarget(scap.glenoid, scap.q, side, target, V(side * 0.3, 0, -1).normalize());
    return { side, scap, clav: clavicle(rib, side, scap), blade: { ...blade },
      arm: { ...arm(scap.glenoid, scap.q, side, { ...need, pronation }), ...need, pronation } };
  });
  return { legs, pelvis, pelvisQ, lumbarBase, t12, dir, rib, sides };
}
const handleOf = sides => sides[0].arm.hand.clone().lerp(sides[1].arm.hand, 0.5);

const bladeAt = (top, q) => ({
  protraction: 4 + 4 * top - YANK_RETRACT * q.fYank * top,
  elevation: -2 + SHRUG_ELEV * q.fShrug * top + 4 * q.fYank * top,
  upRot: 2 + 8 * q.fShrug * top, postTilt: 0,
});

// The bottom: the thigh angle (shins at SHIN0) and the hinge that put the bell's handle at HANDLE_Y with the bell over
// the middle of the foot (handle z BELL_Z), with Ideal's blades and straight arms. Solved once (bisection on the thigh
// outside, on the hinge inside: more hinge, lower shoulders).
let BOTTOM = null;
const hingeFor = (thigh, blade) => {
  const at = h => handleOf(pose({ shin: SHIN0, thigh, hinge: h, lumbarExt: 0,
    thoracicExt: 0, blade }).sides);
  let lo = 0, hi = 100;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (at(m).y > HANDLE_Y) lo = m; else hi = m; }
  const hinge = (lo + hi) / 2;
  return { hinge, z: at(hinge).z };
};
export function bottomPose() {
  if (BOTTOM) return BOTTOM;
  const blade = bladeAt(0, { fShrug: 0, fYank: 0 });
  let lo = THIGH_RANGE[0], hi = THIGH_RANGE[1];
  const dir = Math.sign(hingeFor(hi, blade).z - hingeFor(lo, blade).z);
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if ((hingeFor(m, blade).z - BELL_Z) * dir > 0) hi = m; else lo = m;
  }
  const thigh = (lo + hi) / 2;
  return (BOTTOM = { knee: SHIN0 + thigh, shin: SHIN0, thigh, hinge: hingeFor(thigh, blade).hinge });
}

// The flat foot's frame: toes TOE_OUT out.
export const footTurn = side => new THREE.Quaternion().setFromAxisAngle(Y, side * TOE_OUT * DEG);

export function solveDeadlift(q) {
  q = { ...q, fShrug: clamp(Number(q.fShrug) || 0, 0, 1), fYank: clamp(Number(q.fYank) || 0, 0, 1),
    fLegDrive: clamp(Number.isFinite(Number(q.fLegDrive)) ? Number(q.fLegDrive) : 1, 0, 1) };
  const s = clamp(Number(q.fPhase), 0, 1);
  const stack = stackAngles(q);
  const top = smooth(0.55, 1, s);
  const ek = ease(s * (1 + EARLY * (1 - q.fLegDrive))), eh = ease(s ** (1 + LATE * (1 - q.fLegDrive)));
  const lean = LEAN_LEG * q.fYank * top;
  const B0 = bottomPose();
  const shin = B0.shin * (1 - ek) + lean, thigh = B0.thigh * (1 - ek) - lean;
  const hinge = B0.hinge * (1 - eh) + eh * stack.pelvicTilt;
  const pelvicTilt = eh * stack.pelvicTilt, ribFlare = eh * stack.ribFlare;
  const lumbarExt = eh * stack.lumbarExt + LEAN_LUMBAR * q.fYank * top;
  const thoracicExt = Math.max(0, ribFlare - lumbarExt);
  const blade = bladeAt(top, q);
  const B = pose({ shin, thigh, hinge, lumbarExt, thoracicExt, blade });

  const hips = B.legs.map(l => {
    const kneeFlex = ((sag(l.ankle.clone().sub(l.knee)) - sag(l.knee.clone().sub(l.hip)) + 540) % 360) - 180;
    const hipExt = ((sag(l.knee.clone().sub(l.hip)) - hinge - 180 + 540) % 360) - 180;
    return { side: l.side, hip: l.hip, knee: l.knee, ankle: l.ankle, footPos: V(l.ankle.x, 0, l.ankle.z),
      footQ: footTurn(l.side), hipExt, kneeFlex, femurER: 0 };
  });
  const L = hips[0];
  const ribUp = Y.clone().applyQuaternion(B.rib.q);
  const trunkLean = sag(ribUp);
  const shoulderAhead = B.sides[0].arm.shoulder.z - B.pelvis.z;
  const handle = handleOf(B.sides);
  const angles = { hipExt: L.hipExt, lumbarExt, pelvicTilt, ribFlare, thoracicExt, kneeFlex: L.kneeFlex, femurER: 0,
    hinge, trunkLean, shoulderAhead, elevation: blade.elevation, retraction: -blade.protraction, legDrive: q.fLegDrive };
  // Loads (teaching heuristics): the low back carries the trunk's lever (how level it is) and any arch; the top of the
  // shoulders and neck the shrug; the front of the shoulder the yank back (the humeral head pushed forward).
  const lever = Math.sin(Math.max(0, trunkLean) * DEG);
  const loads = {
    lowBack: clamp(0.06 + 0.24 * lever + 0.014 * Math.max(0, lumbarExt) + 0.004 * ribFlare, 0, 1.2),
    neck: clamp(0.05 + 0.08 * s + 0.013 * Math.max(0, blade.elevation), 0, 1.2),
    frontShoulder: clamp(0.06 + 0.06 * s + 0.014 * Math.max(0, -blade.protraction), 0, 1.2),
  };
  return { position: 'Deadlift', phase: s, stack,
    pelvis: { pos: B.pelvis, q: B.pelvisQ, tilt: pelvicTilt }, hips,
    trunk: { lumbarBase: B.lumbarBase, t12: B.t12, dir: B.dir },
    rib: { ...B.rib, flare: ribFlare }, angles, loads, sides: B.sides,
    bell: { handle, axis: X.clone(), r: BELL.r, bottom: handle.y - BELL.below - BELL.r, drop: BELL.below } };
}
