// Anatomy Studio upper body: skeleton geometry (rib cage, scapula, clavicle, arm chain, arm-to-target IK).
// Pure: imports only 'three' and core/math.js, so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data. World axes: +x = the subject's LEFT, +y = up, +z = forward. Metres, angles in
  degrees at the interface.

  Rib cage. An ellipsoid with semi-axes UA.rib = [half-width, half-height, half-depth]. thorax() gives its centre
  (`origin`), its orientation `q` (local +x = subject's left, +y = up the trunk, +z = forward) and the semi-axes.
  `base` is the top of the lumbar spine (the T12 vertebral body); the centre sits RIB_UP up the trunk and SPINE_Z in
  front of it (about the T8 level), and thoracic extension (`extDeg`) tips the whole cage back about the base.

  Scapula. Worked out for the left side in rib-cage coordinates, then mirrored (x -> -x) for the right, so side -1 is
  exactly side 1 with x negated whenever the trunk lies in the sagittal plane. At rest (all angles 0) the blade lies on
  the back of the ribs: medial border ~6.5 cm from the spine, superior angle ~T2, inferior angle ~T7-T8, and the
  medial border -> glenoid line SP = 33 deg forward of the frontal plane (the scapular plane).
  The blade is a rigid body riding on an anchor point on the rib surface (about T5, 9 cm off the midline); it takes
  the surface's orientation there, so it turns as it slides:
    protraction (+)  the anchor slides around the ribs, laterally and forward (0.7 deg of azimuth around the trunk's
                     long axis per degree), so the blade also faces more forward.  (-) = retraction. At -20 the
                     medial border is ~3 cm from the spine, at +25 ~10 cm.
    elevation (+)    the anchor slides up the ribs by UA.clavicle * sin(elevation).  (-) = depression.
    upRot (+)        upward rotation: about the blade's normal, glenoid turning up, inferior angle swinging out.
    postTilt (+)     posterior tilt: about the blade's own medial-lateral axis, top back, inferior angle forward.
  Upward rotation and tilt pivot halfway between the root of the spine of the scapula and the AC joint. The clavicle
  is a strut: the whole blade then slides along it so the AC joint stays UA.clavicle from the sternoclavicular joint
  (so upward rotation lifts and slightly retracts the AC joint, as the clavicle does in arm elevation).
  The medial border and the angles (`contacts`) are projected onto the rib surface so the blade never floats off or
  sinks in (at large upward rotation this wraps the inferior angle around the side of the ribs); the glenoid,
  acromion (AC joint) and coracoid come from the rigid blade and move with it.
  `q` is the blade frame: local +x along the blade toward the glenoid, +y up the medial border, +z into the ribs
  (left side; mirrored for the right, see below).

  Mirror convention for quaternions. A right-side quaternion is the left-side one mirrored: (x, y, z, w) ->
  (x, -y, -z, w). So every local frame keeps +x toward the subject's left: lateral on the left side, medial on the
  right. All points and directions below are mirror-exact.

  Arm (gleno-humeral angles, measured from the blade, so the blade's upward rotation adds to the arm's elevation):
    elevation   angle of the humerus from hanging straight down along the blade (0 = hanging, 180 = overhead).
    plane       plane of elevation: 0 = scapular plane (scaption), +90 = sagittal (flexion, forward), -90 = frontal
                (abduction), defined at the rest blade; linear in between (0..90 covers the 57 deg from the scapular
                plane to the sagittal one, 0..-90 the 33 deg to the frontal one); beyond +-90 it continues in true
                degrees: +120 = 30 deg across the body, -120 = 30 deg behind the frontal plane, -180 = straight back
                (extension).
    er          external rotation (+), internal (-). Zero = the rotation the arm has when it swings by the shortest
                path from hanging with the forearm pointing forward. So at the side with the elbow at 90 the
                forearm points forward at er 0 and out at er +90; at 90 deg abduction er +90 points it up (90/90).
    elbowFlex   0 = straight, clamped to [0, 150]; the elbow only bends forward (toward the humerus' local +z).
    pronation   0 = neutral (thumb forward, palm toward the thigh), +90 = pronated (palm back), -90 = supinated
                (palm forward); clamped to [-90, 90]. Shown on the hand; the forearm frame is the ulna's (hinge only).
    wristExt    + = extension (hand bends toward its back), - = flexion; clamped to [-80, 80].
  Bone frames (humerusQ, forearmQ, handQ): local -y runs down the bone (proximal -> distal), +z is anterior and +x
  toward the subject's left in the anatomical rest pose (arm hanging, neutral rotation, elbow straight). The hand's
  palm faces local -x and its thumb local +z.
  `hand` is the grip centre (where a bar sits in the palm, or the palm on the floor): on the hand's long axis,
  UA.grip from the wrist.

  armToTarget() solves shoulder -> elbow -> grip with ik2 (wrist kept straight, so the grip is on the forearm line)
  and reports the gleno-humeral elevation, plane and ER that pose needs in the same convention as arm().
  `elbowPole` is a world direction the elbow is pushed toward (as in ik2).
*/
import * as THREE from 'three';
import { V, clamp, DEG, orth, ik2, HEIGHT } from '../core/math.js';

export const UA = {
  upperArm: 0.186 * HEIGHT,   // glenohumeral centre -> elbow
  forearm: 0.146 * HEIGHT,    // elbow -> wrist
  hand: 0.108 * HEIGHT,       // wrist -> fingertip
  grip: 0.45 * 0.108 * HEIGHT, // wrist -> grip centre along the hand
  rib: [0.15, 0.20, 0.11],    // rib-cage ellipsoid semi-axes: half-width, half-height, half-depth
  clavicle: 0.155,            // sternoclavicular -> acromioclavicular joint
};

const [RA, RB, RC] = UA.rib;
const RIB_UP = 0.10;    // rib-cage centre above the base (T12) along the trunk: about the T8 level
const SPINE_Z = 0.05;   // the vertebral bodies sit this far behind the rib-cage centre
const SP = 33;          // scapular plane, degrees forward of the frontal plane
const HEAD = 0.025;     // glenoid face -> humeral head centre
const X = V(1, 0, 0), Y = V(0, 1, 0), Z = V(0, 0, 1);
const aa = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, deg * DEG);

// ---------- mirror helpers (side -1 = side 1 reflected in x) --------------------------------------------------
const mv = (v, side) => (side < 0 ? V(-v.x, v.y, v.z) : v.clone());
const mq = (q, side) => (side < 0 ? new THREE.Quaternion(q.x, -q.y, -q.z, q.w) : q.clone());

// ---------- rib cage ----------------------------------------------------------------------------------------
export function thorax(base, trunkDir, extDeg = 0) {
  const y = trunkDir.clone().normalize();
  const x = orth(X, y), z = x.clone().cross(y);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z))
    .multiply(aa(X, -extDeg));
  const origin = base.clone().add(V(0, RIB_UP, SPINE_Z).applyQuaternion(q));
  return { origin, q, axes: V(RA, RB, RC), base: base.clone() };
}

const toLocal = (T, p) => p.clone().sub(T.origin).applyQuaternion(T.q.clone().invert());
const toWorld = (T, l) => l.clone().applyQuaternion(T.q).add(T.origin);
const kOf = l => Math.hypot(l.x / RA, l.y / RB, l.z / RC);

// Signed distance from the rib surface, + outside (first-order: exact on the surface and along the axes).
function ribDistLocal(l) {
  const k = kOf(l);
  if (k < 1e-9) return -Math.min(RA, RB, RC);
  return (k - 1) * k / Math.hypot(l.x / (RA * RA), l.y / (RB * RB), l.z / (RC * RC));
}
export function ribDistance(T, pt) { return ribDistLocal(toLocal(T, pt)); }
const projLocal = l => l.clone().divideScalar(kOf(l));
// The point on the rib surface along the line from the rib-cage centre.
export function projectToRibs(T, pt) { return toWorld(T, projLocal(toLocal(T, pt))); }

// The spine line (vertebral bodies) at height h above the base, along the rib cage's long axis.
export function spineAt(T, h) { return toWorld(T, V(0, h - RIB_UP, -SPINE_Z)); }

// ---------- scapula -------------------------------------------------------------------------------------------
// All of this is in rib-cage coordinates for the LEFT side (y from the rib-cage centre, ~T8; T2 ~ +0.14, T7 ~ +0.02).
const back = (x, y) => V(x, y, -RC * Math.sqrt(1 - (x / RA) ** 2 - (y / RB) ** 2));
const SC_JOINT = V(0.025, 0.12, 0.075);   // sternoclavicular joint (just inside the manubrium's surface)
// Rest clavicle: 27 deg back from the frontal plane and 11 deg up, so the AC joint sits UA.clavicle out from the SC.
const AC0 = SC_JOINT.clone().add(V(Math.cos(11 * DEG) * Math.cos(27 * DEG), Math.sin(11 * DEG),
  -Math.cos(11 * DEG) * Math.sin(27 * DEG)).multiplyScalar(UA.clavicle));
const REST = {
  superiorAngle: back(0.068, 0.14),
  medialTop: back(0.064, 0.112),        // root of the spine of the scapula
  medialBottom: back(0.070, 0.025),
  inferiorAngle: back(0.082, 0.0),
  glenoid: V(0.17, 0.10, -0.009),       // centre of the glenoid face
  acromion: AC0,                         // acromioclavicular joint
  coracoid: V(0.14, 0.115, 0.045),      // coracoid tip
};
const CONTACT_KEYS = ['superiorAngle', 'medialTop', 'medialBottom', 'inferiorAngle'];
// Rest blade frame: +y up the medial border, +x toward the glenoid, +z into the ribs.
const Q0 = (() => {
  const v = REST.superiorAngle.clone().sub(REST.inferiorAngle).normalize();
  const u = orth(REST.glenoid.clone().sub(REST.medialTop), v), w = u.clone().cross(v);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, w));
})();
const Q0i = Q0.clone().invert();
// Glenoid face normal (forward-lateral in the scapular plane, tipped up 5 deg) and the glenoid frame G:
// +x lateral in the scapular plane, +y up, +z forward-medial, carried by the blade.
const GLEN_N = V(Math.cos(SP * DEG) * Math.cos(5 * DEG), Math.sin(5 * DEG), Math.sin(SP * DEG) * Math.cos(5 * DEG));
const HEAD_OFF = GLEN_N.clone().multiplyScalar(HEAD).applyQuaternion(Q0i);
const QG = Q0i.clone().multiply(aa(Y, -SP));
const QGi = QG.clone().invert();

// Anchor on the rib surface: azimuth `az` (deg) around the long axis from straight back, height y.
function anchor(az, y) {
  const r = Math.sqrt(Math.max(1e-6, 1 - (y / RB) ** 2));
  return V(RA * r * Math.sin(az * DEG), y, -RC * r * Math.cos(az * DEG));
}
// Surface frame at p: +x along the surface laterally, +y up the surface, +z into the ribs (right-handed).
function surfaceFrame(p) {
  const n = V(p.x / (RA * RA), p.y / (RB * RB), p.z / (RC * RC)).normalize();   // outward normal
  const v = orth(Y, n), u = n.clone().cross(v), w = u.clone().cross(v);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(u, v, w));
}
const PRO_GAIN = 0.7;   // degrees of anchor azimuth per degree of protraction
const Y0 = 0.08, AZ0 = Math.asin(0.09 / (RA * Math.sqrt(1 - (Y0 / RB) ** 2))) / DEG;
const P0 = anchor(AZ0, Y0), F0i = surfaceFrame(P0).invert();
const PIV = V(0.125, 0.125, -0.03).lerp(AC0, 0.5).sub(P0).applyQuaternion(F0i);   // halfway root of spine -> AC
const OFFA = Object.fromEntries(Object.entries(REST).map(([k, p]) => [k, p.clone().sub(P0).applyQuaternion(F0i)]));
function bladeLocal({ upRot = 0, protraction = 0, postTilt = 0, elevation = 0 }) {
  const P = anchor(AZ0 + PRO_GAIN * protraction, Y0 + UA.clavicle * Math.sin(elevation * DEG));
  const F = surfaceFrame(P), turn = aa(Z, upRot).multiply(aa(X, -postTilt));
  const pts = {};
  for (const k of Object.keys(REST))
    pts[k] = P.clone().add(PIV.clone().add(OFFA[k].clone().sub(PIV).applyQuaternion(turn)).applyQuaternion(F));
  // The clavicle is a strut: slide the blade along it so the AC joint stays UA.clavicle from the sternum.
  const d = pts.acromion.clone().sub(SC_JOINT);
  const shift = d.multiplyScalar(UA.clavicle / d.length() - 1);
  for (const k of Object.keys(REST)) pts[k].add(shift);
  for (const k of CONTACT_KEYS) pts[k] = projLocal(pts[k]);
  // The blade frame: rest blade axes carried by the surface frame and the turn.
  const q = F.clone().multiply(turn).multiply(F0i).multiply(Q0);
  return { q, pts };
}

export function scapula(T, side, S = {}) {
  const { q, pts } = bladeLocal(S);
  const out = { q: T.q.clone().multiply(mq(q, side)) };
  for (const k of Object.keys(REST)) out[k] = toWorld(T, mv(pts[k], side));
  out.contacts = CONTACT_KEYS.map(k => out[k].clone());
  return out;
}

export function clavicle(T, side, S) {
  return { sc: toWorld(T, mv(SC_JOINT, side)), ac: S.acromion.clone() };
}

// ---------- arm -----------------------------------------------------------------------------------------------
const FLEX_G = 90 - SP;   // the sagittal plane, in degrees from the scapular plane
function planeToGeo(p) {
  if (p >= 90) return FLEX_G + (p - 90);
  if (p >= 0) return p * FLEX_G / 90;
  if (p >= -90) return p * SP / 90;
  return -SP + (p + 90);
}
function geoToPlane(g) {
  if (g >= FLEX_G) return 90 + (g - FLEX_G);
  if (g >= 0) return g * 90 / FLEX_G;
  if (g >= -SP) return g * 90 / SP;
  return -90 + (g + SP);
}
// Shortest swing from hanging (-y of G) into the plane `geo` (deg from G's +x toward +z) by `elev` deg.
const swing = (geo, elev) => aa(V(-Math.sin(geo * DEG), 0, Math.cos(geo * DEG)), elev);

const shoulderOf = (glenoid, scapQ, side) => glenoid.clone().add(mv(HEAD_OFF, side).applyQuaternion(scapQ));

export function arm(glenoid, scapQ, side, { elevation = 0, plane = 0, er = 0, elbowFlex = 0, pronation = 0,
  wristExt = 0 } = {}) {
  const flex = clamp(elbowFlex, 0, 150);
  const qGH = QG.clone().multiply(swing(planeToGeo(plane), elevation)).multiply(aa(Y, SP + er));
  const humerusQ = scapQ.clone().multiply(mq(qGH, side));
  const forearmQ = humerusQ.clone().multiply(aa(X, -flex));
  const handQ = forearmQ.clone().multiply(mq(aa(Y, -clamp(pronation, -90, 90))
    .multiply(aa(Z, clamp(wristExt, -80, 80))), side));
  const shoulder = shoulderOf(glenoid, scapQ, side);
  const elbow = shoulder.clone().add(V(0, -UA.upperArm, 0).applyQuaternion(humerusQ));
  const wrist = elbow.clone().add(V(0, -UA.forearm, 0).applyQuaternion(forearmQ));
  const hand = wrist.clone().add(V(0, -UA.grip, 0).applyQuaternion(handQ));
  return { shoulder, elbow, wrist, hand, humerusQ, forearmQ, handQ };
}

// The humerus' long axis (shoulder -> elbow), unit, world.
export function humerusAxis(humerusQ) { return V(0, -1, 0).applyQuaternion(humerusQ); }

export function armToTarget(glenoid, scapQ, side, handTarget, elbowPole) {
  const la = UA.upperArm, lb = UA.forearm + UA.grip;
  const shoulder = shoulderOf(glenoid, scapQ, side);
  // Keep the target between full extension and 150 deg of elbow flexion.
  const dMin = Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(30 * DEG));
  const span = handTarget.clone().sub(shoulder);
  const dist = span.length();
  const dir = dist > 1e-9 ? span.divideScalar(dist) : humerusAxis(scapQ);
  const target = shoulder.clone().add(dir.clone().multiplyScalar(clamp(dist, dMin, la + lb - 1e-4)));
  const { mid: elbow, end: hand } = ik2(shoulder, target, elbowPole, la, lb);
  const wrist = elbow.clone().add(hand.clone().sub(elbow).multiplyScalar(UA.forearm / lb));
  const a = elbow.clone().sub(shoulder).normalize(), f = hand.clone().sub(elbow).normalize();
  const elbowFlex = Math.acos(clamp(a.dot(f), -1, 1)) / DEG;
  // The humerus' anterior axis: the way the forearm leaves it (away from the pole when straight).
  const zh = elbowFlex > 1e-6 ? orth(f, a) : orth(elbowPole, a).negate();
  // Into the canonical (left) glenoid frame G.
  const sInv = scapQ.clone().invert();
  const toG = v => mv(v.clone().applyQuaternion(sInv), side).applyQuaternion(QGi);
  const aG = toG(a), zG = toG(zh);
  const elevation = Math.acos(clamp(-aG.y, -1, 1)) / DEG;
  const geo = Math.hypot(aG.x, aG.z) > 1e-9 ? Math.atan2(aG.z, aG.x) / DEG : 0;
  const u = zG.applyQuaternion(swing(geo, elevation).invert());
  let er = Math.atan2(u.x, u.z) / DEG - SP;
  er = ((er + 540) % 360) - 180;
  return { shoulder, elbow, wrist, hand, elbowFlex, er, elevation, plane: geoToPlane(geo) };
}
