// Anatomy Studio upper body: parameters, patterns and the pose/load model for each position.
// Pure: imports only 'three', core/math.js and sibling pure modules (skeleton.js, lower/model.js), so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data. World axes as everywhere: +x = the subject's LEFT, +y = up, +z = forward.
  Metres; angles in degrees. Loads are relative (0 .. 1.2, shown as 0-100 %+), calibrated so Ideal reads low (<= .35).

  Settings (U_DEFAULTS): uPosition, uPhase (0..1 through the rep), uPreset / uCompareTo (pattern names), and the
  sliders the patterns set: uER (gleno-humeral external rotation available, clinical and plane-referenced like
  skeleton.js, 0..110), uBlade (shoulder blade freedom, 0 pinned back and down .. 1 free), uLat (lat / pec minor
  stiffness, 0..1), uFlare (push-up elbow flare, 15..90). Position-specific: uGrip (hand distance from the midline,
  .25-.60 m) and uBar ('High bar' | 'Low bar') for the bar hold.

  solveUpper(p) -> US = { position, phase, T, sides: [{ side, scap, clav, blade, arm, hold? }], bar?, lower?, angles,
  loads, winging }. sides[0] is the left (+x) side, the one the readout reports; sides[1] is its mirror image.
  `blade` is the commanded blade angles; `arm` is skeleton.arm()'s bones plus the angles used (elevation, plane, er,
  elbowFlex, wristExt, pronation) and thElevation (thoraco-humeral). Angle fields a position has no use for are 0.
  Bar hold: `hold` is where that hand grips the bar; bar = { centre, axis (unit, toward the left), grip (asked),
  gripReached (left side), radius, kind }; lower = the Phase 1 solve output (S).

  Back squat bar hold (the whole body):
    Legs and pelvis are Phase 1's squat (lower/model.js solve) at depth .85 * phase. Pinning the blades
    (k = 1 - uBlade) drives the chain down the body: + 12k deg anterior pelvic tilt, + LEAN_K * k deg trunk lean
    (60 % of it standing, the rest over the first 40 % of the rep: the hips go back early), and the foot pressure
    moves toward the toes (heel - .18k, big toe + .10k, little toe + .08k), so the centre of mass sits forward of the
    mid-foot, the hips go back and the knees and ankles do less, at every phase of the rep. With k = 0 the lower body is exactly Phase 1's Ideal squat.
    hipFlex in the readout is hip flexion (0 standing straight, grows with depth), i.e. 180 - Phase 1's hipFlex, which
    is the included trunk-thigh angle.
    The rib cage sits on the trunk line: its base (T12) is LUMBAR up the trunk from the lumbar base on the pelvis.
    Pinning extends the thoracic spine and flares the ribs (14k deg, plus a little with an ER deficit).
    The bar is fixed to the rib cage (high bar on top of the shoulder blades, low bar 5 cm lower and further back)
    and the hands hold it at +-uGrip. The upper body therefore rides the trunk through the rep: what the arms need
    does not change with depth, only with grip, bar place and the blades.
    Blades: free ones retract a little for the shelf and rotate upward with the arm (scapulohumeral rhythm 2:1);
    pinning retracts, depresses and caps upward rotation and posterior tilt in proportion.
    ER needed (erNeed): armToTarget with the IDEAL ELBOW POLE, which points down the trunk, slightly back and
    slightly out (rib-cage local (.25, -1, -.3)): the elbows hang under and a little behind the bar, the forearms
    close to vertical under it. With grip .40 and a high bar Ideal needs ~60 deg, well inside 90.
    ER deficit D = erNeed - uER (if positive). The elbow pole turns up and back (about the rib cage's left-right axis)
    until half of D is absorbed: the elbows rise and drift back. The shoulder then sits at its limit (er = uER) and the
    wrist bends back by WRIST_PER_ER * D / 2 (capped at 70 deg); the arm is re-solved so the hand stays on the bar,
    so whatever the wrist can't take tips the forearm off vertical under the bar.
    Narrow grips: with this anatomy a hand much inside ~.34 m can't reach the bar with a straight wrist even at full
    elbow bend, so the wrist bends back to reach (wristReach, also a small wrist load), and a grip the arm can't reach
    at all slides out along the bar to the narrowest hold it can (bar.gripReached).
    Loads: innerElbow and wrist grow with D, a little with pinning, and clearly with both (a D-by-k term), so
    Limited ER + pinned reads highest on the elbow; lowBack grows with depth, lumbar extension + anterior tilt and
    the extra lean.
*/
import * as THREE from 'three';
import { V, clamp, DEG } from '../core/math.js';
import { UA, thorax, scapula, clavicle, arm, armToTarget, humerusAxis } from './skeleton.js';
import { solve as solveLower, DEFAULTS as LOWER_DEFAULTS, PRESETS as LOWER_PRESETS } from '../lower/model.js';

// ---------- parameters ----------------------------------------------------------------------------------------
export const U_POSITIONS = ['Bar hold', 'Overhead', 'Push-up'];

// Each pattern sets all four story sliders (Ideal values for the ones it doesn't name). Ideal must stay first:
// core/state.js falls back to a region's first preset.
const IDEAL = { uER: 90, uBlade: 1, uLat: 0, uFlare: 45 };
export const U_PRESETS = {
  'Ideal': { ...IDEAL },
  'Limited shoulder ER': { ...IDEAL, uER: 35 },
  'Pinned shoulder blades': { ...IDEAL, uBlade: 0.15 },
  'Limited ER + pinned blades': { ...IDEAL, uER: 35, uBlade: 0.15 },
  'Tight lats': { ...IDEAL, uLat: 0.8 },
  'Elbows flared': { ...IDEAL, uFlare: 80 },
};
export const U_PRESET_POSITIONS = {
  'Ideal': U_POSITIONS,
  'Limited shoulder ER': U_POSITIONS,
  'Pinned shoulder blades': U_POSITIONS,
  'Limited ER + pinned blades': U_POSITIONS,
  'Tight lats': ['Overhead'],
  'Elbows flared': ['Push-up'],
};
export const presetsFor = position => Object.keys(U_PRESETS).filter(n => U_PRESET_POSITIONS[n].includes(position));
// The settings with a pattern's slider values applied (unknown names leave P unchanged apart from the name).
export const applyPreset = (P, name) => ({ ...P, ...(U_PRESETS[name] || {}), uPreset: name });

export const U_DEFAULTS = { uPosition: 'Bar hold', uPhase: 0.6, uPreset: 'Ideal', uCompareTo: 'Ideal',
  ...IDEAL, uGrip: 0.40, uBar: 'High bar' };

// A relative load, 0 .. 1.2 (bars show up to 100 %).
export const loadLevel = v => clamp(v, 0, 1.2);

// ---------- shared helpers ---------------------------------------------------------------------------------------
const X = V(1, 0, 0), Y = V(0, 1, 0);
const toThorax = (T, l) => l.clone().applyQuaternion(T.q).add(T.origin);       // rib-cage local point -> world
const dirThorax = (T, l) => l.clone().applyQuaternion(T.q).normalize();          // rib-cage local direction -> world
// Thoraco-humeral elevation: the humerus' angle from the trunk's down direction.
const trunkElevation = (T, humerusQ) =>
  Math.acos(clamp(humerusAxis(humerusQ).dot(Y.clone().applyQuaternion(T.q).negate()), -1, 1)) / DEG;

// Pronation that turns the palm toward `facing` (world direction) for a given arm pose: 5-deg scan, then refine.
function palmToward(glenoid, scapQ, side, a, facing) {
  const score = pr => V(-side, 0, 0).applyQuaternion(arm(glenoid, scapQ, side, { ...a, pronation: pr }).handQ).dot(facing);
  let best = -90;
  for (let pr = -90; pr <= 90; pr += 5) if (score(pr) > score(best)) best = pr;
  for (const step of [2, 1, 0.5]) for (const pr of [best - step, best + step])
    if (pr >= -90 && pr <= 90 && score(pr) > score(best)) best = pr;
  return best;
}

// Re-solve elevation, plane and elbow flexion so the grip lands on `target` with er, wristExt and pronation fixed
// (damped Gauss-Newton, finite differences; starts from `a`).
function reachWith(glenoid, scapQ, side, a, target) {
  const keys = ['elevation', 'plane', 'elbowFlex'];
  let x = keys.map(k => a[k]);
  const at = x => ({ ...a, elevation: x[0], plane: x[1], elbowFlex: clamp(x[2], 0, FLEX_LIMIT) });
  const res = x => arm(glenoid, scapQ, side, at(x)).hand.clone().sub(target).toArray();
  let r = res(x), cost = r.reduce((s, v) => s + v * v, 0), mu = 1e-4;
  for (let it = 0; it < 40 && cost > 1e-14; it++) {
    const h = 1e-4, J = keys.map((_, j) => { const xj = x.slice(); xj[j] += h; return res(xj).map((v, i) => (v - r[i]) / h); });
    const A = [0, 1, 2].map(p => [0, 1, 2].map(q => J[p].reduce((s, v, i) => s + v * J[q][i], 0) + (p === q ? mu : 0)));
    const g = [0, 1, 2].map(p => -J[p].reduce((s, v, i) => s + v * r[i], 0));
    const dx = solve3(A, g), xn = x.map((v, i) => v + dx[i]);
    xn[2] = clamp(xn[2], 0, FLEX_LIMIT);
    const rn = res(xn), cn = rn.reduce((s, v) => s + v * v, 0);
    if (cn < cost) { [x, r, cost] = [xn, rn, cn]; mu = Math.max(mu / 10, 1e-9); } else if ((mu *= 10) > 1e4) break;
  }
  return at(x);
}
function solve3(A, b) {   // Cramer's rule, 3x3
  const det = m => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
    + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
  const d = det(A);
  return [0, 1, 2].map(c => det(A.map((row, i) => row.map((v, j) => (j === c ? b[i] : v)))) / d);
}

// ---------- back squat bar hold ----------------------------------------------------------------------------------
export const BAR_RADIUS = 0.014;                               // a 28 mm power bar
// Bar centre in rib-cage local coordinates: high bar on the upper trapezius at the top of the shoulder blades,
// low bar 5 cm lower and 2.5 cm further back (across the spine of the scapula and the rear deltoids).
const BAR_AT = { 'High bar': V(0, 0.165, -0.115), 'Low bar': V(0, 0.115, -0.14) };
const LUMBAR = 0.17;                                           // lumbar base (on the pelvis) -> T12, along the trunk
const LUMBAR_BASE = V(0, 0.11, -0.075);                        // in the pelvis frame (as the Phase 1 context spine)
const MIDFOOT = [0, 0, 0.05];                                  // foot frame: between the heel and the ball
const IDEAL_POLE = V(0.25, -1, -0.3);                          // rib-cage local (left side): down, slightly back and out
const LEAN_K = 25;                                             // deg extra trunk lean at fully pinned blades (60 % of it standing)
const WRIST_PER_ER = 2.0;                                      // deg wrist extension per deg of ER the elbows can't absorb
const POLE_MAX = 120;                                          // the elbow pole turns at most this far up and back
const FLEX_LIMIT = 150;                                        // elbow flexion cap (as skeleton.arm clamps)
const FLEX_PLAN = 145;                                         // reach planning stays 5 deg short of it (slack for the re-solve)
const MISS_TOL = 1e-4;                                         // metres: the hand counts as on the bar within this
const REACH_WRIST = 55;                                        // deg wrist extension a too-narrow grip may use to reach

// Blade angles for the bar hold: free blades retract a little (the shelf) and rotate upward with the arm (2:1);
// pinning retracts, depresses and caps upward rotation and posterior tilt in proportion.
const barBlade = (k, thElev) => ({
  protraction: -5 - 15 * k,
  elevation: -6 * k,
  upRot: (thElev / 3) * (1 - 0.8 * k),
  postTilt: 5 * (1 - k),
});

function barHoldSide(T, side, k, uER, bar) {
  const pole0 = mvx(IDEAL_POLE, side);
  const target = bar.centre.clone().addScaledVector(bar.axis, side * bar.grip);
  // The blade's upward rotation follows the arm's elevation (2:1 rhythm): a few fixed-point passes.
  let blade = barBlade(k, 40), sc, need;
  for (let i = 0; i < 4; i++) {
    sc = scapula(T, side, blade);
    need = armToTarget(sc.glenoid, sc.q, side, target, dirThorax(T, pole0));
    const a = arm(sc.glenoid, sc.q, side, need);
    blade = barBlade(k, trunkElevation(T, a.humerusQ));
  }
  sc = scapula(T, side, blade);
  const poleWorld = deg => dirThorax(T, pole0.clone().applyAxisAngle(X, deg * DEG));
  const facing = dirThorax(T, V(0, 0.3, 1));                     // palm forward and a little up, under the bar

  const holdAt = grip => {
    const target = bar.centre.clone().addScaledVector(bar.axis, side * grip);
    const need = armToTarget(sc.glenoid, sc.q, side, target, poleWorld(0));
    const erNeed = need.er, deficit = Math.max(0, erNeed - uER);
    // ER short: the elbow pole turns up and back until half the deficit is absorbed (the elbows rise, drift back).
    let pose = need, poleTurn = 0;
    if (deficit > 0) {
      const goal = erNeed - deficit / 2, at = deg => armToTarget(sc.glenoid, sc.q, side, target, poleWorld(deg));
      let lo = 0, hi = POLE_MAX;
      if (at(hi).er > goal) lo = hi;
      for (let i = 0; i < 40 && hi - lo > 1e-3; i++) { const mid = (lo + hi) / 2; if (at(mid).er > goal) lo = mid; else hi = mid; }
      poleTurn = (lo + hi) / 2;
      pose = at(poleTurn);
    }
    // The shoulder works at what it has; the wrist bends back for the rest (capped), and the arm re-solves so the
    // hand stays on the bar (whatever the wrist can't take tips the forearm off vertical). A grip too narrow to
    // reach with the elbow bent FLEX_PLAN also needs the wrist bent back (wristReach).
    const er = Math.min(pose.er, uER);
    const wristReach = reachWrist(target.distanceTo(need.shoulder));
    const wristExt = clamp(Math.max(wristReach, WRIST_PER_ER * (pose.er - er)), 0, 70);
    let a = { elevation: pose.elevation, plane: pose.plane, er, elbowFlex: Math.min(pose.elbowFlex, FLEX_PLAN),
      wristExt, pronation: 0 };
    a.pronation = palmToward(sc.glenoid, sc.q, side, a, facing);
    if (wristExt > 0) {
      for (let i = 0; i < 2; i++) {
        a = reachWith(sc.glenoid, sc.q, side, a, target);
        a.pronation = palmToward(sc.glenoid, sc.q, side, a, facing);
      }
      a = reachWith(sc.glenoid, sc.q, side, a, target);
    }
    const bones = arm(sc.glenoid, sc.q, side, a);
    return { a, bones, target, erNeed, deficit, poleTurn, wristReach, miss: bones.hand.distanceTo(target) };
  };

  // A grip closer to the shoulder than the arm can fold slides out along the bar to the narrowest hold it reaches:
  // a start from distance alone (elbow FLEX_PLAN, wrist bent back REACH_WRIST), 1 cm steps out while the hand still
  // misses, then halving between the last miss and the first hold.
  let gripReached = bar.grip, h = holdAt(gripReached);
  if (h.miss > MISS_TOL) {
    const shoulder = armToTarget(sc.glenoid, sc.q, side, bar.centre, poleWorld(0)).shoulder;
    let bad = bar.grip;
    gripReached = reachableGrip(shoulder, bar, side);
    while ((h = holdAt(gripReached)).miss > MISS_TOL && gripReached < 1) { bad = gripReached; gripReached += 0.01; }
    for (let i = 0; i < 8; i++) {
      const mid = (bad + gripReached) / 2, hm = holdAt(mid);
      if (hm.miss > MISS_TOL) bad = mid; else [gripReached, h] = [mid, hm];
    }
  }
  return { side, scap: sc, clav: clavicle(T, side, sc), blade,
    arm: { ...h.bones, ...h.a, thElevation: trunkElevation(T, h.bones.humerusQ) },
    erNeed: h.erNeed, deficit: h.deficit, poleTurn: h.poleTurn, wristReach: h.wristReach, gripReached, target: h.target };
}
// The narrowest grip (>= the asked one) whose hand the arm can reach from `shoulder` with the elbow at FLEX_PLAN and
// the wrist bent back REACH_WRIST (both short of their limits, so the final re-solve keeps some slack).
function reachableGrip(shoulder, bar, side) {
  const lb = Math.sqrt(UA.forearm ** 2 + UA.grip ** 2 + 2 * UA.forearm * UA.grip * Math.cos(REACH_WRIST * DEG));
  const dMin = Math.sqrt(UA.upperArm ** 2 + lb * lb - 2 * UA.upperArm * lb * Math.cos((180 - FLEX_PLAN) * DEG)) + 1e-4;
  const dist = x => bar.centre.clone().addScaledVector(bar.axis, side * x).distanceTo(shoulder);
  if (dist(bar.grip) >= dMin) return bar.grip;
  let lo = bar.grip, hi = 1.0;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (dist(mid) < dMin) lo = mid; else hi = mid; }
  return hi;
}
// Wrist extension needed for the grip to reach a bar `d` from the shoulder with the elbow bent FLEX_PLAN: the wrist
// bend shortens the elbow -> grip distance (law of cosines), 0 when a straight wrist reaches.
function reachWrist(d) {
  const la = UA.upperArm, f = UA.forearm, g = UA.grip, c = Math.cos((180 - FLEX_PLAN) * DEG);
  const lb = la * c + Math.sqrt(Math.max(0, d * d - la * la * (1 - c * c)));   // longest elbow -> grip that reaches
  if (lb >= f + g) return 0;
  return Math.acos(clamp((lb * lb - f * f - g * g) / (2 * f * g), -1, 1)) / DEG;
}
const mvx = (v, side) => V(side * v.x, v.y, v.z);

function solveBarHold(p) {
  const phase = clamp(p.uPhase, 0, 1), k = 1 - clamp(p.uBlade, 0, 1), uER = clamp(p.uER, 0, 110);
  const grip = clamp(p.uGrip, 0.25, 0.60), barKind = BAR_AT[p.uBar] ? p.uBar : 'High bar';

  // Legs and pelvis: Phase 1's squat; pinning tips the pelvis, leans the trunk and puts the weight on the toes.
  const base = { ...LOWER_DEFAULTS, ...LOWER_PRESETS['Ideal (tripod foot)'] };
  // The extra lean: 60 % from the start, the rest over the first 40 % of the rep (the hips go back early).
  const antTilt = 12 * k, extraLean = LEAN_K * k * (0.6 + 0.4 * Math.min(1, phase / 0.4));
  const lower = solveLower({ ...base, exercise: 'Squat', depth: 0.85 * phase, antTilt, lean: base.lean + extraLean,
    heel: base.heel - 0.18 * k, big: base.big + 0.10 * k, little: base.little + 0.08 * k });

  // Rib cage on the trunk line. The ER deficit only depends on the rib-cage-relative geometry (bar, blades, arms
  // ride the trunk), so it is worked out once on an upright cage, then the flare is added.
  const t12 = LUMBAR_BASE.clone().applyQuaternion(lower.pelvisQ).add(lower.pelvis)
    .add(lower.trunkDir.clone().multiplyScalar(LUMBAR));
  const barOn = T => ({ centre: toThorax(T, BAR_AT[barKind]), axis: X.clone().applyQuaternion(T.q), grip });
  const T0 = thorax(t12, lower.trunkDir, 0);
  const flare = 14 * k + Math.min(4, 0.1 * barHoldSide(T0, 1, k, uER, barOn(T0)).deficit);
  const T = thorax(t12, lower.trunkDir, flare);
  const bar = barOn(T);
  const sides = [1, -1].map(side => barHoldSide(T, side, k, uER, bar));
  const L = sides[0];

  // Readout angles (left side).
  const leg = lower.legs[0];
  const midFootZ = lower.sides.reduce((s, f) => s + f.toWorld(MIDFOOT).z, 0) / lower.sides.length;
  const D = L.deficit, lumbarExt = antTilt;
  const angles = {
    elevation: L.arm.thElevation, ghElevation: L.arm.elevation, upRot: L.blade.upRot, protraction: L.blade.protraction,
    erNeed: L.erNeed, erAvail: uER, erDeficit: D, elbowFlex: L.arm.elbowFlex, wristExt: L.arm.wristExt,
    thoracicExt: flare, lumbarExt, ribFlare: flare, pelvicTilt: new THREE.Euler().setFromQuaternion(lower.pelvisQ, 'ZXY').x / DEG,
    comFwd: lower.com.z - midFootZ, hipFlex: 180 - leg.hipFlex, kneeFlex: leg.kneeFlex, dorsi: leg.dorsi,
  };
  const loads = {
    innerElbow: loadLevel(0.10 + 0.012 * D + 0.06 * k + 0.006 * D * k),
    wrist: loadLevel(0.10 + 0.011 * D + 0.05 * k + 0.005 * D * k + 0.004 * L.wristReach),
    frontShoulder: loadLevel(0.08 + 0.004 * D + 0.10 * k),
    subacromial: loadLevel(0.05 + 0.002 * D),
    lowBack: loadLevel(0.06 + 0.25 * phase + 0.012 * (lumbarExt + antTilt) + 0.01 * extraLean),
  };
  return { position: 'Bar hold', phase, T,
    sides: sides.map(({ side, scap, clav, blade, arm: a, target }) => ({ side, scap, clav, blade, arm: a, hold: target })),
    bar: { ...bar, radius: BAR_RADIUS, kind: barKind, gripReached: L.gripReached },
    lower, angles, loads, winging: 0 };
}

// ---------- entry point ------------------------------------------------------------------------------------------
const SOLVERS = { 'Bar hold': solveBarHold };

export function solveUpper(p) {
  const q = { ...U_DEFAULTS, ...p };
  const solver = SOLVERS[q.uPosition];
  if (!solver) throw new Error(`Anatomy Studio upper: position "${q.uPosition}" is not built yet`);
  return solver(q);
}
