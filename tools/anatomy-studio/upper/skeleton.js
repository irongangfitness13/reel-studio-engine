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
  the back of the ribs: medial border ~6.5 cm from the spine, superior angle ~T2-T3, inferior angle ~T8, and the
  medial border -> glenoid line SP = 33 deg forward of the frontal plane (the scapular plane).
  The asked-for pose: the blade rides an anchor point on the rib surface (about T5, 9 cm off the midline) and takes
  the surface's orientation there, so it turns as it slides:
    protraction (+)  the anchor slides around the ribs, laterally and forward (0.7 deg of azimuth around the trunk's
                     long axis per degree), so the blade also faces more forward.  (-) = retraction. At -20 the
                     medial border is ~3 cm from the spine, at +25 ~10 cm.
    elevation (+)    the anchor slides up the ribs by UA.clavicle * sin(elevation).  (-) = depression.
    upRot (+)        upward rotation: about the blade's normal, glenoid turning up, inferior angle swinging out.
    postTilt (+)     posterior tilt: about the blade's own medial-lateral axis, top back, inferior angle forward.
  Upward rotation and tilt turn about a pivot halfway between the root of the spine of the scapula and the AC joint.
  Then the blade is settled, still rigid (a small damped Gauss-Newton solve over its 6 degrees of freedom):
    must   the medial border and both angles on the rib surface; the AC joint UA.clavicle from the SC joint (the
           clavicle is a strut, so upward rotation lifts and slightly retracts the AC joint, as in arm elevation);
           the asked upward rotation (the twist about the blade's normal), reached to within ~0.1 deg;
    keeps  as far as those allow, the asked orientation and the asked place on the ribs (sliding along the surface
           only). A rigid blade lying on the ribs can tilt only a little, so posterior/anterior tilt is reached in
           part (25 asked -> ~7 reached, -15 -> ~-4.5): the top still goes back, the blade slides a little down.
  So `q`, the glenoid, acromion and coracoid all belong to one rigid blade that lies on the ribs; the contacts are
  finally snapped onto the surface (they are within ~1.2 cm of where the rigid blade puts them).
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
    er          external rotation (+), internal (-), measured clinically against the plane of elevation: with the
                elbow at 90, er 0 puts the forearm level (pointing forward at the side, perpendicular to the plane
                when the arm is raised) and er +90 stands it vertical at 90 deg elevation in every plane (90/90 in
                abduction, in scaption, in flexion, behind the frontal plane). Built as the shortest swing from hanging
                (forearm forward) plus an axial turn, minus a correction (degrees the plane lies forward of the frontal
                plane) that eases in from 0 at hanging to full by 40 deg of elevation, so the arm at the side is
                unaffected and the angle stays continuous.
    elbowFlex   0 = straight, clamped to [0, 150]; the elbow only bends forward (toward the humerus' local +z).
    pronation   0 = neutral (thumb forward, palm toward the thigh), +90 = pronated (palm back), -90 = supinated
                (palm forward); clamped to [-90, 90]. Shown on the hand; the forearm frame is the ulna's (hinge only).
    wristExt    + = extension (hand bends toward its back), - = flexion; clamped to [-80, 80].
    wristDev    + = the hand tips toward the little finger (ulnar deviation), - = toward the thumb; clamped to
                [-30, 30]; 0 by default (the skull crusher's pinky-side pressure is the only user). Applied after
                wristExt, about the palm's normal.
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

// Fit the arm segments to a client (core/fit.js); UA stays the same object so every importer sees the new lengths.
export function setArmLengths({ upperArm, forearm, hand, grip }) { Object.assign(UA, { upperArm, forearm, hand, grip }); }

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
// All of this is in rib-cage coordinates for the LEFT side (y from the rib-cage centre, ~T8; T2 ~ +0.14, T7 ~ +0.02; DROP lowers the whole girdle).
const back = (x, y) => V(x, y, -RC * Math.sqrt(1 - (x / RA) ** 2 - (y / RB) ** 2));
const DROP = 0.015;   // the whole shoulder girdle sits this much below the first layout (AC joint about T2)
const SC_JOINT = V(0.025, 0.12 - DROP, 0.075);   // sternoclavicular joint (just inside the manubrium's surface)
// Rest clavicle: 27 deg back from the frontal plane and 11 deg up, so the AC joint sits UA.clavicle out from the SC.
const AC0 = SC_JOINT.clone().add(V(Math.cos(11 * DEG) * Math.cos(27 * DEG), Math.sin(11 * DEG),
  -Math.cos(11 * DEG) * Math.sin(27 * DEG)).multiplyScalar(UA.clavicle));
const REST = {
  superiorAngle: back(0.068, 0.14 - DROP),
  medialTop: back(0.064, 0.112 - DROP),        // root of the spine of the scapula
  medialBottom: back(0.070, 0.025 - DROP),
  inferiorAngle: back(0.082, -DROP),
  glenoid: V(0.17, 0.10 - DROP, -0.009),       // centre of the glenoid face
  acromion: AC0,                         // acromioclavicular joint
  coracoid: V(0.15, 0.115 - DROP, 0.05),        // coracoid tip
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
const Y0 = 0.08 - DROP, AZ0 = Math.asin(0.09 / (RA * Math.sqrt(1 - (Y0 / RB) ** 2))) / DEG;
const P0 = anchor(AZ0, Y0), F0i = surfaceFrame(P0).invert();
const PIV = V(0.125, 0.125 - DROP, -0.03).lerp(AC0, 0.5).sub(P0).applyQuaternion(F0i);   // halfway root of spine -> AC
const OFFA = Object.fromEntries(Object.entries(REST).map(([k, p]) => [k, p.clone().sub(P0).applyQuaternion(F0i)]));
// Solve A x = b for a small dense system (Gaussian elimination with partial pivoting).
function solveDense(A, b) {
  const n = b.length, M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let v = M[r][n];
    for (let k = r + 1; k < n; k++) v -= M[r][k] * x[k];
    x[r] = v / M[r][r];
  }
  return x;
}
const KEYS = Object.keys(REST);
const strut = ac => SC_JOINT.clone().add(ac.clone().sub(SC_JOINT).setLength(UA.clavicle));
const C0 = CONTACT_KEYS.reduce((c, k) => c.add(REST[k]), V()).divideScalar(CONTACT_KEYS.length);   // border centre
const LEVER = 0.1;                       // metres: turns rotations into distances for the weights below
const W_AC = 10, W_UP = 3, W_ROT = 0.4, W_POS = 0.3;
const nrm = p => V(p.x / (RA * RA), p.y / (RB * RB), p.z / (RC * RC)).normalize();
// Upward rotation reached: the twist of the blade's rotation (from rest) about its own normal.
function upTwist(R) {
  const w = Z.clone().applyQuaternion(Q0).applyQuaternion(R);
  return 2 * Math.atan2(V(R.x, R.y, R.z).dot(w), R.w) / DEG;
}

// The scapula for the asked angles, in rib-cage coordinates (left side): a rigid blade placed by a small damped
// Gauss-Newton solve over its 6 degrees of freedom. What it must do: the medial border and both angles on the rib
// surface, the AC joint UA.clavicle from the SC joint (the clavicle is a strut), and the asked upward rotation.
// What it keeps as far as those allow: the asked orientation (so posterior tilt and the turn from protraction) and
// the asked place on the ribs (it may slide along the surface, not off it).
function bladeLocal({ upRot = 0, protraction = 0, postTilt = 0, elevation = 0 }) {
  // The asked-for pose: the blade rides an anchor on the ribs, takes the surface's orientation there, and turns
  // about a pivot halfway between the root of the spine of the scapula and the AC joint.
  const P = anchor(AZ0 + PRO_GAIN * protraction, Y0 + UA.clavicle * Math.sin(elevation * DEG));
  const F = surfaceFrame(P), turn = aa(Z, upRot).multiply(aa(X, -postTilt));
  const Rint = F.clone().multiply(turn).multiply(F0i), RintI = Rint.clone().invert();
  const ac = P.clone().add(PIV.clone().add(OFFA.acromion.clone().sub(PIV).applyQuaternion(turn)).applyQuaternion(F));
  const tInt = strut(ac).sub(REST.acromion.clone().applyQuaternion(Rint));
  const cInt = C0.clone().applyQuaternion(Rint).add(tInt);
  const place = (R, t) => k => REST[k].clone().applyQuaternion(R).add(t);
  const residual = (R, t) => {
    const at = place(R, t), r = CONTACT_KEYS.map(k => ribDistLocal(at(k)));
    r.push(W_AC * (at('acromion').distanceTo(SC_JOINT) - UA.clavicle));
    r.push(W_UP * LEVER * (upTwist(R) - upRot) * DEG);
    const d = new THREE.Quaternion().multiplyQuaternions(R, RintI);   // orientation left over from the asked one
    const s = d.w < 0 ? -2 : 2;
    r.push(W_ROT * LEVER * s * d.x, W_ROT * LEVER * s * d.y, W_ROT * LEVER * s * d.z);
    const c = C0.clone().applyQuaternion(R).add(t), slide = c.clone().sub(cInt), n = nrm(c);
    slide.addScaledVector(n, -slide.dot(n));                           // only the sliding part counts
    r.push(W_POS * slide.x, W_POS * slide.y, W_POS * slide.z);
    return r;
  };
  const step = (R, t, x) => {
    const om = V(x[0], x[1], x[2]), a = om.length();
    const Rn = a > 1e-15 ? new THREE.Quaternion().setFromAxisAngle(om.divideScalar(a), a).multiply(R) : R.clone();
    return [Rn.normalize(), t.clone().add(V(x[3], x[4], x[5]))];
  };
  let R = Rint.clone(), t = tInt.clone(), r = residual(R, t), cost = r.reduce((s, v) => s + v * v, 0), mu = 1e-6;
  for (let it = 0; it < 30; it++) {
    const h = 1e-7, J = [];
    for (let j = 0; j < 6; j++) {
      const x = [0, 0, 0, 0, 0, 0]; x[j] = h;
      const rj = residual(...step(R, t, x));
      J.push(rj.map((v, i) => (v - r[i]) / h));
    }
    const A = J.map((Ji, a) => J.map((Jj, b) => Ji.reduce((s, v, i) => s + v * Jj[i], 0) + (a === b ? mu : 0)));
    const g = J.map(Ji => -Ji.reduce((s, v, i) => s + v * r[i], 0));
    const x = solveDense(A, g);
    const [Rn, tn] = step(R, t, x), rn = residual(Rn, tn), cn = rn.reduce((s, v) => s + v * v, 0);
    if (cn < cost) {
      [R, t, r] = [Rn, tn, rn]; mu = Math.max(mu / 10, 1e-9);
      const done = cost - cn < 1e-16; cost = cn;
      if (done) break;
    } else if ((mu *= 10) > 1e3) break;
  }
  t.add(strut(place(R, t)('acromion')).sub(place(R, t)('acromion')));   // the clavicle length exactly
  const at = place(R, t), pts = {};
  for (const k of KEYS) pts[k] = CONTACT_KEYS.includes(k) ? projLocal(at(k)) : at(k);
  return { q: R.clone().multiply(Q0), pts };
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

// Clinical (plane-referenced) ER = swing ER + w * (degrees the plane of elevation lies forward of the frontal plane),
// with w easing from 0 at hanging to 1 by 40 deg of elevation: so a vertical forearm at 90 deg elevation reads 90 in
// every plane, and at the side ER is the plain swing value.
const erShift = (geo, elev) => {
  const s = clamp(Math.abs(elev) / 40, 0, 1);
  return s * s * (3 - 2 * s) * (geo + SP);
};
const wrap180 = a => ((a + 540) % 360) - 180;

const shoulderOf = (glenoid, scapQ, side) => glenoid.clone().add(mv(HEAD_OFF, side).applyQuaternion(scapQ));

export function arm(glenoid, scapQ, side, { elevation = 0, plane = 0, er = 0, elbowFlex = 0, pronation = 0,
  wristExt = 0, wristDev = 0 } = {}) {
  const flex = clamp(elbowFlex, 0, 150);
  const geo = planeToGeo(plane);
  const qGH = QG.clone().multiply(swing(geo, elevation)).multiply(aa(Y, SP + er - erShift(geo, elevation)));
  const humerusQ = scapQ.clone().multiply(mq(qGH, side));
  const forearmQ = humerusQ.clone().multiply(aa(X, -flex));
  const wristQ = aa(Y, -clamp(pronation, -90, 90)).multiply(aa(Z, clamp(wristExt, -80, 80)));
  // Ulnar deviation: about the palm's normal (local x), fingers toward the little finger (-z). Skipped at 0, so every
  // pose without it keeps exactly the numbers it had.
  if (wristDev) wristQ.multiply(aa(X, clamp(wristDev, -30, 30)));
  const handQ = forearmQ.clone().multiply(mq(wristQ, side));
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
  return { shoulder, elbow, wrist, hand, elbowFlex, ...armAngles(scapQ, side, a, zh) };
}

// The gleno-humeral angles arm() needs for a humerus along `axis` (unit, shoulder -> elbow, world) whose anterior axis
// (the way a bent forearm leaves it) is `front` (unit, square to `axis`): { elevation, plane, er }.
export function armAngles(scapQ, side, axis, front) {
  // Into the canonical (left) glenoid frame G.
  const sInv = scapQ.clone().invert();
  const toG = v => mv(v.clone().applyQuaternion(sInv), side).applyQuaternion(QGi);
  const aG = toG(axis), zG = toG(front);
  const elevation = Math.acos(clamp(-aG.y, -1, 1)) / DEG;
  const geo = Math.hypot(aG.x, aG.z) > 1e-9 ? Math.atan2(aG.z, aG.x) / DEG : 0;
  const u = zG.applyQuaternion(swing(geo, elevation).invert());
  const er = wrap180(Math.atan2(u.x, u.z) / DEG - SP + erShift(geo, elevation));
  return { elevation, plane: geoToPlane(geo), er };
}
