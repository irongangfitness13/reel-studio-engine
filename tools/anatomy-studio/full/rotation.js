// The Full region's half kneeling rotation (Week 8, "How do you rotate without moving your hips?"): the shoulders turn
// over hips that stay still, or the hips turn with them. Pure: imports only 'three', core/math.js and sibling pure
// modules, so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data. World axes as everywhere: +x = the subject's LEFT, +y = up, +z = forward.
  Metres; angles in degrees; a turn is + to the subject's left.

  The Client Questions row: "Squeeze an object between the legs so the adductors keep the hips stable while the shoulders
  and torso rotate. Rotate on diagonals, not flat across." The pose follows the coach's own demo (Half Kneel Adductor
  Draw Plate Chop): left foot in front, right knee down, a medicine ball between the legs; the plate goes from low by the
  right hip to long and high over the front leg.

  Settings: fPhase (0 = plate low at the back hip, 1 = plate long over the front leg), fSqueeze (the adductors holding
  the hips: 1 still, 0 the hips take HIP_SHARE of the turn), the rib/pelvis stack (fRib, fTilt: stack.js, held all rep).

  Turn. The shoulders turn the same in every pattern: shoulderTurn = TURN[0] .. TURN[1] with ease(fPhase). The hips take
  hipTurn = shoulderTurn (HIP_LEAK + (HIP_SHARE - HIP_LEAK)(1 - fSqueeze)); the trunk between them makes up the rest:
  trunkTurn = shoulderTurn - hipTurn. So the plate ends in the same place, and what differs is who turned.
  Legs. The front foot is flat and fixed, the back knee is on the floor and fixed, toes tucked. The pelvis turns about its
  own middle and sits as high as the back thigh (its length kept, knee fixed) allows; the front knee is two-bone IK.
  Trunk. The stack is built facing forward, then the pelvis and lumbar segment turn by hipTurn and the rib cage by
  shoulderTurn, each about the vertical.
  Arms. The hands hold the plate's edges (PLATE.r either side of its centre); the centre runs on a rising diagonal around
  the body, square to the shoulders.

  solveRotation(q) -> FS = { position: 'Half kneeling rotation', phase, stack, pelvis, hips, trunk, rib, angles, loads, sides,
  plate, ball }, shaped as the deadlift's, plus:
    trunk.axis   the pelvis' left-right axis (unit): the axis the low back bends about once the hips have turned.
    hips[]       also down (the back leg, knee on the floor); hipExt and kneeFlex are each leg's own.
    angles       { shoulderTurn, hipTurn, trunkTurn, lumbarExt, pelvicTilt, ribFlare, thoracicExt, squeeze }.
    loads        {}: the row names no place this loads or hurts, so nothing glows.
    plate        { centre, normal, r }, ball { centre, r } (drawn while the squeeze is on).
*/
import * as THREE from 'three';
import { V, clamp, DEG } from '../core/math.js';
import { L1, L2, ANKLE_H, HIP_HALF, ik } from '../lower/model.js';
import { thorax, scapula, clavicle, arm, armToTarget } from '../upper/skeleton.js';
import { LUMBAR, LUMBAR_BASE } from '../upper/model.js';
import { stackAngles } from './stack.js';
import { footTurn } from './deadlift.js';

export const TURN = [-20, 45];            // deg the shoulders turn: start (toward the back hip) and finish (over the front leg)
export const HIP_LEAK = 0.08;             // share of the turn the hips take even with the squeeze on
export const HIP_SHARE = 0.6;             // and with no squeeze
export const KNEE_Y = 0.055;              // the down knee's joint above the floor
const FRONT_X = 0.11, FRONT_Z = 0.44;     // the front ankle: hip width out, a thigh's length ahead (shin about vertical)
const BACK_FOOT = 60;                     // deg the back foot is tipped, toes tucked
const BACK_ANKLE_Y = 0.195;               // so its toes rest on the floor
export const PLATE = { r: 0.15 };
export const BALL = { centre: V(0.01, 0.15, 0.20), r: 0.15 };
// The plate's centre, start and finish: turn from straight ahead (deg), height above the hips, distance out (m).
const PATH = [{ turn: -32, up: 0.10, out: 0.30 }, { turn: 50, up: 0.62, out: 0.70 }];

const X = V(1, 0, 0), Y = V(0, 1, 0);
const qx = deg => new THREE.Quaternion().setFromAxisAngle(X, deg * DEG);
const qy = deg => new THREE.Quaternion().setFromAxisAngle(Y, deg * DEG);
const ease = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;

export function solveRotation(q) {
  const s = clamp(Number(q.fPhase), 0, 1), e = ease(s);
  const squeeze = clamp(Number.isFinite(Number(q.fSqueeze)) ? Number(q.fSqueeze) : 1, 0, 1);
  const stack = stackAngles(q), { pelvicTilt, lumbarExt, ribFlare } = stack;
  const thoracicExt = Math.max(0, ribFlare - lumbarExt);
  const shoulderTurn = mix(TURN[0], TURN[1], e);
  const hipTurn = shoulderTurn * (HIP_LEAK + (HIP_SHARE - HIP_LEAK) * (1 - squeeze));

  // ---- pelvis and legs
  const pelvisQ = qy(hipTurn).multiply(qx(pelvicTilt));
  const across = X.clone().applyQuaternion(pelvisQ);
  const backKnee = V(-HIP_HALF, KNEE_Y, 0);
  const off = across.clone().multiplyScalar(-HIP_HALF);                // the back (right) hip from the pelvis' middle
  const dx = off.x - backKnee.x, dz = off.z - backKnee.z;
  const pelvis = V(0, KNEE_Y + Math.sqrt(L1 * L1 - dx * dx - dz * dz) - off.y, 0);
  const down = V(0, -1, 0).applyQuaternion(pelvisQ), ahead = V(0, 0, 1).applyQuaternion(pelvisQ);
  const leg = (side, knee, ankle, footQ) => {
    const hip = across.clone().multiplyScalar(side * HIP_HALF).add(pelvis);
    const thigh = knee.clone().sub(hip).normalize(), shin = ankle.clone().sub(knee).normalize();
    return { side, hip, knee, ankle, footQ, footPos: ankle.clone().sub(V(0, ANKLE_H, 0).applyQuaternion(footQ)),
      hipExt: -Math.atan2(thigh.dot(ahead), thigh.dot(down)) / DEG,
      kneeFlex: Math.acos(clamp(thigh.dot(shin), -1, 1)) / DEG, femurER: 0, down: side < 0 };
  };
  const frontAnkle = V(FRONT_X, ANKLE_H, FRONT_Z);
  const frontHip = across.clone().multiplyScalar(HIP_HALF).add(pelvis);
  const rise = BACK_ANKLE_Y - KNEE_Y;
  const hips = [
    leg(1, ik(frontHip, frontAnkle, V(0, 1, 1)).knee, frontAnkle, footTurn(1)),
    leg(-1, backKnee, backKnee.clone().add(V(0, rise, -Math.sqrt(L2 * L2 - rise * rise))), qx(BACK_FOOT)),
  ];

  // ---- trunk: the stack facing forward, then turned
  const lumbarBase = LUMBAR_BASE.clone().applyQuaternion(pelvisQ).add(pelvis);
  const straight = Y.clone().applyQuaternion(qx(pelvicTilt - lumbarExt));
  const dir = straight.clone().applyQuaternion(qy(hipTurn));
  const t12 = lumbarBase.clone().addScaledVector(dir, LUMBAR);
  const facing = thorax(t12, straight, thoracicExt), turn = qy(shoulderTurn);
  const rib = { ...facing, q: turn.clone().multiply(facing.q),
    origin: facing.origin.clone().sub(t12).applyQuaternion(turn).add(t12), flare: ribFlare };

  // ---- plate and arms
  const [a, b] = PATH, around = qy(mix(a.turn, b.turn, e));
  const centre = pelvis.clone().add(V(0, mix(a.up, b.up, e), mix(a.out, b.out, e)).applyQuaternion(around));
  const blade = { protraction: 4 + 6 * e, elevation: -2, upRot: 2 + 8 * e, postTilt: 0 };
  const sides = [1, -1].map(side => {
    const scap = scapula(rib, side, blade);
    const target = V(side * PLATE.r, 0, 0).applyQuaternion(around).add(centre);
    const pole = V(side * 0.6, -0.8, -0.3).applyQuaternion(turn).normalize();
    const need = armToTarget(scap.glenoid, scap.q, side, target, pole);
    return { side, scap, clav: clavicle(rib, side, scap), blade: { ...blade },
      arm: { ...arm(scap.glenoid, scap.q, side, { ...need, pronation: 0 }), ...need, pronation: 0 } };
  });
  const angles = { shoulderTurn, hipTurn, trunkTurn: shoulderTurn - hipTurn, lumbarExt, pelvicTilt, ribFlare,
    thoracicExt, squeeze };
  return { position: 'Half kneeling rotation', phase: s, stack,
    pelvis: { pos: pelvis, q: pelvisQ, tilt: pelvicTilt }, hips, trunk: { lumbarBase, t12, dir, axis: across },
    rib, angles, loads: {}, sides, plate: { centre, normal: V(0, 0, 1).applyQuaternion(around), r: PLATE.r },
    ball: { centre: BALL.centre.clone(), r: BALL.r } };
}
