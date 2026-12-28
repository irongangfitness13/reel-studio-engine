// The Full region's standing posture (Week 9, "Your Hip Flexors Might Not Need Another Stretch"): standing tall with the
// ribs stacked over the pelvis, against ribs flared with the pelvis tipped forward. Pure: imports only core/math.js
// and sibling pure modules, so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data. World axes as everywhere: +x = the subject's LEFT, +y = up, +z = forward.
  Metres; angles in degrees. Loads relative (0 .. 1.2), calibrated so Ideal reads low at every phase.

  The Week 9 Video Ideas row: "When the ribs flare and the pelvis tips forward, the front of the hip can feel tight even
  if the muscle isn't short." "Tight is a feeling. It doesn't tell you how long the muscle is."

  Settings: fPhase (0 = stacked, 1 = the pattern's posture in full) and the rib/pelvis stack (fRib, fTilt: stack.js).
  The other Full sliders (hip finish, squeeze, the deadlift's three) do nothing here.

  Pose (full/deadlift.js pose, the deadlift's own body, with vertical legs): the feet flat, knees straight, the legs do
  not move. The pelvis tips on the hip joints by pelvicTilt, so the hip bends by the same amount with no step or squat;
  the low back arches by lumbarExt and the rib cage tips back by whatever flare the low back doesn't already give
  (thoracicExt = max(0, ribFlare - lumbarExt), as Hip extension). Every angle ramps in with ease(fPhase).
  Arms hang relaxed, HANG_OUT outside the shoulders and HANG_AHEAD in front of them, palms facing in: far enough forward
  that from the side the arm covers neither the front of the hip nor the low back.

  solveStanding(q) -> FS = { position: 'Standing', phase, stack, pelvis, hips, trunk, rib, angles, loads, sides }, shaped
  as the deadlift's without the bell. angles = { hipExt, lumbarExt, pelvicTilt, ribFlare, thoracicExt, kneeFlex, femurER,
  elevation, retraction }; loads = { frontHip, lowBack } (where it can feel tight or loaded: a sign, not a diagnosis).
*/
import { V, clamp } from '../core/math.js';
import { stackAngles } from './stack.js';
import { pose, footTurn } from './deadlift.js';

export const HANG_OUT = 0.05;                                   // m: each hand hangs this far outside its shoulder
export const HANG_AHEAD = 0.20;                                 // m: and this far in front of it
const BLADE = { protraction: 4, elevation: -2, upRot: 2, postTilt: 0 };   // resting blades: the deadlift's at the floor
const ease = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

export function solveStanding(q) {
  const s = clamp(Number(q.fPhase), 0, 1), e = ease(s);
  const stack = stackAngles(q);
  const pelvicTilt = e * stack.pelvicTilt, lumbarExt = e * stack.lumbarExt, ribFlare = e * stack.ribFlare;
  const thoracicExt = Math.max(0, ribFlare - lumbarExt);
  const B = pose({ shin: 0, thigh: 0, hinge: pelvicTilt, lumbarExt, thoracicExt, blade: BLADE,
    handX: shoulderX => shoulderX + Math.sign(shoulderX) * HANG_OUT, handAhead: HANG_AHEAD, pronation: 0 });
  const hips = B.legs.map(l => ({ side: l.side, hip: l.hip, knee: l.knee, ankle: l.ankle,
    footPos: V(l.ankle.x, 0, l.ankle.z), footQ: footTurn(l.side), hipExt: -pelvicTilt, kneeFlex: 0, femurER: 0 }));
  const angles = { hipExt: -pelvicTilt, lumbarExt, pelvicTilt, ribFlare, thoracicExt, kneeFlex: 0, femurER: 0,
    elevation: BLADE.elevation, retraction: -BLADE.protraction };
  const loads = {
    frontHip: clamp(0.08 + 0.026 * Math.max(0, pelvicTilt), 0, 1.2),
    lowBack: clamp(0.08 + 0.010 * Math.max(0, lumbarExt) + 0.004 * ribFlare, 0, 1.2),
  };
  return { position: 'Standing', phase: s, stack,
    pelvis: { pos: B.pelvis, q: B.pelvisQ, tilt: pelvicTilt }, hips,
    trunk: { lumbarBase: B.lumbarBase, t12: B.t12, dir: B.dir },
    rib: { ...B.rib, flare: ribFlare }, angles, loads, sides: B.sides };
}
