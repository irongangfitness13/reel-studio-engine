// Anatomy Studio lower body (phase 1): parameters, pose model and muscles. Moved unchanged from the inline script.
// Pure: imports only 'three' and core/math.js, so Node can load it for tests.
/*
  A teaching model, not measured data: proportions follow standard anthropometry (segment lengths as a
  fraction of height), the knee is placed by two-bone IK between a hip and an ankle that sits on the foot
  (pressure under the big-toe ball and inside heel, the coach's model), the pelvis balances the centre of mass
  over the centre of foot pressure, and loads are read from where the ground-reaction-force line passes each
  joint (quasi-static: GRF from the centre of pressure toward the centre of mass). Muscles are lines of pull between attachment points on the bones.
  World axes: +x = the subject's LEFT, +y = up, +z = forward (anterior). Metres.
  Two drivers (the coach's cave starts at the pelvis): `pelvisTilt` (deg, + forward) tips the pelvis forward on top of
  the rep's own tilt, adding to the hidden `antTilt` the Upper bar hold uses; `femurBias` (deg turned out, stance legs
  only) is a thigh that starts turned out. The spec says the bias "adds to the rep's own swing", but that swing is the
  angle that places the knee against its target, so adding the bias there would push the knee out and undo the cave.
  The knee stays where the target put it and the bias is the femur's turn about its own long axis (standing, the hip
  to ankle line): the kneecap and the muscle attachments turn out. `femurRot` stays the swing read; `l.femurBias`
  carries the bias. Both at 0 give the figure as before, to the digit.
*/
import * as THREE from 'three';
import { V, clamp, DEG, rotY, orth, HEIGHT } from '../core/math.js';
import { externalForce, combinedCom } from '../core/force.js';
import { GOBLET_REFERENCE } from './reference.js';
import { curveAt, D_MAX } from './curves.js';

// Segment lengths: live `let` bindings so core/fit.js can fit the body to a client (setLowerLengths); defaults are the standard body.
export let L1 = 0.245 * HEIGHT, L2 = 0.246 * HEIGHT, ANKLE_H = 0.039 * HEIGHT, HIP_HALF = 0.085;
export function setLowerLengths(v) {
  ({ L1, L2, ANKLE_H, HIP_HALF } = v);
  refreshLowerRest();   // NEUTRAL / REST were measured on the old lengths
}
// Builder's numbers for the 1.10 foot model: pronation up to PR_CONTROLLED is the controlled kind (knee stays over the
// big toe); LEAN_BLOCKED (deg at full depth) is the extra trunk lean when the knees are shoved out and the ankle is
// blocked; GMED_PULL (m at full weakness) is how far weak hip abductors let the knee drift in, two feet / one (on two
// feet the other leg shares the job, so the drift is milder); REF_* is, by depth, where an Ideal knee (over the big toe)
// sits outside the ground-force line (m, default stance and toe-out; set a few mm under it so Ideal reads no inner-knee
// stress through the whole rep), two feet / one, interpolated linearly between the listed depths.
// Single-leg stance (1.11, the Week 6 row): SHIFT_MAX (m) is how far a full 'hip shifts out' slides the pelvis out
// sideways past its balanced place; DROP_STANCE (deg) the pelvis drop on the free side at a full 'other hip drops';
// STANCE_BEND the squat depth the stance's tilt and lean tables read (nearly standing); STANCE_SPAN (m) the standing
// hip-to-ankle distance (the pelvis height follows it, so the standing knee stays soft, ~10 deg, wherever the hip
// sits across the foot); ADD_REF (deg) the stance-hip adduction an Ideal stance stays
// under, and ADD_SPAN the degrees past it that read as a full outer-hip compression load.
export const STANCE = 'Single-leg stance';
export const EXERCISES = ['Squat', 'Single-leg squat', STANCE];
const SHIFT_MAX = 0.06, DROP_STANCE = 10, STANCE_BEND = 0.03, ADD_REF = 12.5, ADD_SPAN = 6;
// Standing hip-to-ankle span of the stance leg: 0.869 m on the standard body, scaling with the fitted leg.
const stanceSpan = () => (L1 + L2) * (0.869 / (0.245 + 0.246) / 1.78);
const PR_CONTROLLED = 0.3, LEAN_BLOCKED = 30, VARUS_MARGIN = 0.015, GMED_PULL_TWO = 0.025, GMED_PULL_SINGLE = 0.05;
const REF_TWO = [[0, 0], [0.1, 0.018], [0.3, 0.033], [0.65, 0.045], [1, 0.048]];
const REF_SINGLE = [[0, -0.02], [0.1, 0], [0.3, 0.016], [0.65, 0.028], [1, 0.025]];
const lerpTable = (t, x) => {
  if (x <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (x <= t[i][0]) return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * (x - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
  return t[t.length - 1][1];
};

// ---------- parameters -------------------------------------------------------------------------------
// The coach's model (1.10): pressure under the big-toe ball and inside heel, the big toe itself relaxed, just enough
// little-toe side to stop the foot collapsing; at the bottom the foot pronates (controlled, about 0.3) and the thigh
// turns in, with the knee tracking over the big toe. `knee` is the knee against the big-toe line (-1 inside .. +1
// outside); pronation alone is not a fault: past the controlled amount it pulls the knee inside the line (the cave).
// Since 1.11 every pattern also sets the two stance sliders (hipShift, hipDrop: 0 for the squat patterns, which they
// never touch: they act only in Single-leg stance), so picking a pattern always resets them.
// Knees caving, built from the coach's chain: the pelvis tips forward and the thigh starts turned out, then the knee
// drops inside the big-toe line as the foot rolls. `cave` (0..1) is how far along that chain the rep goes; each row
// holds the slider values the pattern sets at that amount (exact at a row, linear between). The coach tunes these on
// the phone. One row per line, plain numbers only: the engine's copy is checked against these lines.
export const CAVE_ROWS = [
  [0, { knee: 0, pronation: 0.3, gluteMed: 0, heel: 0.42, big: 0.42, little: 0.16 }],
  [0.3, { knee: -0.2, pronation: 0.05, gluteMed: 0.3, heel: 0.30, big: 0.25, little: 0.45 }],
  [0.7, { knee: -0.4, pronation: 0.35, gluteMed: 0.5, heel: 0.28, big: 0.40, little: 0.32 }],
  [1.0, { knee: -0.5, pronation: 0.9, gluteMed: 0.6, heel: 0.25, big: 0.55, little: 0.10 }],
];
// The six foot and knee sliders for a cave amount (clamped to 0..1).
export function caveSliders(cave) {
  const c = clamp(+cave || 0, 0, 1);
  const exact = CAVE_ROWS.find(([k]) => k === c);
  if (exact) return { ...exact[1] };
  const i = CAVE_ROWS.findIndex(([k]) => k > c), [k0, a] = CAVE_ROWS[i - 1], [k1, b] = CAVE_ROWS[i], t = (c - k0) / (k1 - k0);
  return Object.fromEntries(Object.keys(a).map(k => [k, a[k] + (b[k] - a[k]) * t]));
}
// Set a pattern's cave amount (clamped to 0..1) and the sliders it drives.
export function applyCave(P, cave) {
  const c = clamp(+cave || 0, 0, 1);
  P.cave = c;
  return Object.assign(P, caveSliders(c));
}

// One preset per line, written as 'Name': { key: 0.3, ... } with plain number literals (no .3, no expressions, no
// line breaks inside the braces): tests/body/test_cards.py parses these lines by regex to check the engine's copy.
export const PRESETS = {
  'Ideal':              { pronation: 0.3, gluteMed: 0,   knee: 0,    heel: 0.42, big: 0.42, little: 0.16, lean: 0, hipShift: 0,   hipDrop: 0,   pelvisTilt: 0,  femurBias: 0,  cave: 0 },
  // The cave 0.7 row (caveSliders(0.7)) on a pelvis tipped 12 deg forward and a thigh starting 15 deg turned out.
  'Knees caving':       { pronation: 0.35, gluteMed: 0.5, knee: -0.4, heel: 0.28, big: 0.40, little: 0.32, lean: 0, hipShift: 0, hipDrop: 0,   pelvisTilt: 12, femurBias: 15, cave: 0.7 },
  'Knees shoved out':   { pronation: 0,   gluteMed: 0,   knee: 0.8,  heel: 0.45, big: 0.30, little: 0.25, lean: 0, hipShift: 0,   hipDrop: 0,   pelvisTilt: 0,  femurBias: 0,  cave: 0 },
  'Weight on the toes': { pronation: 0.2, gluteMed: 0,   knee: 0.1,  heel: 0.08, big: 0.55, little: 0.37, lean: -6, hipShift: 0,  hipDrop: 0,   pelvisTilt: 0,  femurBias: 0,  cave: 0 },
  'Weak glute medius':  { pronation: 0.2, gluteMed: 0.9, knee: 0,    heel: 0.40, big: 0.40, little: 0.20, lean: 0, hipShift: 0,   hipDrop: 0,   pelvisTilt: 0,  femurBias: 0,  cave: 0 },
  // Single-leg stance only (the Week 6 row: "if your hip shifts out or the other side drops"). Hip shifts out: the
  // pelvis slides out over the standing foot, the trunk leans the other way to stay balanced and the weight rolls to
  // the outside of the foot. Other hip drops: the pelvis drops on the free side.
  'Hip shifts out':     { pronation: 0,   gluteMed: 0,   knee: 0,    heel: 0.36, big: 0.24, little: 0.40, lean: 0, hipShift: 0.9, hipDrop: 0,   pelvisTilt: 0,  femurBias: 0,  cave: 0 },
  'Other hip drops':    { pronation: 0.3, gluteMed: 0,   knee: 0,    heel: 0.40, big: 0.40, little: 0.20, lean: 0, hipShift: 0,   hipDrop: 0.9, pelvisTilt: 0,  femurBias: 0,  cave: 0 },
};
// The patterns each movement offers (the squat patterns stay as they were; the stance offers its own three).
const SQUAT_PATTERNS = ['Ideal', 'Knees caving', 'Knees shoved out', 'Weight on the toes', 'Weak glute medius'];
export const PRESET_EXERCISES = Object.fromEntries(Object.keys(PRESETS).map(n => [n,
  n === 'Ideal' ? EXERCISES : SQUAT_PATTERNS.includes(n) ? ['Squat', 'Single-leg squat'] : [STANCE]]));
export const presetsFor = exercise => Object.keys(PRESETS).filter(n => PRESET_EXERCISES[n].includes(exercise));
// The 1.9 patterns an old link may name, with their 1.9 values, and the pattern each now opens (applyAliases).
export const LEGACY_PRESETS = {
  'Ideal (tripod foot)':  { pronation: 0,   gluteMed: 0,   knee: 0.15, heel: 0.40, big: 0.35, little: 0.25, lean: 0 },
  'Foot collapse':        { pronation: 0.9, gluteMed: 0.2, knee: 0,    heel: 0.35, big: 0.50, little: 0.15, lean: 0 },
  'Knees out (overdone)': { pronation: 0,   gluteMed: 0,   knee: 1.0,  heel: 0.35, big: 0.15, little: 0.50, lean: 0 },
};
export const PRESET_ALIASES = { 'Ideal (tripod foot)': 'Ideal', 'Foot collapse': 'Knees caving', 'Knees out (overdone)': 'Knees shoved out' };

// An old pattern name in a link (preset or compareTo) becomes the new one. For the preset: if the link's sliders
// still equal the old pattern's 1.9 values, the link meant that pattern, so the new pattern's values are applied; if
// any was moved, the stored sliders are kept and only the name changes. Runs before loadState's unknown-name fallback.
// `link` is the hash as parsed (before defaults were merged in): a slider the link does not carry counts as untouched.
export function applyAliases(P, link = P) {
  const from = P.preset;
  if (Object.hasOwn(PRESET_ALIASES, from)) {
    const to = PRESET_ALIASES[from], was = LEGACY_PRESETS[from];
    if (Object.keys(was).every(k => !Object.hasOwn(link, k) || link[k] === was[k])) Object.assign(P, PRESETS[to]);
    P.preset = to;
  }
  if (Object.hasOwn(PRESET_ALIASES, P.compareTo)) P.compareTo = PRESET_ALIASES[P.compareTo];
  return P;
}

// Lower-only defaults; the keys every region shares (playing, repSeconds, colorBy, compare, bones, muscles, ghost,
// loads, ground, export*) live in core/state.js SHARED_DEFAULTS.
export const DEFAULTS = { exercise: 'Squat', depth: 0.65, stance: 0.12, toeOut: 15, pelvisTilt: 0, femurBias: 0, cave: 0, preset: 'Ideal',
  ...PRESETS['Ideal'], compareTo: 'Ideal',
  pressure: true, force: true, toeLine: true, cutaway: false };

// ---------- the coach's reference ---------------------------------------------------------------------
// When the coach has filmed his own goblet squat, the Squat follows his curves over depth (hip drop, trunk lean, shin
// angle, knee across the foot) in place of the built-in formulas, and depth 1.0 means his bottom. `p.reference`
// overrides (null turns it off); otherwise the shipped GOBLET_REFERENCE applies to the Squat only. The single-leg
// exercises never read it.
export function referenceFor(p) {
  if (p.reference !== undefined) return p.reference;
  return p.exercise === 'Squat' ? GOBLET_REFERENCE : null;
}
// The Ideal's bottom as a depth: the coach's own bottom (1) with a reference, the built-in figure's 0.85 without.
// A function so it reads the module's reference live.
export const idealDepth = () => (GOBLET_REFERENCE ? 1 : 0.85);
// The one line the Studio readouts show to say which Ideal is drawn. The date is read at call time.
export function idealSourceValue() {
  return GOBLET_REFERENCE ? `coach reference, ${GOBLET_REFERENCE.made}` : 'built-in figure';
}
export const idealSourceLine = () => `Ideal: ${idealSourceValue()}`;

// The pelvis's front-to-back place that puts the shin at the coach's angle as a side camera sees it (atan2 of the
// shin's forward and upward rise). The knee is planned in the foot's own frame, as the knee solve places it: `target`
// across the foot (along s.lat), a reach `f` along the toes (s.fwd) and a rise `dy`, with the shin L2 long. The toe-out
// turns both foot directions off world z, so the reach is solved so that the world forward rise over `dy` is
// tan(shin). The root is signed: a shin leaning back of vertical (a standing coach can read a degree or two behind
// the ankle) puts the knee behind it, not mirrored in front. The pelvis then sits a thigh's length back from that
// knee, at the height `hipY`, its hip HIP_HALF out. `clamped` says the plan could not be met exactly: a knee target
// wider than the shin, no root, a reach longer than the shin, or a hip the thigh cannot reach (that last one leaves
// the pelvis straight over the knee).
function pelvisZFromShin(hipY, side, target, shin) {
  const T = Math.tan(shin), c = side.fwd.z, sl = side.lat.z, R2raw = L2 * L2 - target * target, R2 = Math.max(0, R2raw);
  // (f c + target sl)^2 = T^2 (R2 - f^2); the world forward rise f c + target sl takes the shin's sign, so the larger
  // root for a forward shin and the smaller for a backward one (one double root at 0)
  const a = c * c + T * T, b = c * target * sl, q = target * target * sl * sl - T * T * R2, disc = b * b - a * q;
  const f = (-b + (T < 0 ? -1 : 1) * Math.sqrt(Math.max(0, disc))) / a, rise2 = R2 - f * f;
  const clamped = R2raw < 0 || disc < -1e-12 || rise2 < 0;   // -1e-12: a vertical shin's double root rounds
  const knee = side.ankle.clone().add(V(0, Math.sqrt(Math.max(0, rise2)), 0))
    .add(side.fwd.clone().multiplyScalar(f)).add(side.lat.clone().multiplyScalar(target));
  const dx = side.ls * HIP_HALF - knee.x, dy = hipY - knee.y, reach = L1 * L1 - dx * dx - dy * dy;
  if (reach > 0) return { z: knee.z - Math.sqrt(reach), clamped };
  return { z: knee.z, clamped: true };
}

// ---------- the pose model ---------------------------------------------------------------------------
export function ik(hip, ankle, pole) {
  const span = ankle.clone().sub(hip);
  const d = clamp(span.length(), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-4);
  const axis = span.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const p = orth(pole, axis);
  return { knee: hip.clone().add(axis.clone().multiplyScalar(a)).add(p.multiplyScalar(h)),
           ankle: hip.clone().add(axis.clone().multiplyScalar(d)) };
}

// Foot-frame points: [lat, y, z] where lat > 0 = lateral (multiplied by the side sign). The heel point is the inside
// heel; the big-toe line runs forward through the big-toe ball to the big toe's tip.
export const FOOT_PTS = { heel: [-0.008, 0, -0.045], big: [-0.033, 0, 0.152], little: [0.036, 0, 0.13], arch: [-0.024, 0, 0.055],
                   bigToeTip: [-0.033, 0, 0.205] };

export function pressureWeights(p) {
  let wH = p.heel, wB = p.big, wL = p.little, wA = 0;
  wB += 0.35 * p.pronation; wL = Math.max(0.02, wL - 0.25 * p.pronation); wA += 0.40 * p.pronation;
  const over = Math.max(0, p.knee - 0.4);                 // shoving the knees out rolls the foot onto its outside
  wL += 0.5 * over; wB = Math.max(0.02, wB - 0.5 * over);
  const s = wH + wB + wL + wA;
  return { heel: wH / s, big: wB / s, little: wL / s, arch: wA / s };
}

export function solve(p) {
  // Single-leg stance (1.11): standing tall on the left leg (a soft knee, STANCE_BEND); the Depth slider lifts the free
  // foot (0 just off the floor .. 1 knee up). Everything new is gated on it, so the squats solve exactly as in 1.10.
  const stanceEx = p.exercise === STANCE;
  const single = p.exercise === 'Single-leg squat' || stanceEx;
  // The coach's reference (two-foot Squat only). With it, depth may run past his bottom and stops at D_MAX.
  const coachRef = single ? null : referenceFor(p);
  const d = stanceEx ? STANCE_BEND : coachRef ? Math.min(p.depth, D_MAX) : p.depth, pr = p.pronation, g = p.gluteMed, k = p.knee;
  const lift = stanceEx ? clamp(p.depth, 0, 1) : 0;
  const shift = stanceEx ? clamp(p.hipShift || 0, 0, 1) : 0, hd = stanceEx ? clamp(p.hipDrop || 0, 0, 1) : 0;
  // Knees shoved out (knee well outside the big-toe line): the femur turns out, the glutes shorten and the ankle can't
  // dorsiflex, so the shins stay upright and the hips go back with more trunk lean.
  const kOut = Math.max(0, k - 0.3) / 0.7;
  const w = pressureWeights(p);
  const S = { single, w, sides: [] };
  for (const ls of [1, -1]) {
    const stance = ls === 1 || !single;
    const footPos = V(ls * p.stance, 0, 0);
    const footQ = rotY(ls * p.toeOut * DEG);
    const toWorld = (pt, pr2 = 0) => V(pt[0] * ls, pt[1], pt[2]).applyQuaternion(footQ).add(footPos);
    let cop = V();
    for (const key of ['heel', 'big', 'little', 'arch']) cop.add(toWorld(FOOT_PTS[key]).multiplyScalar(w[key]));
    const ankle = toWorld([-0.012 * pr, ANKLE_H - 0.008 * pr, 0]);
    S.sides.push({ ls, stance, footPos, footQ, toWorld, cop, ankle,
                   fwd: V(0, 0, 1).applyQuaternion(footQ), lat: V(ls, 0, 0).applyQuaternion(footQ) });
  }
  const stanceSides = S.sides.filter(s => s.stance);
  const copT = stanceSides.reduce((a, s) => a.add(s.cop.clone()), V()).multiplyScalar(1 / stanceSides.length);

  // pelvis: height from depth, tilt with depth, drop on the swing side when the hip abductors can't hold it
  let hipY = ANKLE_H + L1 + L2 - 0.012 - d * 0.47 - (single ? 0.02 : 0);
  const tilt = 10 * d * DEG + ((p.antTilt || 0) + (p.pelvisTilt || 0)) * DEG, drop = single ? (stanceEx ? 9 * g + DROP_STANCE * hd : 9 * g) * DEG : 0;
  const pelvisQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, 0, drop, 'ZXY'));
  let lean = stanceEx ? (2 + p.lean) * DEG : (8 + 38 * d + p.lean + LEAN_BLOCKED * kOut * d) * DEG;
  // With the reference the hip drop and the trunk lean come from the coach's curves (a fraction of the leg, degrees);
  // the patterns still add their lean on top.
  if (coachRef) {
    hipY = ANKLE_H + L1 + L2 - 0.012 - curveAt(coachRef.curves.hip_drop, d) * (L1 + L2);
    lean = (curveAt(coachRef.curves.trunk_lean_deg, d) + p.lean + LEAN_BLOCKED * kOut * d) * DEG;
  }
  // phi: the trunk's lean toward the free side (stance only; it balances a hip shifted out)
  const dirOf = phi => stanceEx ? V(-Math.sin(phi), Math.cos(phi) * Math.cos(lean), Math.cos(phi) * Math.sin(lean))
    : V(0, Math.cos(lean), Math.sin(lean));
  let phi = 0, trunkDir = dirOf(0);
  const pelvis = V(single ? copT.x : 0, hipY, copT.z - 0.12 * d);

  // where the knee sits across the foot (from the ankle): over the big-toe line, moved by the knee slider
  // (- inside .. + outside), pulled inside by pronation past the controlled amount (bottom up) and by hip
  // abductors that can't hold the thigh (top down); with the reference, out by the coach's own knee line
  const toeLine = (FOOT_PTS.bigToeTip[0] + 0.012 * pr);                    // the big-toe line, from the ankle
  let target = toeLine + (k >= 0 ? 0.07 : 0.05) * k - 0.06 * Math.max(0, pr - PR_CONTROLLED)
    - (single ? GMED_PULL_SINGLE : GMED_PULL_TWO) * g;
  if (coachRef) target += curveAt(coachRef.curves.knee_line, d) * (L1 + L2) / 0.491;

  let legs;
  const place = () => {
    if (stanceEx) {                                    // stance: pelvis height so the standing leg spans stanceSpan()
      const st = S.sides[0], off = V(st.ls * HIP_HALF, 0, 0).applyQuaternion(pelvisQ);
      const dx = pelvis.x + off.x - st.ankle.x, dz = pelvis.z + off.z - st.ankle.z;
      pelvis.y = st.ankle.y - off.y + Math.sqrt(Math.max(0.5, stanceSpan() ** 2 - dx * dx - dz * dz));
    }
    legs = S.sides.map(s => {
      const hip = V(s.ls * HIP_HALF, 0, 0).applyQuaternion(pelvisQ).add(pelvis);
      let ankleT = s.ankle, pole, femurRot = 0;
      if (s.stance) {
        // the knee against `target` (across the foot, above)
        const poleAt = sig => s.fwd.clone().multiplyScalar(Math.cos(sig)).add(s.lat.clone().multiplyScalar(Math.sin(sig)));
        const swingTo = t => {                                                  // bisection on the swing angle
          let lo = -70 * DEG, hi = 70 * DEG;
          for (let i = 0; i < 30; i++) {
            const mid = (lo + hi) / 2;
            const kn = ik(hip, s.ankle, poleAt(mid)).knee;
            if (kn.clone().sub(s.ankle).dot(s.lat) < t) lo = mid; else hi = mid;
          }
          return (lo + hi) / 2;
        };
        const swing = swingTo(target);
        pole = poleAt(swing);
        // femur rotation against the foot: how far the thigh has turned about the hip-ankle line from where it would
        // put the knee over the 2nd toe (the ankle), + = turned in (internal), - = turned out
        femurRot = -(swing - swingTo(0)) / DEG;
      } else if (stanceEx) {                                                    // the free leg, lifted by Depth
        ankleT = hip.clone().add(V(-0.01 * s.ls, -(0.80 - 0.30 * lift), 0.04 + 0.22 * lift));
        pole = V(0, 0.2, 1);
      } else {                                                                  // the free leg, held forward
        ankleT = hip.clone().add(V(-0.02 * s.ls, -0.60, 0.30));
        pole = V(0, 0.2, 1);
      }
      const r = ik(hip, ankleT, pole);
      return { ...s, hip, knee: r.knee, ankle: s.stance ? s.ankle : r.ankle, pole, femurRot };
    });
    // centre of mass: trunk + head + arms (~62 %) above the pelvis, legs (~38 %) at the thighs and shanks
    const trunkCom = pelvis.clone().add(trunkDir.clone().multiplyScalar(0.30)).add(V(0, 0, 0.05 * d));
    const legCom = legs.reduce((a, l) => a.add(l.hip.clone().add(l.knee).multiplyScalar(0.25))
                                    .add(l.knee.clone().add(l.ankle).multiplyScalar(0.15)), V())
                       .multiplyScalar(1 / legs.length / 0.8);
    const com = trunkCom.multiplyScalar(0.62).add(legCom.multiplyScalar(0.38));
    S.com = com;
    // a held load: its point rides the trunk (from the lumbar base `pelvis`), so it moves as the balance iterates; the
    // ground force passes through the combined centre of mass (== `com` for frac 0; no load: S.comTotal is not set)
    const ex = p.external;
    if (!ex) return com;
    const fwdT = orth(V(0, 0, 1), trunkDir);                                    // trunk-perpendicular, sagittal, toward the toes
    const point = pelvis.clone().add(trunkDir.clone().multiplyScalar(ex.alongTrunk)).add(fwdT.multiplyScalar(ex.forward));
    S.external = { point, frac: ex.frac };
    S.comTotal = combinedCom(com, [externalForce({ point, frac: ex.frac })]);
    return S.comTotal;
  };
  if (coachRef) {
    // The coach's shin angle fixes the pelvis front to back (no balance loop: his curves already balance).
    const at = pelvisZFromShin(hipY, S.sides[0], target, curveAt(coachRef.curves.shin_deg, d) * DEG);
    pelvis.z = at.z;
    S.reference = true; S.refClamped = at.clamped;
    place();
  } else {
    for (let it = 0; it < 6; it++) {
      const com = place();
      pelvis.z += (copT.z - com.z) * 0.9;
      if (single) pelvis.x += (copT.x - com.x) * 0.9;
    }
  }
  // Hip shifts out (stance): the pelvis slides out over the standing foot (+x, the left leg) and the trunk leans toward
  // the free side until the centre of mass is back over the foot.
  if (shift > 0) {
    pelvis.x += SHIFT_MAX * shift;
    for (let it = 0; it < 10; it++) {
      const com = place();
      phi += Math.asin(clamp((com.x - copT.x) / (0.62 * 0.30), -0.5, 0.5)) * 0.9;
      trunkDir = dirOf(phi);
    }
    place();
  }
  S.pelvis = pelvis; S.pelvisQ = pelvisQ; S.trunkDir = trunkDir; S.legs = legs;

  // segment frames (x = subject's left, y = along the bone, z = forward)
  for (const l of legs) {
    const yF = l.hip.clone().sub(l.knee).normalize();
    const zF = orth(l.pole, yF);
    // femurBias: a standing leg's thigh turned out about its own axis (the knee stays put; lateral is +x * ls)
    const bias = l.stance ? (p.femurBias || 0) : 0;
    if (bias) zF.applyAxisAngle(yF, l.ls * bias * DEG);
    l.femurBias = bias;
    l.femurQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(yF.clone().cross(zF), yF, zF));
    const yT = l.knee.clone().sub(l.ankle).normalize();
    const tibIR = l.stance ? (10 * pr + 7 * g) * DEG : 0;                        // tibia turns in with collapse
    const fwdT = l.fwd.clone().applyAxisAngle(yT, -l.ls * tibIR);
    const zT = orth(l.stance ? fwdT : l.pole, yT);
    l.tibiaQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(yT.clone().cross(zT), yT, zT));
    l.patella = l.knee.clone().add(zF.clone().add(zT).normalize().multiplyScalar(0.048)).add(yF.clone().multiplyScalar(0.012));
    l.zF = zF; l.zT = zT;
  }

  // ---- forces: the ground reaction force runs from each foot's centre of pressure toward the centre of mass
  const share = single ? 1 : 0.5;
  for (const l of legs) {
    l.loads = { quad: 0, hipExt: 0, hipAbd: 0, valgus: 0, varus: 0, ankle: 0 };
    if (!l.stance) continue;
    // Quasi-static: the total force passes through the centre of mass. Each foot's own force keeps the
    // front-to-back lean toward it, but on two feet only a little of the inward tilt (the feet share it).
    const toCom = (S.comTotal || S.com).clone().sub(l.cop);
    if (!single) toCom.x *= 0.25;
    const dir = toCom.normalize();
    l.grfDir = dir; l.grf = share;
    const lineAt = y => l.cop.clone().add(dir.clone().multiplyScalar((y - l.cop.y) / dir.y));
    const fwd = l.fwd;
    const lk = lineAt(l.knee.y), lh = lineAt(l.hip.y), la = lineAt(l.ankle.y);
    // sagittal: knee ahead of the line -> the quads hold it; hip behind the line -> the hip extensors hold it
    // each scaled so a single-leg rep at full depth is about 100 % (two feet share the load)
    l.loads.quad = clamp((l.knee.clone().sub(lk).dot(fwd)) * share / 0.20, 0, 1.2);
    l.loads.hipExt = clamp((lh.clone().sub(l.hip).dot(fwd)) * share / 0.26, 0, 1.2);
    l.loads.ankle = clamp((l.cop.clone().sub(l.ankle).dot(fwd)) * share / 0.13, 0, 1.2);
    // frontal: knee inside the line -> valgus (inner-knee) load; line inside the hip -> abductors (glute med) hold it
    const latK = (l.knee.x - lk.x) * l.ls, latH = (l.hip.x - lh.x) * l.ls;
    // Relative to an ideal rep at this depth (knee over the big toe, REF_* above): drifting toward the inside of the
    // line loads the inner knee (valgus stress); pushed well past it, the outer knee (varus stress).
    const ref = lerpTable(single ? REF_SINGLE : REF_TWO, d);
    l.loads.valgus = clamp((ref - latK) / 0.05 * share * 2, 0, 1.2);
    l.loads.varus = clamp((latK - ref - VARUS_MARGIN) / 0.03 * share * 2, 0, 1.2);
    l.loads.hipAbd = clamp(latH * share / 0.10, 0, 1.2);
    l.kneeOffset = latK;                                     // + lateral of the line, - medial
  }
  // Stance readings (1.11, only in Single-leg stance so the squats' results keep their shape): the standing hip's
  // adduction (the thigh angled in under the pelvis, in the pelvis' own front plane: grows when the hip slides out and
  // when the other side drops), the pelvis drop on the free side, how far the pelvis slid out, the trunk's lean to
  // the free side; and the outer-hip compression load (the side of the hip squeezed as the thigh angles in: a sign to
  // look at, not a diagnosis). The inner / outer knee loads are the squats' (calibrated on a bent knee against the
  // big-toe line); on a nearly straight standing leg they would not mean the same thing, so the stance leaves them at 0.
  if (stanceEx) {
    const l = legs[0], v = l.knee.clone().sub(l.hip).applyQuaternion(pelvisQ.clone().invert());
    const hipAdd = Math.atan2(-v.x * l.ls, -v.y) / DEG;
    S.stance = { lift, hipAdd, drop: drop / DEG, shiftCm: SHIFT_MAX * shift * 100, trunkLean: phi / DEG };
    l.loads.outerHip = clamp((hipAdd - ADD_REF) / ADD_SPAN, 0, 1.2);
    l.loads.valgus = 0; l.loads.varus = 0;
  }

  // angles
  for (const l of legs) {
    const th = l.knee.clone().sub(l.hip), sh = l.ankle.clone().sub(l.knee);
    l.kneeFlex = th.angleTo(sh) / DEG;
    l.hipFlex = Math.acos(clamp(-th.clone().normalize().dot(S.trunkDir), -1, 1)) / DEG;
    l.hipFlex = 180 - l.hipFlex;
    // front view across the foot (its own frontal plane): hip-knee-ankle angle, + = valgus (knee caving in)
    const lat = l.lat, up = V(0, 1, 0);
    const pr2 = v => [v.dot(lat), v.y];
    const [ax, ay] = pr2(l.hip), [bx, by] = pr2(l.knee), [cx, cy] = pr2(l.ankle);
    const lineX = ax + (cx - ax) * (by - ay) / (cy - ay);
    const ang = 180 - Math.acos(clamp(((ax - bx) * (cx - bx) + (ay - by) * (cy - by)) /
        (Math.hypot(ax - bx, ay - by) * Math.hypot(cx - bx, cy - by)), -1, 1)) / DEG;
    l.fppa = ((bx - lineX) < 0 ? 1 : -1) * ang;
    l.overToe = l.knee.clone().sub(l.ankle).dot(lat);        // + outside the 2nd-toe (ankle) line, - inside
    l.overBigToe = l.stance ? l.knee.clone().sub(l.toWorld(FOOT_PTS.bigToeTip)).dot(lat) : 0;  // + outside the big-toe line
    l.dorsi = 90 - (l.knee.clone().sub(l.ankle).angleTo(l.fwd)) / DEG;
  }
  return S;
}

// ---------- muscles: attachment points in bone frames -------------------------------------------------
// frame: 'P' pelvis (origin between the hip centres), 'F' femur (origin knee centre), 'T' tibia (origin ankle
// centre), 'Ft' foot (origin on the ground under the ankle), 'Pa' patella. [lat, y, z], lat > 0 lateral.
export const MUSCLES = [
  { id: 'gmax', name: 'Glute max', r: .022, get pts() { return [['P', .05, .10, -.10], ['P', .12, -.01, -.09], ['F', .045, L1 - .12, -.02]]; } },
  { id: 'gmed', name: 'Glute medius', r: .016, get pts() { return [['P', .14, .12, -.01], ['F', .058, L1 - .035, -.008]]; } },
  { id: 'tfl', name: 'TFL / IT band', r: .009, get pts() { return [['P', .125, .085, .065], ['F', .055, L1 * .5, .005], ['T', .032, L2 - .03, .02]]; } },
  { id: 'add', name: 'Adductors', r: .016, get pts() { return [['P', .03, -.05, .02], ['F', -.022, L1 * .38, -.005]]; } },
  { id: 'rf', name: 'Rectus femoris', r: .012, get pts() { return [['P', .10, .05, .06], ['Pa', 0, 0, 0], ['T', 0, L2 - .07, .032]]; } },
  { id: 'vl', name: 'Vastus lateralis', r: .014, get pts() { return [['F', .042, L1 - .10, .012], ['Pa', .012, 0, 0], ['T', 0, L2 - .07, .032]]; } },
  { id: 'vm', name: 'Vastus medialis', r: .014, get pts() { return [['F', -.03, L1 * .42, .01], ['Pa', -.012, 0, 0], ['T', 0, L2 - .07, .032]]; } },
  { id: 'bf', name: 'Biceps femoris', r: .011, get pts() { return [['P', .065, -.065, -.055], ['F', .03, .04, -.04], ['T', .035, L2 - .055, -.03]]; } },
  { id: 'st', name: 'Semitendinosus', r: .010, get pts() { return [['P', .055, -.068, -.05], ['F', -.03, .04, -.04], ['T', -.03, L2 - .07, -.02]]; } },
  { id: 'gas', name: 'Gastrocnemius', r: .014, get pts() { return [['F', .0, .02, -.035], ['T', 0, L2 * .62, -.045], ['Ft', 0, .03, -.065]]; } },
  { id: 'sol', name: 'Soleus', r: .012, get pts() { return [['T', 0, L2 * .72, -.022], ['T', 0, L2 * .3, -.04], ['Ft', 0, .03, -.062]]; } },
  { id: 'tp', name: 'Tibialis posterior', r: .007, get pts() { return [['T', -.005, L2 * .62, -.015], ['T', -.022, .015, -.01], ['Ft', -.026, .035, .055]]; } },
  { id: 'pl', name: 'Peroneus longus', r: .006, get pts() { return [['T', .038, L2 * .78, 0], ['T', .032, .015, -.022], ['Ft', .03, .012, .02], ['Ft', -.02, .006, .10]]; } },
];

export function musclePoints(m, S, l) {
  return m.pts.map(([fr, lat, y, z]) => {
    const local = V(lat * l.ls, y, z);
    if (fr === 'P') return local.applyQuaternion(S.pelvisQ).add(S.pelvis);
    if (fr === 'F') return local.applyQuaternion(l.femurQ).add(l.knee);
    if (fr === 'T') return local.applyQuaternion(l.tibiaQ).add(l.ankle);
    if (fr === 'Pa') return local.applyQuaternion(l.femurQ).add(l.patella);
    // foot frame: the ankle sits ANKLE_H above it
    return local.applyQuaternion(l.footQ).add(l.stance ? l.footPos : l.ankle.clone().sub(V(0, ANKLE_H, 0)));
  });
}
const polyLen = pts => pts.slice(1).reduce((s, p, i) => s + p.distanceTo(pts[i]), 0);

export function muscleState(p, S) {
  const g = p.gluteMed, pr = p.pronation;
  const out = [];
  for (const l of S.legs) {
    const L = l.loads, w = S.w;
    const act = {
      gmax: .2 + .8 * L.hipExt, bf: .1 + .6 * L.hipExt, st: .1 + .6 * L.hipExt,
      rf: .1 + .5 * L.quad, vl: .1 + .9 * L.quad, vm: .1 + .9 * L.quad * (1 - .3 * L.valgus),
      gmed: (.25 + L.hipAbd) * (1 - .75 * g), tfl: (.1 + L.hipAbd) * (.3 + .9 * g), add: .15 + .8 * L.valgus,
      gas: .1 + .8 * L.ankle, sol: .1 + .8 * L.ankle,
      tp: (.3 + .7 * (w.big + w.arch)) * (1 - .8 * pr), pl: .1 + 1.4 * w.little,
    };
    const weak = { gmed: g > .35 && l.stance, tp: pr > .35 && l.stance };
    // Single-leg stance (the Week 6 row's feel cue: the side of the standing hip and the inner thigh working
    // together): Ideal works glute med and the adductors together; a hip that shifts out hangs on the side of the hip
    // (glute med eased off on stretch, TFL / IT band taking over); a dropping hip leaves glute med short of its standing
    // job. Glute med reads under-working when its effort falls under .45.
    if (S.stance && l.stance) {
      const sh = clamp(p.hipShift || 0, 0, 1), dr = Math.max(clamp(p.hipDrop || 0, 0, 1), g);
      act.gmed = .78 * (1 - .55 * sh) * (1 - .6 * dr);
      act.add = .6 * (1 - .65 * sh) * (1 - .5 * dr);
      act.tfl = .25 + .55 * sh + .45 * dr;
      weak.gmed = act.gmed < .45;
    }
    for (const m of MUSCLES) {
      const pts = musclePoints(m, S, l);
      out.push({ m, l, pts, len: polyLen(pts), act: l.stance ? clamp(act[m.id], 0, 1) : .08, weak: !!weak[m.id] });
    }
  }
  return out;
}

export const NEUTRAL = solve({ ...DEFAULTS, ...PRESETS['Ideal'], depth: 0, knee: 0, exercise: 'Squat' });
export const REST = new Map(muscleState({ ...DEFAULTS, depth: 0 }, NEUTRAL).map(s => [s.m.id + s.l.ls, s.len]));
// Re-measure the standing pose after a fit (same objects, so importers keep their references).
function refreshLowerRest() {
  Object.assign(NEUTRAL, solve({ ...DEFAULTS, ...PRESETS['Ideal'], depth: 0, knee: 0, exercise: 'Squat' }));
  REST.clear();
  for (const s of muscleState({ ...DEFAULTS, depth: 0 }, NEUTRAL)) REST.set(s.m.id + s.l.ls, s.len);
}
