// Anatomy Studio upper body: the 16 muscles as lines of pull between attachment points on the bones, their lengths
// against the standing rest pose, and their effort (and whether they are under-working) for each position.
// Pure: imports only core/math.js and sibling pure modules (no 'three' directly), so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data (no EMG): effort is what the position asks of a muscle, plus the pattern's
  loads, plus how far the muscle sits from its comfortable length; Phase 1's lower muscles are the pattern.

  Attachments. U_MUSCLES[i].pts = [frame, lat, y, z][], metres, for the LEFT side with lat > 0 lateral (lat is
  multiplied by the side sign, so the right side is the exact mirror). Frames:
    T   rib cage: thorax() local, origin the rib-cage centre (~T8), +y up the trunk, +z forward. Spinous processes sit
        at z = -SPINOUS (just behind the rib surface at the midline); T levels: C7 ~ +.19, T2 ~ +.14, T7 ~ +.02,
        T12 ~ -.10. onBack()/onFront() put a point a given distance outside the rib ellipsoid.
    S   scapula: the blade frame scap.q (+x along the blade toward the glenoid, +y up the medial border, +z into the
        ribs), origin the root of the spine of the scapula (scap.medialTop). The posterior surface is -z.
        Push-up winging: points near the medial border lift with it (wingLift along wingDir, full at the border,
        none 8 cm lateral), so the lines stay on the border a drawing lifts.
    C   clavicle: origin the SC joint, +x along the clavicle to the AC joint (metres, it is UA.clavicle long),
        +y up (square to it, from the rib cage's up axis), +z forward.
    H   humerus: arm.humerusQ, origin the humeral head centre (arm.shoulder), -y down the shaft, +z anterior.
    F   forearm: arm.forearmQ, origin the elbow, -y toward the wrist, +z anterior.
    Pv  pelvis (the lat's iliac crest): origin the hip-joint midpoint, +y up, +z forward. US.lower.pelvis/pelvisQ
        (Phase 1's solve: bar hold and overhead); in the push-up US.plank.pelvis/pelvisQ, the same hip midpoint
        and the plank's lay-down turn, which keeps the pelvis upright on the trunk's direction.
  The push-up's planted hand bypasses arm()'s clamps (read arm.hand/handQ), so no attachment uses the hand: the
  flexor-pronator line ends on the distal forearm.

  Lines stay outside the rib cage. Where a muscle wraps the ribs (serratus round the side wall, the lat over the
  posterior ribs and the inferior angle, pec minor and pec major on the front of the chest) the listed points
  include via-points, and attachments on the blade and the clavicle are kept ATTACH_CLEAR (1 mm) outside the ribs
  (the blade is a rigid plate on a curved cage); then every segment is checked against the rib ellipsoid and, where it would dip within CLEAR
  of the surface, it is split into short pieces lifted to CLEAR outside (the line follows the ribs round).

  State. upperMuscleState(p, US) -> [{ m, side, pts (world, via-points included), len, act (0..1), weak }], both
  sides (left first). U_REST: lengths in the standing, arms-at-the-sides pose (rib cage upright on Phase 1's
  standing pelvis, blade at rest, arms hanging along the blade, elbows straight, forearms neutral), keyed id + side
  ('lat1', 'lat-1'), as Phase 1's REST.

  Effort (Phase 1 style): act = demand (what this position and phase ask, with the pattern's loads) + a length term
  (passive tension: .8 * stiffness * the stretch past STRETCH_OK of the rest length, counted up to 30 %; stiffness
  STIFF, plus 3 * uLat for the lat and pec minor; and a little extra when working very short, under 85 %), clamped
  to [0, 1]. With k = 1 - uBlade:
    Pinned blades (k past PIN_ON): the rhomboids and middle trapezius are locked on, act >= .7 everywhere.
    The serratus and lower trapezius are the upward rotators / protractors the pinning switches off: weak (grey,
    act cut by k) when they should be working: overhead with the arm raised past RAISED deg, and the push-up while
    the blade wings (US.winging = k * (1 - phase) >= WING_GREY: the top of the rep, where the blade must protract;
    tied to the winging so scrubbing the phase greys and un-greys with what the drawing shows).
    Limited ER bar hold: the flexor-pronators and subscapularis rise with the inner-elbow load (it grows with the
    ER deficit and with pinning); the infraspinatus works more holding the end of the range.
    Tight lats overhead: the lat (and pec minor) read lengthened, and their effort rises with uLat and the stretch.
    Skull crusher (lying on the bench; its pelvis is US.plank's, laid on its back): the triceps work hardest at the
    bottom; pinky-side pressure raises the wrist flexors / pronators (they pull on the inner elbow); a wrist bent back
    past WRIST_GREY greys them (they are not holding the wrist stacked). A coaching model, not EMG.
*/
import { V, clamp } from '../core/math.js';
import { UA, thorax, scapula, clavicle, arm, ribDistance } from './skeleton.js';
import { solve as solveLower, DEFAULTS as LOWER_DEFAULTS, PRESETS as LOWER_PRESETS } from '../lower/model.js';
import { LUMBAR, LUMBAR_BASE } from './model.js';

const [RA, RB, RC] = UA.rib;
const SPINOUS = 0.12;      // spinous-process tips: this far behind the rib-cage centre (just behind the rib surface)
const CLEAR = 0.005;       // m: a wrapping line keeps at least this far outside the rib surface
const ATTACH_CLEAR = 0.001; // m: a blade / clavicle attachment is kept at least this far outside it
const PIECE = 0.012;       // m: wrapped segments are split into pieces this short
const PIN_ON = 0.35;       // k past this: pinned (rhomboids / middle trap locked on, serratus / lower trap weak)
const WING_GREY = 0.2;     // push-up: grey while the blade wings at least this much (winging = k * (1 - phase))
const WRIST_GREY = 15;     // deg: skull crusher wrist bent back past this, the wrist flexors read grey
const RAISED = 30;         // deg thoraco-humeral elevation past which overhead asks for upward rotation
const STRETCH_OK = 0.12;   // stretch past rest that costs no effort
const STIFF = 0.5;         // passive stiffness of a normal muscle (the lat and pec minor add 3 * uLat)
const UP = V(0, 1, 0);

// A rib-cage point `out` m outside the ellipsoid's back / front surface (along z) at (lat, y).
const depth = (lat, y) => RC * Math.sqrt(Math.max(0, 1 - (lat / RA) ** 2 - (y / RB) ** 2));
const onBack = (lat, y, out) => ['T', lat, y, -(depth(lat, y) + out)];
const onFront = (lat, y, out) => ['T', lat, y, depth(lat, y) + out];
const spinous = y => ['T', 0, y, -SPINOUS];

// The arm-length attachments read UA at access time (a getter per muscle), so a fitted body moves them.
const UH = () => UA.upperArm, UF = () => UA.forearm;
export const U_MUSCLES = [
  // Occiput / ligamentum nuchae -> over the base of the neck -> lateral third of the clavicle.
  { id: 'uTrap', name: 'Upper trapezius', r: 0.012, pts: [['T', 0.015, 0.31, -0.085], ['T', 0.07, 0.215, -0.06], ['C', 0.125, 0.012, -0.006]] },
  // Spinous processes C7-T3 -> the acromion's medial edge and the upper lip of the spine of the scapula.
  { id: 'mTrap', name: 'Middle trapezius', r: 0.012, pts: [spinous(0.16), ['S', 0.10, 0.03, -0.016]] },
  // Spinous processes T7-T12 -> the tubercle at the root of the spine of the scapula.
  { id: 'lTrap', name: 'Lower trapezius', r: 0.010, pts: [spinous(-0.04), ['S', 0.012, -0.004, -0.012]] },
  // Spinous processes C7-T5 -> the medial border, root of the spine to the inferior angle.
  { id: 'rhomb', name: 'Rhomboids', r: 0.012, pts: [spinous(0.11), ['S', 0.002, -0.06, -0.007]] },
  // Medial border (anterior lip, toward the inferior angle) -> round the side wall -> ribs 4-8 at the front.
  { id: 'serr', name: 'Serratus anterior', r: 0.012, pts: [['S', 0.006, -0.085, 0.002], ['T', RA + 0.012, -0.02, -0.01], onFront(0.12, -0.035, 0.004)] },
  // Coracoid -> ribs 3-5 at the front.
  { id: 'pecMin', name: 'Pec minor', r: 0.008, pts: [['S', 0.148, 0.015, 0.056], onFront(0.07, 0.06, 0.004)] },
  // Sternum -> over the front of the chest -> lateral lip of the bicipital groove.
  { id: 'pecMaj', name: 'Pec major', r: 0.018, pts: [onFront(0.015, 0.03, 0.006), onFront(0.09, 0.07, 0.012), ['H', 0.012, -0.07, 0.016]] },
  // Posterior iliac crest (and thoracolumbar fascia) -> over the lower posterior ribs -> over the inferior angle ->
  // the floor of the bicipital groove.
  { id: 'lat', name: 'Latissimus dorsi', r: 0.016, pts: [['Pv', 0.07, 0.13, -0.06], onBack(0.09, -0.15, 0.015), ['S', 0.02, -0.112, -0.012], ['H', 0.003, -0.06, 0.013]] },
  // Lateral third of the clavicle -> in front of the humeral head -> deltoid tuberosity.
  { id: 'dAnt', name: 'Front deltoid', r: 0.012, pts: [['C', 0.12, 0, 0.01], ['H', 0.012, -0.01, 0.03], ['H', 0.014, -0.11, 0.004]] },
  // Lateral edge of the acromion -> over the head -> deltoid tuberosity.
  { id: 'dMid', name: 'Side deltoid', r: 0.013, pts: [['S', 0.16, 0.035, -0.005], ['H', 0.033, -0.005, 0], ['H', 0.016, -0.11, 0]] },
  // Spine of the scapula (lateral half, lower lip) -> behind the head -> deltoid tuberosity.
  { id: 'dPost', name: 'Rear deltoid', r: 0.012, pts: [['S', 0.09, 0.018, -0.02], ['H', 0.012, -0.01, -0.03], ['H', 0.014, -0.11, -0.004]] },
  // The rotator cuff wraps the humeral head (centre ~S(.155, -.009, -.002)) over via-points fixed to the blade, so
  // turning the humerus winds it on or off: external rotation lengthens the subscapularis, shortens the infraspinatus.
  // Infraspinous fossa (back of the blade, with teres minor below it) -> behind the head -> greater tubercle,
  // posterior facets.
  { id: 'infra', name: 'Infraspinatus + teres minor', r: 0.012, pts: [['S', 0.06, -0.05, -0.02], ['S', 0.152, -0.004, -0.03], ['H', 0.02, -0.012, -0.012]] },
  // Subscapular fossa (front, costal side of the blade, lateral where the plate clears the ribs) -> in front of the
  // head -> lesser tubercle.
  { id: 'subscap', name: 'Subscapularis', r: 0.012, pts: [['S', 0.115, -0.04, 0.004], ['S', 0.15, -0.012, 0.028], ['H', -0.006, -0.014, 0.022]] },
  // Long head: supraglenoid tubercle -> bicipital groove -> front of the arm -> radial tuberosity.
  { id: 'biceps', name: 'Biceps', r: 0.010, get pts() { return [['S', 0.13, 0.012, 0.004], ['H', 0.006, -0.03, 0.022], ['H', 0, -(UH() - 0.05), 0.028], ['F', 0.008, -0.03, 0.012]]; } },
  // Long head: infraglenoid tubercle -> back of the arm -> olecranon.
  { id: 'triceps', name: 'Triceps', r: 0.012, get pts() { return [['S', 0.125, -0.035, 0], ['H', 0, -0.06, -0.026], ['H', 0, -(UH() - 0.05), -0.028], ['F', 0, 0.015, -0.022]]; } },
  // Medial epicondyle -> front-inner forearm -> distal forearm (wrist flexors, pronator teres).
  { id: 'flexPron', name: 'Wrist flexors / pronators', r: 0.009, get pts() { return [['H', -0.035, -(UH() - 0.006), 0.004], ['F', -0.016, -0.10, 0.016], ['F', -0.008, -(UF() - 0.02), 0.012]]; } },
];

// ---------- points ------------------------------------------------------------------------------------------------
const toT = (T, l) => l.clone().applyQuaternion(T.q).add(T.origin);
const fromT = (T, p) => p.clone().sub(T.origin).applyQuaternion(T.q.clone().invert());

// Bone frames for one side: point mappers by frame name.
function frames(US, s) {
  const { T } = US, side = s.side, a = s.arm, sc = s.scap;
  const loc = (lat, y, z) => V(lat * side, y, z);
  const pv = US.lower || US.plank;
  const cl = s.clav || clavicle(T, side, sc);
  const cx = cl.ac.clone().sub(cl.sc).normalize();
  const cy = UP.clone().applyQuaternion(T.q), cyo = cy.addScaledVector(cx, -cy.dot(cx)).normalize();
  const cz = cx.clone().cross(cyo).multiplyScalar(side);   // forward on both sides
  const wing = s.wingLift && s.wingDir ? s.wingDir.clone().multiplyScalar(s.wingLift) : null;
  return {
    T: (lat, y, z) => toT(T, loc(lat, y, z)),
    S: (lat, y, z) => {
      const p = loc(lat, y, z).applyQuaternion(sc.q).add(sc.medialTop);
      return wing ? p.addScaledVector(wing, clamp(1 - lat / 0.08, 0, 1)) : p;
    },
    C: (lat, y, z) => cl.sc.clone().addScaledVector(cx, lat).addScaledVector(cyo, y).addScaledVector(cz, z),
    H: (lat, y, z) => loc(lat, y, z).applyQuaternion(a.humerusQ).add(a.shoulder),
    F: (lat, y, z) => loc(lat, y, z).applyQuaternion(a.forearmQ).add(a.elbow),
    Pv: (lat, y, z) => loc(lat, y, z).applyQuaternion(pv.pelvisQ).add(pv.pelvis),
  };
}

// A point lifted to CLEAR outside the rib surface (along the outward normal from its radial projection), unless it
// is already that far out.
function lift(T, p, clear = CLEAR) {
  if (ribDistance(T, p) >= clear) return p;
  const l = fromT(T, p), k = Math.hypot(l.x / RA, l.y / RB, l.z / RC);
  const s = l.divideScalar(Math.max(k, 1e-9));
  const n = V(s.x / (RA * RA), s.y / (RB * RB), s.z / (RC * RC)).normalize();
  return toT(T, s.addScaledVector(n, clear));
}
// Split every segment that comes within CLEAR of the ribs into short pieces lifted outside them.
function wrapRibs(T, pts) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(2, Math.ceil(a.distanceTo(b) / PIECE));
    const inner = [];
    for (let j = 1; j < n; j++) inner.push(a.clone().lerp(b, j / n));
    if (inner.some(p => ribDistance(T, p) < CLEAR)) for (const p of inner) out.push(lift(T, p));
    out.push(b);
  }
  return out;
}

// The blade and the clavicle lie on the ribs, and the model's blade is a rigid plate on a curved cage: an attachment
// on either is kept ATTACH_CLEAR outside the rib surface. The medial border lies on the ribs, so an attachment on
// its costal lip (the serratus) sits on the border edge.
const ON_RIBS = new Set(['S', 'C']);
function musclePoints(m, US, s, F = frames(US, s)) {
  return wrapRibs(US.T, m.pts.map(([fr, lat, y, z]) => (ON_RIBS.has(fr) ? lift(US.T, F[fr](lat, y, z), ATTACH_CLEAR) : F[fr](lat, y, z))));
}
const polyLen = pts => pts.slice(1).reduce((sum, p, i) => sum + p.distanceTo(pts[i]), 0);

// ---------- rest lengths --------------------------------------------------------------------------------------------
// Standing, arms at the sides: rib cage upright on Phase 1's standing pelvis, blades at rest, arms hanging.
function restPose() {
  const lower = solveLower({ ...LOWER_DEFAULTS, ...LOWER_PRESETS['Ideal'], exercise: 'Squat', depth: 0 });
  const lumbarBase = LUMBAR_BASE.clone().applyQuaternion(lower.pelvisQ).add(lower.pelvis);
  const T = thorax(lumbarBase.clone().add(UP.clone().multiplyScalar(LUMBAR)), UP.clone(), 0);
  const sides = [1, -1].map(side => {
    const scap = scapula(T, side, {});
    return { side, scap, clav: clavicle(T, side, scap), arm: arm(scap.glenoid, scap.q, side, {}) };
  });
  return { T, sides, lower };
}
const restLengths = () => { const rp = restPose(); return rp.sides.flatMap(s => U_MUSCLES.map(m => [m.id + s.side, polyLen(musclePoints(m, rp, s))])); };
export const U_REST = new Map(restLengths());
// Re-measure the standing pose after a fit (core/fit.js; the lower body's refresh runs first). Same Map, same references.
export function refreshUpperRest() { const e = restLengths(); U_REST.clear(); for (const [k, v] of e) U_REST.set(k, v); }

// ---------- effort --------------------------------------------------------------------------------------------------
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// What each position asks of each muscle (before the length term), for one side.
function demand(US, s, p) {
  const k = 1 - clamp(p.uBlade, 0, 1), uLat = clamp(p.uLat, 0, 1), phase = US.phase;
  const L = US.loads, A = US.angles, D = A.erDeficit || 0;
  const elev = s.arm.thElevation, upRot = s.blade.upRot;
  if (US.position === 'Bar hold') {
    const ie = L.innerElbow;
    return {
      uTrap: 0.15 + 0.10 * (1 - k), mTrap: 0.30, lTrap: 0.25 + 0.15 * k, rhomb: 0.25,
      serr: 0.15 * (1 - k) + 0.05, pecMin: 0.10, pecMaj: 0.12, lat: 0.30 + 0.10 * k,
      dAnt: 0.10, dMid: 0.22, dPost: 0.30 + 0.20 * k,
      infra: 0.30 + 0.30 * clamp(D / 40, 0, 1) + 0.10 * k,
      subscap: 0.05 + 1.2 * ie,
      biceps: 0.15, triceps: 0.10,
      flexPron: 0.02 + 1.5 * ie + 0.5 * L.wrist,
    };
  }
  if (US.position === 'Overhead') {
    const e = clamp(elev / 150, 0, 1), rot = clamp(upRot / 60, 0, 1);
    return {
      uTrap: 0.10 + 0.50 * e, mTrap: 0.12 + 0.20 * e, lTrap: 0.10 + 0.70 * rot * (1 - k), rhomb: 0.10 + 0.05 * e,
      serr: 0.10 + 0.75 * rot * (1 - k), pecMin: 0.08 + 0.30 * uLat * phase, pecMaj: 0.08,
      lat: 0.08 + 0.55 * uLat * phase,
      dAnt: 0.12 + 0.60 * clamp(elev / 120, 0, 1), dMid: 0.10 + 0.40 * e, dPost: 0.10,
      infra: 0.12 + 0.35 * e + 0.30 * clamp(D / 30, 0, 1), subscap: 0.10 + 0.25 * e + 0.15 * uLat * phase,
      biceps: 0.08, triceps: 0.06 + 0.25 * e, flexPron: 0.08,
    };
  }
  if (US.position === 'Skull crusher') {
    // The triceps lower and lift the weight, hardest stretched at the bottom; the lats and rear deltoid hold the upper
    // arm from tipping back toward the head. Pinky-side pressure: the wrist flexors / pronators (on the inner elbow)
    // fight the hand tipping toward the little finger. A wrist bent back is a wrist they have let go (grey, see
    // underWorking).
    const pinky = A.pinky || 0;
    return {
      uTrap: 0.08, mTrap: 0.12, lTrap: 0.10, rhomb: 0.15, serr: 0.15, pecMin: 0.08, pecMaj: 0.12,
      lat: 0.20 + 0.20 * phase, dAnt: 0.15, dMid: 0.08, dPost: 0.15 + 0.10 * phase,
      infra: 0.15, subscap: 0.12, biceps: 0.05, triceps: 0.35 + 0.45 * phase,
      flexPron: 0.15 + 0.10 * phase + 0.50 * pinky * (0.4 + 0.6 * phase),
    };
  }
  // Push-up: chest, front deltoid and triceps grow with depth; the serratus holds the protracted top.
  const flare = clamp(p.uFlare, 15, 90), top = 1 - phase;
  return {
    uTrap: 0.10, mTrap: 0.12 + 0.30 * phase, lTrap: (0.25 + 0.20 * top) * (1 - k), rhomb: 0.12 + 0.30 * phase,
    serr: (0.40 + 0.40 * top) * (1 - k), pecMin: 0.15 + 0.20 * phase, pecMaj: 0.30 + 0.45 * phase,
    lat: 0.15,
    dAnt: 0.20 + 0.40 * phase + 0.8 * Math.max(0, L.frontShoulder - 0.2), dMid: 0.10 + 0.25 * phase * (flare / 90),
    dPost: 0.10,
    infra: 0.15 + 0.15 * phase + 0.004 * Math.max(0, flare - 45) * phase, subscap: 0.18 + 0.20 * phase + 0.25 * (s.headDrift || 0) / 0.008,
    biceps: 0.08 + 0.10 * phase, triceps: 0.30 + 0.50 * phase, flexPron: 0.10 + 0.40 * L.wrist,
  };
}

// Is this muscle switched off where the position needs it (grey)?
function underWorking(US, s, k, id) {
  // Skull crusher: a wrist bent back is one the wrist flexors are not holding stacked (the blades are not its story).
  if (US.position === 'Skull crusher') return id === 'flexPron' && US.angles.wristExt > WRIST_GREY;
  if (k <= PIN_ON || (id !== 'serr' && id !== 'lTrap')) return false;
  if (US.position === 'Overhead') return s.arm.thElevation > RAISED;
  if (US.position === 'Push-up') return US.winging >= WING_GREY;
  return false;
}

export function upperMuscleState(p, US) {
  const k = 1 - clamp(p.uBlade, 0, 1), uLat = clamp(p.uLat, 0, 1);
  const pin = smooth(PIN_ON - 0.2, PIN_ON, k);   // 1 from PIN_ON on
  const out = [];
  for (const s of US.sides) {
    const F = frames(US, s), d = demand(US, s, p);
    for (const m of U_MUSCLES) {
      const pts = musclePoints(m, US, s, F), len = polyLen(pts), r = len / U_REST.get(m.id + s.side);
      const stiff = STIFF + (m.id === 'lat' || m.id === 'pecMin' ? 3 * uLat : 0);
      let act = d[m.id] + 0.8 * stiff * clamp(r - 1 - STRETCH_OK, 0, 0.3) + 0.3 * Math.max(0, 0.85 - r);
      if (m.id === 'rhomb' || m.id === 'mTrap') act += pin * Math.max(0, 0.7 + 0.25 * (k - PIN_ON) - act);
      const weak = underWorking(US, s, k, m.id);
      out.push({ m, side: s.side, pts, len, act: clamp(act, 0, 1), weak });
    }
  }
  return out;
}
