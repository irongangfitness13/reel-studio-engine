// Anatomy Studio upper body: parameters, patterns and the pose/load model for each position.
// Pure: imports only 'three', core/math.js and sibling pure modules (skeleton.js, lower/model.js), so Node can load it for tests. No drawing here.
/*
  A teaching model, not measured data. World axes as everywhere: +x = the subject's LEFT, +y = up, +z = forward.
  Metres; angles in degrees. Loads are relative (0 .. 1.2, shown as 0-100 %+), calibrated so Ideal reads low (<= .35).

  Settings (U_DEFAULTS): uPosition, uPhase (0..1 through the rep), uPreset / uCompareTo (pattern names), and the
  sliders the patterns set: uER (gleno-humeral external rotation available, clinical and plane-referenced like
  skeleton.js, 0..110), uBlade (shoulder blade freedom, 0 pinned back and down .. 1 free), uLat (lat / pec minor
  stiffness, 0..1), uFlare (push-up elbow flare, 15..90; the GUI slider is 15..80), uPinky and uWristBack (the skull
  crusher's hand pressure and wrist, see there). Position-specific: uGrip (hand distance from the midline,
  .25-.60 m accepted by the model; the GUI slider is .36-.60) and uBar ('High bar' | 'Low bar') for the bar hold.

  solveUpper(p) -> US = { position, phase, T, sides: [{ side, scap, clav, blade, arm, hold?, headDrift?, wingLift?,
  wingDir? }], bar?, lower?, plank?, chestClearance?, trunk, angles, loads, winging }. sides[0] is the left (+x) side, the one the readout reports; sides[1] is its mirror image.
  `blade` is the commanded blade angles; `arm` is skeleton.arm()'s bones plus the angles used (elevation, plane, er,
  elbowFlex, wristExt, pronation) and thElevation (thoraco-humeral). Angle fields a position has no use for are 0.
  Bar hold: `hold` is where that hand grips the bar; bar = { centre, axis (unit, toward the left), grip (asked),
  gripReached (left side), radius, kind }; lower = the Phase 1 solve output (S), lowerParams = the settings it was
  solved with (a drawing re-solves the Phase 1 rig from them; overhead has both too, standing).
  Every position also gives trunk = { lumbarBase, t12, dir }: the lumbar segment from its base on the pelvis to the
  rib cage's base (T.base), dir its unit direction, so a drawing can join the pelvis to the rib cage.
  winging (0..1) is the inner border of the blade lifting off the ribs (push-up only; 0 elsewhere).

  Back squat bar hold (the whole body):
    Legs and pelvis are Phase 1's squat (lower/model.js solve) at depth .85 * phase. Pinning the blades
    (k = 1 - uBlade) drives the chain down the body: + 12k deg anterior pelvic tilt, + LEAN_K * k deg trunk lean
    (60 % of it standing, the rest over the first 40 % of the rep: the hips go back early), and the foot pressure
    moves toward the toes (heel - .18k, big toe + .10k, little toe + .08k), so the centre of mass sits forward of the
    mid-foot, the hips go back and the knees and ankles do less, at every phase of the rep. With k = 0 the lower body
    is exactly Phase 1's Ideal squat.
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

  Overhead reach (a reach, straight arms, palms facing each other; no bar):
    Standing still: lower = Phase 1's Ideal squat solve at depth 0 (the pelvis and legs, unchanged through the rep);
    the leg readout fields (pelvicTilt, comFwd, hipFlex, kneeFlex, dorsi) are 0. The trunk line stands vertical (Phase
    1's built-in standing lean is not used), so the arms' elevation against the trunk is also their world angle.
    The arms go up in flexion (in the trunk's sagittal plane, in front, toward the ears); required total elevation
    R = 175 * phase. What each part has (model angles, the budget):
      blade upward rotation  B = 60 * (.2 + .8 * uBlade)
      gleno-humeral          G = 120 - 30 * uLat - .8 * max(0, erNeed - uER),  erNeed = 55 * phase
    Shared 2:1 (gleno-humeral : blade) while both have room, then whichever still has room takes the rest.
    Shortfall S = R - (upRot + gh). Tight lats pull the lumbar spine into extension first (LAT_ARCH * uLat * phase, at
    most S), and that arch counts toward S. Of what is left, the first SHORT_MAX (10) deg show as the arms stopping in
    front of the ears, the rest comes from the spine, 40 % thoracic and 60 % lumbar extension. Caps: thoracic 20,
    lumbar 30 (past them the arms just stay lower). angles.shortOfEars is what the spine doesn't cover (S - thoracic -
    lumbar): SHORT_MAX at most unless a cap is hit, and then honestly more. Lumbar extension tips the trunk line back about its base on the pelvis, thoracic extension tips the
    rib cage further (thorax extDeg), so ribFlare = thoracicExt + lumbarExt is the cage tipping back on the pelvis.
    Blade: protracts and elevates a little and tips back (posterior tilt) with its upward rotation; pinning
    (k = 1 - uBlade) retracts and depresses it and caps the tilt; uLat tips it forward (less posterior tilt) as the
    arms go up (the lats are stretched more the higher the arms).
    Arm: the humerus is pointed at elevation upRot + gh from the trunk's down axis in the trunk's sagittal plane (so
    angles.elevation, measured from the bones, is the total reached vs the trunk); armToTarget gives the gleno-humeral
    elevation and plane for that from the blade as placed (angles.ghElevation is that geometric value, within a few
    degrees of the budget's gh). er = min(erNeed, uER), elbow and wrist straight, palms turned toward each other.
    Loads from the budget's model angles: subacromial grows with gh reached x (rhythm shortfall max(0, gh/2 - upRot)
    + ER deficit) and with uLat; lowBack with lumbar extension and the lats' pull (uLat * phase, on the lumbar fascia);
    frontShoulder a little with the ER deficit and uLat * phase; the straight, unloaded elbow and wrist stay low.

  Push-up (top = phase 0, arms straight; bottom = phase 1, the rib cage CHEST_LOW = 5 cm off the floor; floor y = 0):
    The body is a straight plank: the ankle line (on the toes, heels up, PLANK_ANKLE) -> the hip-joint midpoint -> the
    shoulders' (gleno-humeral centres') midpoint on one line, the pelvis and rib cage rigid and upright on each other
    (the trunk axis keeps a small fixed angle to the line, because the shoulders sit off the spine). Legs are not the
    Phase 1 rig: straight, hip -> ankle L1 + L2, the ball of each foot on the floor (plank.feet). Face down, head
    toward +z, left still +x. The plank turns about the ankle line: at the top its angle puts the shoulders straight-
    arm high over wrists that sit HAND_BACK behind them (the palm centre under the shoulder); the wrists then stay put
    and the rib cage comes down with phase (eased in and out) to CHEST_LOW. plank = { floorY, angle (deg above the floor), dir
    (unit, ankles -> shoulders), ankles, feet: [L, R] (on the floor), pelvis, pelvisQ, hips: [L, R], shoulders, hands:
    [L, R] (palm centres projected to the floor) }; chestClearance = the rib cage's lowest point above the floor.
    Arm: shoulder -> wrist by the law of cosines (no slack), the elbow pushed toward a floor-plane direction uFlare deg out from the trunk's
    line toward the feet (seen from above Ideal's 45 reads 45 at the bottom; with the hands under the shoulders the
    visible flare tops out near 60), the gleno-humeral angles read back by armToTarget. The hand is planted (palm down,
    fingers forward); wristExt is the forearm-hand bend (~90 at the top, not clamped at 80) and pronation the forearm
    turn it implies. arm.er is the arm's rotation as posed, for drawing only: the plane-referenced reading swings
    from ~+56 to ~-51 through the rep as the plane of elevation sweeps, which says nothing about what the push-up
    asks. The readout's erNeed is a fixed honest PUSH_ER_NEED (15: the humerus stays near neutral), erDeficit =
    max(0, 15 - uER), and only that deficit touches the loads. angles.flare is the flare seen from above (the upper
    arm's angle out from the trunk's line toward the feet; small and meaningless with the arms straight). elbowFlex
    reads 0 at the top: the elbow comes from the law of cosines with no slack, so the bend grows from 0 continuously.
    Blade: protracts +15 at the top, retracts -15 at the bottom, posterior (+5) -> anterior (-15) tilt, upward rotation
    from the arm (2:1). Pinning (k = 1 - uBlade) caps protraction at 15 - 30k all the way (k = 1: -15; so the top is
    the big fault), scales the tilt range by (1 - k), depresses (-6k) and keeps the upward rotation low (x (1 - .8k)).
    winging = k * (1 - phase): sides[i].wingLift = WING_LIFT * winging metres along sides[i].wingDir (the outward rib
    normal at the medial border) is how far a drawing lifts the inner border (medialTop, medialBottom, inferiorAngle);
    the blade's own points and contacts stay on the ribs. The humeral head drifts forward (rib-cage +z) on the glenoid
    by headDrift = DRIFT_MAX * k * phase (the blade can't tip forward with the arm at the bottom).
    Loads: frontShoulder grows with depth, flare (past 30, x phase), the drift and a little with the ER deficit;
    subacromial with flare (x phase); innerElbow with depth; wrist with the wrist bend; lowBack (holding the plank)
    a little with depth.

  Skull crusher (dumbbells, the coach's semi-pronated grip; lockout = phase 0, bottom = phase 1):
    Lying on the back on a flat bench (pad top BENCH_H), legs straight along it, heels on the pad: the standing body
    (hip-joint midpoint at the origin) turned SUPINE (head toward -z, chest up, left still +x), the back of the rib
    cage on the pad. US.plank carries the lying pelvis and legs (as the push-up's, so the drawing and the lat's
    pelvis frame use it); US.bench = { y, halfWidth, z0, z1 } is the pad.
    The upper arm sits in the trunk's sagittal plane at SC_ELEV (92 at lockout, tipping back to 104 at the bottom, eased
    in and out); the elbow bends 0 -> SC_FLEX (100), folding the forearm toward the head (er found by a scan); the
    palms are semi-pronated: turned SC_GRIP (45) from facing each other toward the feet side, square to the forearm.
    The blade lies on the bench: a little protraction, upward rotation a third of the arm's elevation.
    The two sliders the patterns set: uWristBack (0..40 deg, the wrist bent back, so the dumbbell sits behind the
    forearm) and uPinky (0 pressure between the index finger and thumb .. 1 on the pinky side; the hand tips SC_DEV
    deg toward the little finger, arm.wristDev). angles.wristDev and angles.pinky report them. US.hand = { thumb,
    index, pinky } is how the pressure is shared (handPressure: HAND_IDEAL at uPinky 0, as the foot's model keeps a
    little on the little-toe side; the pinky side takes .70 more at uPinky 1).
    Loads (a coaching model): innerElbow grows with the elbow bend, with pinky-side pressure (the weight on the ulnar
    side of the forearm) and a little with the wrist bent back (the dumbbell's lever); wrist with the wrist bent back
    and a little with pinky-side pressure; the shoulder and lower back stay low.
*/
import * as THREE from 'three';
import { V, clamp, DEG, orth } from '../core/math.js';
import { UA, thorax, scapula, clavicle, arm, armToTarget, armAngles, humerusAxis } from './skeleton.js';
import { solve as solveLower, DEFAULTS as LOWER_DEFAULTS, PRESETS as LOWER_PRESETS, L1, L2, HIP_HALF, referenceFor }
  from '../lower/model.js';
import { D_MAX } from '../lower/curves.js';

// ---------- parameters ----------------------------------------------------------------------------------------
export const U_POSITIONS = ['Bar hold', 'Overhead', 'Push-up', 'Goblet', 'Skull crusher'];
export const U_BARS = ['High bar', 'Low bar'];
const SHOULDER_POSITIONS = ['Bar hold', 'Overhead', 'Push-up', 'Goblet'];   // the shoulder stories (the blades, the joint)

// Each pattern sets all six story sliders (Ideal values for the ones it doesn't name). Ideal must stay first:
// core/state.js falls back to a region's first preset. uPinky and uWristBack are the skull crusher's hand and wrist
// (the other positions don't read them).
const IDEAL = { uER: 90, uBlade: 1, uLat: 0, uFlare: 45, uPinky: 0, uWristBack: 0 };
export const U_PRESETS = {
  'Ideal': { ...IDEAL },
  'Limited shoulder ER': { ...IDEAL, uER: 35 },
  'Pinned shoulder blades': { ...IDEAL, uBlade: 0.15 },
  'Limited ER + pinned blades': { ...IDEAL, uER: 35, uBlade: 0.15 },
  'Tight lats': { ...IDEAL, uLat: 0.8 },
  'Elbows flared': { ...IDEAL, uFlare: 80 },
  'Pinky-side pressure': { ...IDEAL, uPinky: 0.85 },
  'Wrist bent back': { ...IDEAL, uWristBack: 35 },
};
export const U_PRESET_POSITIONS = {
  'Ideal': U_POSITIONS,
  'Limited shoulder ER': ['Bar hold', 'Overhead'],              // the push-up asks little ER: not its story
  'Pinned shoulder blades': SHOULDER_POSITIONS,
  'Limited ER + pinned blades': ['Bar hold', 'Overhead'],
  'Tight lats': ['Overhead'],
  'Elbows flared': ['Push-up'],
  'Pinky-side pressure': ['Skull crusher'],
  'Wrist bent back': ['Skull crusher'],
};
export const presetsFor = position => Object.keys(U_PRESETS).filter(n => U_PRESET_POSITIONS[n].includes(position));
// The settings with a pattern's slider values applied (unknown names leave P unchanged apart from the name).
export const applyPreset = (P, name) => ({ ...P, ...(U_PRESETS[name] || {}), uPreset: name });

export const U_DEFAULTS = { uPosition: 'Bar hold', uPhase: 0.6, uPreset: 'Ideal', uCompareTo: 'Ideal',
  ...IDEAL, uGrip: 0.40, uBar: 'High bar', uLoad: 0.2, uDepthMax: 0.85 };

// A relative load, 0 .. 1.2 (bars show up to 100 %).
export const loadLevel = v => clamp(v, 0, 1.2);

// ---------- shared helpers ---------------------------------------------------------------------------------------
const X = V(1, 0, 0), Y = V(0, 1, 0);
const toThorax = (T, l) => l.clone().applyQuaternion(T.q).add(T.origin);       // rib-cage local point -> world
const dirThorax = (T, l) => l.clone().applyQuaternion(T.q).normalize();          // rib-cage local direction -> world
// Thoraco-humeral elevation: the humerus' angle from the trunk's down direction.
const trunkElevation = (T, humerusQ) => elevationOf(T, humerusAxis(humerusQ));
// The angle of a direction from the trunk's down direction.
const elevationOf = (T, dir) => Math.acos(clamp(dir.clone().normalize().dot(Y.clone().applyQuaternion(T.q).negate()), -1, 1)) / DEG;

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
export const LUMBAR0 = 0.17;                                   // lumbar base (on the pelvis) -> T12, along the trunk
// The trunk's one fitted length: a live `let` so core/fit.js can fit the trunk to a client (setLumbar); the standard
// body keeps LUMBAR0. TRUNK0 is the standard body's standing pelvis -> shoulder-midpoint distance (the gleno-humeral
// centres; Goblet and Bar hold, phase 0), which a change in LUMBAR moves almost one for one.
export let LUMBAR = LUMBAR0;
export const TRUNK0 = 0.4642;
export function setLumbar(v) { LUMBAR = v; }
export const LUMBAR_BASE = V(0, 0.11, -0.075);                 // in the pelvis frame (as the Phase 1 context spine)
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
  const base = { ...LOWER_DEFAULTS, ...LOWER_PRESETS['Ideal'] };
  // The extra lean: 60 % from the start, the rest over the first 40 % of the rep (the hips go back early).
  const antTilt = 12 * k, extraLean = LEAN_K * k * (0.6 + 0.4 * Math.min(1, phase / 0.4));
  const lowerParams = { ...base, exercise: 'Squat', depth: 0.85 * phase, antTilt, lean: base.lean + extraLean,
    heel: base.heel - 0.18 * k, big: base.big + 0.10 * k, little: base.little + 0.08 * k };
  const lower = solveLower(lowerParams);

  // Rib cage on the trunk line. The ER deficit only depends on the rib-cage-relative geometry (bar, blades, arms
  // ride the trunk), so it is worked out once on an upright cage, then the flare is added.
  const lumbarBase = LUMBAR_BASE.clone().applyQuaternion(lower.pelvisQ).add(lower.pelvis);
  const t12 = lumbarBase.clone().add(lower.trunkDir.clone().multiplyScalar(LUMBAR));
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
    shortOfEars: 0,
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
    lower, lowerParams, trunk: { lumbarBase, t12, dir: lower.trunkDir.clone().normalize() }, angles, loads, winging: 0 };
}

// ---------- overhead reach -----------------------------------------------------------------------------------------
export const SHORT_MAX = 10;                                        // deg of shortfall shown as the arms stopping short
const THORACIC_MAX = 20, LUMBAR_MAX = 30;                      // deg: the spine makes up the rest, to these caps
const LAT_ARCH = 10;                                           // deg lumbar extension at uLat 1, arms fully up
// A straight arm's elbow (olecranon) points back when the arm hangs and turns with the arm as it rises in the sagittal
// plane (down at 90, forward overhead): always square to the arm. A fixed backward pole would be parallel to the arm
// as it passes horizontal, and the near-straight elbow would flip between two solutions (the overhead rep jittered
// around phase .5).
const overheadPole = elev => V(0, -Math.sin(elev * DEG), -Math.cos(elev * DEG));   // rib-cage local

// Share the required elevation R between the blade (upward rotation, up to B) and the shoulder joint (up to G):
// 2:1 (gleno-humeral : blade) while both have room, then whichever still has room takes the rest.
export function shareElevation(R, B, G) {
  let upRot = R / 3, gh = 2 * R / 3;
  if (upRot > B) [upRot, gh] = [B, Math.min(G, R - B)];
  else if (gh > G) [upRot, gh] = [Math.min(B, R - G), G];
  return { upRot, gh };
}

const overheadBlade = (k, uLat, upRot, phase) => ({
  protraction: 8 * upRot / 60 - 15 * k,
  elevation: 8 * upRot / 60 - 6 * k,
  upRot,
  postTilt: 20 * (upRot / 60) * (1 - k) - 12 * uLat * phase,
});

function overheadSide(T, side, blade, elev, er) {
  const sc = scapula(T, side, blade);
  // The humerus' aim: `elev` deg up from the trunk's down axis, in the trunk's sagittal plane (forward, then up).
  const aim = dirThorax(T, V(0, -Math.cos(elev * DEG), Math.sin(elev * DEG)));
  const reachLen = UA.upperArm + UA.forearm + UA.grip;
  const shoulder = arm(sc.glenoid, sc.q, side).shoulder;
  // armToTarget keeps the elbow a hair bent (it stops 0.1 mm short of full reach): re-aim a few times so the
  // straightened humerus lands on `aim` (at phase 0 too: a retracted or tipped blade still lets the arm hang plumb).
  let a, toward = aim.clone();
  for (let i = 0; i < 4; i++) {
    const r = armToTarget(sc.glenoid, sc.q, side, shoulder.clone().addScaledVector(toward, reachLen), dirThorax(T, overheadPole(elev)));
    a = { elevation: r.elevation, plane: r.plane };
    const got = humerusAxis(arm(sc.glenoid, sc.q, side, a).humerusQ);
    toward.add(aim.clone().sub(got)).normalize();
  }
  const pose = { ...a, er, elbowFlex: 0, wristExt: 0, pronation: 0 };
  pose.pronation = palmToward(sc.glenoid, sc.q, side, pose, dirThorax(T, V(-side, 0, 0)));   // palms face each other
  const bones = arm(sc.glenoid, sc.q, side, pose);
  return { side, scap: sc, clav: clavicle(T, side, sc), blade,
    arm: { ...bones, ...pose, thElevation: trunkElevation(T, bones.humerusQ) } };
}

function solveOverhead(p) {
  const phase = clamp(p.uPhase, 0, 1), k = 1 - clamp(p.uBlade, 0, 1), uER = clamp(p.uER, 0, 110);
  const uLat = clamp(p.uLat, 0, 1);

  // What is needed and what each part has, in model angles.
  const R = 175 * phase, erNeed = 55 * phase, D = Math.max(0, erNeed - uER);
  const B = 60 * (0.2 + 0.8 * (1 - k)), G = 120 - 30 * uLat - 0.8 * D;
  const { upRot, gh } = shareElevation(R, B, G);
  const shortfall = Math.max(0, R - upRot - gh);
  // The lats' pull arches the lumbar spine first, and that arch is part of what covers the shortfall (not extra).
  const latArch = Math.min(LAT_ARCH * uLat * phase, shortfall), left = shortfall - latArch;
  const short = Math.min(SHORT_MAX, left), rest = left - short;
  const thoracicExt = Math.min(THORACIC_MAX, 0.4 * rest);
  const lumbarExt = Math.min(LUMBAR_MAX, latArch + 0.6 * rest);
  // What the spine doesn't cover: SHORT_MAX at most, plus whatever a capped spine can't make up.
  const shortOfEars = short + (0.4 * rest - thoracicExt) + (latArch + 0.6 * rest - lumbarExt);

  // Standing still, upright, on Phase 1's pelvis (its built-in standing trunk lean is not used: the trunk line starts
  // vertical); lumbar extension tips the trunk line back about its base on the pelvis.
  const lowerParams = { ...LOWER_DEFAULTS, ...LOWER_PRESETS['Ideal'], exercise: 'Squat', depth: 0 };
  const lower = solveLower(lowerParams);
  const lumbarBase = LUMBAR_BASE.clone().applyQuaternion(lower.pelvisQ).add(lower.pelvis);
  const dir = Y.clone().applyAxisAngle(X, -lumbarExt * DEG);
  const t12 = lumbarBase.clone().add(dir.clone().multiplyScalar(LUMBAR));
  const T = thorax(t12, dir, thoracicExt);

  const blade = overheadBlade(k, uLat, upRot, phase);
  const er = Math.min(erNeed, uER);
  const sides = [1, -1].map(side => overheadSide(T, side, blade, upRot + gh, er));
  const L = sides[0];

  const leg0 = { pelvicTilt: 0, comFwd: 0, hipFlex: 0, kneeFlex: 0, dorsi: 0 };
  const angles = {
    elevation: L.arm.thElevation, ghElevation: L.arm.elevation, upRot, protraction: blade.protraction,
    erNeed, erAvail: uER, erDeficit: D, elbowFlex: 0, wristExt: 0,
    thoracicExt, lumbarExt, ribFlare: thoracicExt + lumbarExt, ...leg0, shortOfEars,
  };
  // subacromial: the squeeze grows with the shoulder joint's share of the elevation (ghShare) times what the blade and
  // the ER fail to give (rhythmShort + D), and, separately, with tight lats: 0.12 * uLat * ghShare is the lats (and
  // pec minor) tipping the blade forward and pulling the humeral head down and in as the arm goes up, which narrows the
  // space under the acromion even when the upward rotation and ER are there (it reaches .12 at uLat 1, arm fully up).
  const ghShare = gh / 120, rhythmShort = Math.max(0, gh / 2 - upRot);
  const loads = {
    innerElbow: loadLevel(0.04),
    wrist: loadLevel(0.04),
    frontShoulder: loadLevel(0.06 + 0.004 * D + 0.10 * uLat * phase),
    subacromial: loadLevel(0.05 + 0.008 * ghShare * (rhythmShort + D) + 0.12 * uLat * ghShare),
    lowBack: loadLevel(0.06 + 0.015 * lumbarExt + 0.08 * uLat * phase),
  };
  return { position: 'Overhead', phase, T,
    sides: sides.map(({ side, scap, clav, blade: b, arm: a }) => ({ side, scap, clav, blade: b, arm: a })),
    lower, lowerParams, trunk: { lumbarBase, t12, dir }, angles, loads, winging: 0 };
}

// ---------- push-up -----------------------------------------------------------------------------------------------
const PLANK_ANKLE = V(0, 0.13, -0.05);                          // ankle-line midpoint: on the toes, heels up
const ANKLE_TO_TOE = V(0, -0.13, 0.05);                         // ankle -> the ball of the foot on the floor
const WRIST_H = 0.04;                                           // wrist joint centre above the floor, palm flat
const HAND_BACK = 0.08;                                         // top: the wrist this far behind the shoulder (palm under it)
const CHEST_LOW = 0.05;                                         // bottom: the rib cage this far off the floor
const WING_LIFT = 0.02;                                         // m: the inner border's lift at winging 1
const DRIFT_MAX = 0.008;                                        // m: humeral head forward drift, fully pinned, at the bottom
const PUSH_ER_NEED = 15;                                        // deg ER a push-up asks (the humerus stays near neutral)
const PASS_TOL = 1e-7, MAX_PASSES = 40;                         // deg: fixed-point passes stop when the arm angle moves less
const STRAIGHT_TOL = 1e-6;                                      // m: an arm this close to full reach reads exactly straight

// Blade: protracts at the top (+15) and retracts at the bottom (-15); pinning caps protraction at 15 - 30k all the
// way (-15 fully pinned, no cap when free) and scales the posterior (top) -> anterior (bottom) tilt range by (1 - k);
// upward rotation follows the arm (2:1).
const pushBlade = (k, phase, thElev) => ({   // thElev: the arm line's elevation from the trunk
  protraction: Math.min(15 - 30 * phase, 15 - 30 * k),
  elevation: -6 * k,
  upRot: (Math.max(0, thElev) / 3) * (1 - 0.8 * k),
  postTilt: (1 - k) * (5 - 20 * phase),
});

// The body for a blade pose, before it is laid down: worked out standing (hip-joint midpoint at the origin, pelvis
// and trunk upright), then the plank is the line ankle -> hip -> shoulders (the gleno-humeral centres' midpoint).
function plankBody(blade) {
  const lumbarBase = LUMBAR_BASE.clone(), t12 = lumbarBase.clone().add(V(0, LUMBAR, 0));
  const T = thorax(t12, Y, 0), sc = scapula(T, 1, blade);
  const sh = arm(sc.glenoid, sc.q, 1).shoulder, mid = V(0, sh.y, sh.z);
  const u = mid.clone().normalize(), legs = L1 + L2;
  return { lumbarBase, t12, T, mid, u, ankle: u.clone().multiplyScalar(-legs), length: legs + mid.length(),
    beta: Math.atan2(u.z, u.y) / DEG };
}
// Lay the body down at `theta` deg (the plank's angle above the floor), the ankle line on PLANK_ANKLE, face down,
// head toward +z: a turn about the x axis, so the subject's left stays +x.
function layDown(body, theta) {
  const q = new THREE.Quaternion().setFromAxisAngle(X, (90 - theta - body.beta) * DEG);
  const toW = p => p.clone().sub(body.ankle).applyQuaternion(q).add(PLANK_ANKLE);
  const t12 = toW(body.t12), dir = Y.clone().applyQuaternion(q);
  const T = thorax(t12, dir, 0);
  const e = [X, Y, V(0, 0, 1)].map(a => a.clone().applyQuaternion(T.q));
  const chestLow = T.origin.y - Math.sqrt(UA.rib.reduce((s2, r, i) => s2 + (r * e[i].y) ** 2, 0));
  return { q, toW, T, t12, dir, lumbarBase: toW(body.lumbarBase), pelvis: toW(V()), shoulders: toW(body.mid), chestLow };
}
// Plank angle that puts the rib cage `clear` off the floor (the cage drops as the angle falls).
function thetaForChest(body, clear) {
  let lo = -10, hi = 80;
  for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (layDown(body, mid).chestLow < clear) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}
// Outward rib-cage normal (world) at a point near the surface.
function ribNormal(T, p) {
  const [a, b, c] = UA.rib, l = p.clone().sub(T.origin).applyQuaternion(T.q.clone().invert());
  return V(l.x / (a * a), l.y / (b * b), l.z / (c * c)).normalize().applyQuaternion(T.q);
}

// The planted hand (left side; the right is its mirror): palm down, fingers forward, pitched PALM_PITCH down so the
// fingertips reach the floor. Local axes as skeleton.arm's hand: -y toward the fingers, palm on -x, thumb +z (medial).
const PALM_PITCH = 9;
const PLANTED = (() => {
  const c = Math.cos(PALM_PITCH * DEG), s = Math.sin(PALM_PITCH * DEG);
  const y = V(0, s, -c), x = V(0, c, s), z = x.clone().cross(y);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
})();
const plantedQ = side => (side < 0 ? new THREE.Quaternion(PLANTED.x, -PLANTED.y, -PLANTED.z, PLANTED.w) : PLANTED.clone());

// One arm of the push-up: the wrist on `wrist` (fixed on the floor), the elbow pushed out `flare` deg from the
// trunk's line toward the feet (a floor-plane direction, the pole), the humeral head `drift` m forward on the glenoid.
// The elbow comes from the law of cosines with no slack, so a wrist at full reach gives a straight elbow and the bend
// grows from 0 continuously as the shoulder comes down (ik2 stops 0.1 mm short, which made the top read bent and pop
// into a lock-out branch); armAngles reads the gleno-humeral angles from the bones. The hand is planted (palm flat,
// fingers forward) whatever the forearm does: wristExt is the bend between the forearm and the hand (it can pass
// skeleton.arm's 80: a push-up wrist bends ~90), pronation the forearm turn that the planted hand implies (not
// clamped: past 90 the humerus would have to turn in to help).
function pushArm(T, side, blade, wrist, flare, drift) {
  const sc = scapula(T, side, blade);
  const glen = sc.glenoid.clone().addScaledVector(dirThorax(T, V(0, 0, 1)), drift);
  const pole = V(side * Math.sin(flare * DEG), 0, -Math.cos(flare * DEG));
  const shoulder = arm(glen, sc.q, side).shoulder;
  const la = UA.upperArm, lb = UA.forearm, span = wrist.clone().sub(shoulder);
  const axis = span.clone().normalize(), d = Math.min(span.length(), la + lb);
  const x = (la * la - lb * lb + d * d) / (2 * d), h = Math.sqrt(Math.max(0, la * la - x * x));
  const out = orth(pole, axis);
  const hum = axis.clone().multiplyScalar(x).addScaledVector(out, h).normalize();
  const fore = axis.clone().multiplyScalar(d).sub(hum.clone().multiplyScalar(la)).normalize();
  const flex = la + lb - span.length() < STRAIGHT_TOL ? 0 : Math.acos(clamp(hum.dot(fore), -1, 1)) / DEG;
  const front = flex > 0 ? orth(fore, hum) : out.clone().negate();
  const a = { ...armAngles(sc.q, side, hum, front), elbowFlex: flex, wristExt: 0, pronation: 0 };
  const bones = arm(glen, sc.q, side, a);
  const handQ = plantedQ(side), down = q => V(0, -1, 0).applyQuaternion(q);
  const wristExt = Math.acos(clamp(down(bones.forearmQ).dot(down(handQ)), -1, 1)) / DEG;
  // Forearm turn: the planted thumb axis against the unturned forearm's, about the forearm's long axis.
  const up = V(0, 1, 0).applyQuaternion(bones.forearmQ), flat = v => v.addScaledVector(up, -v.dot(up));
  const t0 = flat(V(0, 0, 1).applyQuaternion(bones.forearmQ)), t1 = flat(V(0, 0, 1).applyQuaternion(handQ));
  a.wristExt = wristExt;
  a.pronation = -side * Math.atan2(t0.clone().cross(t1).dot(up), t0.dot(t1)) / DEG;
  const hand = bones.wrist.clone().addScaledVector(down(handQ), UA.grip);
  return { side, scap: sc, clav: clavicle(T, side, sc), blade, headDrift: drift, lineElevation: elevationOf(T, span),
    arm: { ...bones, hand, handQ, ...a, thElevation: trunkElevation(T, bones.humerusQ) } };
}

function solvePushUp(p) {
  const phase = clamp(p.uPhase, 0, 1), k = 1 - clamp(p.uBlade, 0, 1), uER = clamp(p.uER, 0, 110);
  const flare = clamp(p.uFlare, 15, 90);
  const straight = UA.upperArm + UA.forearm;                  // locked out at the top

  // The top (phase 0): arms straight, each wrist HAND_BACK behind its shoulder, so the plank's angle is the one that
  // puts the shoulders that high. The wrists then stay where they are for the whole rep.
  const shoulderY = WRIST_H + Math.sqrt(straight * straight - HAND_BACK * HAND_BACK);
  // Fixed-point passes (blade <- arm angle), run until the arm angle settles (PASS_TOL): the top and the first frames
  // of the rep must agree to well under a micron at the shoulder, or the locked elbow reads a degree or two bent. The
  // blade's rhythm follows the arm's line (shoulder -> wrist), not the humerus: near lock-out the humerus swings with
  // the square root of the elbow's give, which made the passes settle on a slightly bent top as well as the straight one.
  let thElev = 70, top;
  for (let i = 0, last = Infinity; i < MAX_PASSES && Math.abs(thElev - last) > PASS_TOL; i++) {
    last = thElev;
    const body = plankBody(pushBlade(k, 0, thElev));
    const theta = Math.asin(clamp((shoulderY - PLANK_ANKLE.y) / body.length, -1, 1)) / DEG;
    const lay = layDown(body, theta);
    const wrists = [1, -1].map(side => {
      const sc = scapula(lay.T, side, pushBlade(k, 0, thElev)), sh = arm(sc.glenoid, sc.q, side).shoulder;
      return V(sh.x, WRIST_H, sh.z - HAND_BACK);
    });
    top = { body, theta, lay, wrists };
    thElev = pushArm(lay.T, 1, pushBlade(k, 0, thElev), wrists[0], flare, 0).lineElevation;
  }

  // This phase: the rib cage comes down from where it is at the top to CHEST_LOW off the floor. The descent, the
  // blade's travel and the head's drift all follow the eased phase e (smoothstep): near lock-out the elbow bend grows
  // with the square root of the shortening, so anything linear in the phase at the top would pop the elbow a few
  // degrees in the first frame (and a blade retracting faster than the chest drops would pull the arm past straight).
  // The blade follows the arm (fixed-point passes, from the top's arm angle).
  const e = phase * phase * (3 - 2 * phase);
  const clear = top.lay.chestLow + (CHEST_LOW - top.lay.chestLow) * e;
  const drift = DRIFT_MAX * k * e;
  let lay, theta, sides, blade;
  for (let i = 0, last = Infinity; i < MAX_PASSES && Math.abs(thElev - last) > PASS_TOL; i++) {
    last = thElev;
    blade = pushBlade(k, e, thElev);
    const body = plankBody(blade);
    theta = phase === 0 ? top.theta : thetaForChest(body, clear);
    lay = layDown(body, theta);
    sides = [1, -1].map((side, j) => pushArm(lay.T, side, blade, top.wrists[j], flare, drift));
    thElev = sides[0].lineElevation;
  }
  const L = sides[0], T = lay.T;
  const winging = k * (1 - phase);
  for (const s of sides) {
    s.wingLift = WING_LIFT * winging;
    s.wingDir = ribNormal(T, s.scap.medialTop.clone().lerp(s.scap.medialBottom, 0.5));
  }

  const erNeed = PUSH_ER_NEED, D = Math.max(0, erNeed - uER);
  const h = L.arm.elbow.clone().sub(L.arm.shoulder), flareSeen = Math.atan2(Math.abs(h.x), -h.z) / DEG;
  const zero = { thoracicExt: 0, lumbarExt: 0, ribFlare: 0, pelvicTilt: 0, comFwd: 0, hipFlex: 0, kneeFlex: 0, dorsi: 0,
    shortOfEars: 0 };
  const angles = {
    elevation: L.arm.thElevation, ghElevation: L.arm.elevation, upRot: blade.upRot, protraction: blade.protraction,
    erNeed, erAvail: uER, erDeficit: D, elbowFlex: L.arm.elbowFlex, wristExt: L.arm.wristExt, ...zero,
    flare: flareSeen,
  };
  const flareLoad = Math.max(0, flare - 30) * phase;           // a flared elbow matters as the elbow bends
  const loads = {
    innerElbow: loadLevel(0.06 + 0.10 * phase + 0.002 * D),
    wrist: loadLevel(0.08 + 0.0013 * L.arm.wristExt + 0.002 * D),
    frontShoulder: loadLevel(0.06 + 0.12 * phase + 0.005 * flareLoad + 12 * drift + 0.002 * D),
    subacromial: loadLevel(0.05 + 0.006 * flareLoad + 0.002 * D),
    lowBack: loadLevel(0.10 + 0.04 * phase),
  };
  const footAt = side => PLANK_ANKLE.clone().add(V(side * HIP_HALF, 0, 0)).add(ANKLE_TO_TOE);
  const plank = {
    floorY: 0, angle: theta, dir: lay.shoulders.clone().sub(PLANK_ANKLE).normalize(), ankles: PLANK_ANKLE.clone(),
    feet: [footAt(1), footAt(-1)],
    pelvis: lay.pelvis, pelvisQ: lay.q.clone(), hips: [1, -1].map(side => lay.toW(V(side * HIP_HALF, 0, 0))),
    shoulders: lay.shoulders, hands: sides.map(s => V(s.arm.hand.x, 0, s.arm.hand.z)),
  };
  return { position: 'Push-up', phase, T,
    sides: sides.map(({ side, scap, clav, blade: b, arm: a, headDrift, wingLift, wingDir }) =>
      ({ side, scap, clav, blade: b, arm: a, headDrift, wingLift, wingDir })),
    plank, chestClearance: lay.chestLow, trunk: { lumbarBase: lay.lumbarBase, t12: lay.t12, dir: lay.dir.clone() },
    angles, loads, winging };
}

// ---------- goblet squat ---------------------------------------------------------------------------------------------
// The Lower sliders the Goblet takes from its settings (Lower patterns are applied to them); the rest are Lower defaults.
const LOWER_SLIDERS = ['stance', 'toeOut', 'pronation', 'gluteMed', 'knee', 'heel', 'big', 'little', 'lean', 'hipShift', 'hipDrop',
  'pelvisTilt', 'femurBias', 'cave'];
const HELD_RADIUS = 0.09;                                      // m: the held load (a kettlebell body / dumbbell head), a sphere
const GOBLET_POLE = V(0.2, -1, 0.3);                           // rib-cage local (left side): elbows down and slightly forward
const GOBLET_LOAD = { alongTrunk: 0.30, forward: 0.12 };       // the load's place: up the trunk from the lumbar base, in front

function solveGoblet(p) {
  const phase = clamp(p.uPhase, 0, 1), k = 1 - clamp(p.uBlade, 0, 1), uER = clamp(p.uER, 0, 110);
  // With the coach's reference, depth 1 is his bottom and a client may sit deeper, up to D_MAX; without one, 0..1.
  const uLoad = clamp(p.uLoad, 0, 0.6), uDepthMax = clamp(p.uDepthMax, 0, referenceFor({ ...p, exercise: 'Squat' }) ? D_MAX : 1);

  // The whole body squats Phase 1's squat (the Lower patterns pass through) while holding the load at the chest.
  const lowerParams = { ...LOWER_DEFAULTS };
  for (const key of LOWER_SLIDERS) if (p[key] !== undefined) lowerParams[key] = p[key];
  if (p.reference !== undefined) lowerParams.reference = p.reference;   // a caller's override (null: the built-in figure)
  Object.assign(lowerParams, { exercise: 'Squat', depth: uDepthMax * phase, external: { ...GOBLET_LOAD, frac: uLoad } });
  const lower = solveLower(lowerParams);

  // Rib cage on the trunk line, as the bar hold (upright: no pinning flare in this version).
  const lumbarBase = LUMBAR_BASE.clone().applyQuaternion(lower.pelvisQ).add(lower.pelvis);
  const t12 = lumbarBase.clone().add(lower.trunkDir.clone().multiplyScalar(LUMBAR));
  const T = thorax(t12, lower.trunkDir, 0);
  const held = { centre: lower.external.point.clone(), radius: HELD_RADIUS };

  const side1 = side => {
    const pole0 = mvx(GOBLET_POLE, side);
    // Free blades retract a little and rotate upward with the arm (2:1): a few fixed-point passes, as the bar hold.
    let blade = barBlade(k, 40), sc, need, hold;
    for (let i = 0; i < 4; i++) {
      sc = scapula(T, side, blade);
      // The palm rests on the sphere's surface, on the side facing this shoulder.
      const shoulder = arm(sc.glenoid, sc.q, side).shoulder;
      hold = held.centre.clone().addScaledVector(shoulder.clone().sub(held.centre).normalize(), held.radius);
      need = armToTarget(sc.glenoid, sc.q, side, hold, dirThorax(T, pole0));
      blade = barBlade(k, trunkElevation(T, arm(sc.glenoid, sc.q, side, need).humerusQ));
    }
    sc = scapula(T, side, blade);
    need = armToTarget(sc.glenoid, sc.q, side, hold, dirThorax(T, pole0));
    // ER read-back: what the position asks vs. what is available (informational: no deficit mechanics in this version).
    const erNeed = need.er, deficit = Math.max(0, erNeed - uER);
    const a = { elevation: need.elevation, plane: need.plane, er: need.er, elbowFlex: need.elbowFlex, wristExt: 0, pronation: 0 };
    a.pronation = palmToward(sc.glenoid, sc.q, side, a, held.centre.clone().sub(hold).normalize());   // palm toward the load
    const bones = arm(sc.glenoid, sc.q, side, a);
    return { side, scap: sc, clav: clavicle(T, side, sc), blade,
      arm: { ...bones, ...a, thElevation: trunkElevation(T, bones.humerusQ) }, hold, erNeed, deficit };
  };
  const sides = [1, -1].map(side1);
  const L = sides[0];

  // Readout angles (left side). comFwd uses the combined COM (body + held load): the load is part of what the body balances.
  const leg = lower.legs[0];
  const midFootZ = lower.sides.reduce((s, f) => s + f.toWorld(MIDFOOT).z, 0) / lower.sides.length;
  const trunkDir = lower.trunkDir.clone().normalize();
  const angles = {
    elevation: L.arm.thElevation, ghElevation: L.arm.elevation, upRot: L.blade.upRot, protraction: L.blade.protraction,
    erNeed: L.erNeed, erAvail: uER, erDeficit: L.deficit, elbowFlex: L.arm.elbowFlex, wristExt: L.arm.wristExt,
    thoracicExt: 0, lumbarExt: 0, ribFlare: 0,
    pelvicTilt: new THREE.Euler().setFromQuaternion(lower.pelvisQ, 'ZXY').x / DEG,
    trunkLean: Math.acos(clamp(trunkDir.y, -1, 1)) / DEG,
    comFwd: lower.comTotal.z - midFootZ, hipFlex: 180 - leg.hipFlex, kneeFlex: leg.kneeFlex, dorsi: leg.dorsi,
    shortOfEars: 0,
  };
  const lg = leg.loads, lean = lowerParams.lean;
  const loads = {
    knee: loadLevel(lg.quad * (1 + 0.6 * uLoad)),
    hips: loadLevel(lg.hipExt * (1 + 0.8 * uLoad)),
    innerKnee: loadLevel(lg.valgus), outerKnee: loadLevel(lg.varus),
    hipAbd: loadLevel(lg.hipAbd), ankle: loadLevel(lg.ankle),
    // (the brief's 0.06 + 0.22 phase + 0.5 uLoad phase reads 0.43 for Ideal at phase 1, uLoad .3: over the .35 Ideal ceiling)
    lowBack: loadLevel(0.06 + 0.18 * phase + 0.3 * uLoad * phase + 0.012 * Math.abs(lean)),
    innerElbow: loadLevel(0.08 + 0.3 * uLoad),
    wrist: loadLevel(0.08 + 0.25 * uLoad),
    frontShoulder: loadLevel(0.06 + 0.2 * uLoad),
    subacromial: 0.05,
  };
  return { position: 'Goblet', phase, T,
    sides: sides.map(({ side, scap, clav, blade, arm: a, hold }) => ({ side, scap, clav, blade, arm: a, hold })),
    held, lower, lowerParams, trunk: { lumbarBase, t12, dir: trunkDir }, angles, loads, winging: 0 };
}

// ---------- skull crusher -----------------------------------------------------------------------------------------
export const BENCH_H = 0.43;                                    // m: the bench pad's top above the floor
export const SC_ELEV = [92, 104];                               // deg upper arm vs trunk: lockout, bottom
export const SC_FLEX = 100;                                     // deg elbow bend at the bottom
export const SC_DEV = 18;                                       // deg the hand tips to the pinky side at uPinky 1
// The coach's dumbbell grip: semi-pronated, the palms turned this far from facing each other toward facing the feet
// (a barbell would be overhand, 90).
export const SC_GRIP = 45;
// Hand pressure, shared as the foot's is (the coach: the hand and the foot handle pressure the same way): the weight
// between the index finger and thumb, with just enough on the pinky side. uPinky moves it to the pinky side.
export const HAND_IDEAL = { thumb: 0.40, index: 0.45, pinky: 0.15 };
export function handPressure(uPinky) {
  const u = clamp(Number(uPinky) || 0, 0, 1), pinky = HAND_IDEAL.pinky + 0.70 * u, rest = (1 - pinky) / (HAND_IDEAL.thumb + HAND_IDEAL.index);
  return { thumb: HAND_IDEAL.thumb * rest, index: HAND_IDEAL.index * rest, pinky };
}
const SUPINE = new THREE.Quaternion().setFromAxisAngle(X, -Math.PI / 2);   // standing (x, y, z) -> lying (x, z, -y)
const HEEL_UP = 0.07;                                           // m: the ankle centre above the pad (heels on it)
const sagittal = (T, phi) => dirThorax(T, V(0, -Math.cos(phi * DEG), Math.sin(phi * DEG)));   // phi from the trunk's down axis

// The rotation (er) that folds the bent forearm toward the head in the trunk's sagittal plane: a scan, then refine.
function erFolding(sc, side, a, want) {
  const score = er => { const b = arm(sc.glenoid, sc.q, side, { ...a, er, elbowFlex: 90 }); return b.wrist.clone().sub(b.elbow).normalize().dot(want); };
  let best = 0;
  for (let er = -180; er < 180; er += 5) if (score(er) > score(best)) best = er;
  for (const step of [2, 1, 0.5, 0.25, 0.1]) for (const er of [best - step, best + step]) if (score(er) > score(best)) best = er;
  return best;
}

function skullSide(T, side, e, uPinky, wristBack) {
  const elev = SC_ELEV[0] + (SC_ELEV[1] - SC_ELEV[0]) * e, flex = SC_FLEX * e;
  // Lying back on the bench, the blades are held on it: a little protraction reaching up, upward rotation 1:2 with the arm.
  const blade = { protraction: 3, elevation: 0, upRot: elev / 3, postTilt: 3 };
  const sc = scapula(T, side, blade);
  // The humerus aimed `elev` deg up from the trunk's down axis, in its sagittal plane (as the overhead reach aims it).
  const aim = sagittal(T, elev), reachLen = UA.upperArm + UA.forearm + UA.grip;
  const shoulder = arm(sc.glenoid, sc.q, side).shoulder;
  let a, toward = aim.clone();
  for (let i = 0; i < 4; i++) {
    const r = armToTarget(sc.glenoid, sc.q, side, shoulder.clone().addScaledVector(toward, reachLen), dirThorax(T, overheadPole(elev)));
    a = { elevation: r.elevation, plane: r.plane };
    toward.add(aim.clone().sub(humerusAxis(arm(sc.glenoid, sc.q, side, a).humerusQ))).normalize();
  }
  a.er = erFolding(sc, side, a, sagittal(T, elev + 90));
  a.elbowFlex = flex;
  // Semi-pronated grip: the palm turned SC_GRIP from facing the other hand toward the feet side (square to the forearm).
  a.wristExt = 0; a.pronation = 0;
  const facing = dirThorax(T, V(-side, 0, 0)).multiplyScalar(Math.cos(SC_GRIP * DEG))
    .addScaledVector(sagittal(T, elev + flex - 90), Math.sin(SC_GRIP * DEG));
  a.pronation = palmToward(sc.glenoid, sc.q, side, a, facing.normalize());
  // The patterns: the wrist bent back (toward the back of the hand, so the dumbbell sits behind the forearm) and the
  // pressure on the pinky side (the hand tips toward the little finger).
  a.wristExt = wristBack;
  a.wristDev = SC_DEV * uPinky;
  const bones = arm(sc.glenoid, sc.q, side, a);
  return { side, scap: sc, clav: clavicle(T, side, sc), blade,
    arm: { ...bones, ...a, thElevation: trunkElevation(T, bones.humerusQ) } };
}

function solveSkullCrusher(p) {
  const phase = clamp(p.uPhase, 0, 1), e = phase * phase * (3 - 2 * phase);
  const uPinky = clamp(Number(p.uPinky) || 0, 0, 1), wristBack = clamp(Number(p.uWristBack) || 0, 0, 40);
  // The body worked out standing (hip-joint midpoint at the origin), then laid on its back on the bench: head toward
  // -z, chest up, left still +x, the back of the rib cage on the pad.
  const lumbar0 = LUMBAR_BASE.clone(), t12_0 = lumbar0.clone().add(V(0, LUMBAR, 0));
  const ribBack = thorax(t12_0, Y, 0).origin.z - UA.rib[2];
  const off = V(0, BENCH_H - ribBack, 0);
  const toW = q => q.clone().applyQuaternion(SUPINE).add(off);
  const t12 = toW(t12_0), dir = Y.clone().applyQuaternion(SUPINE), T = thorax(t12, dir, 0);
  const sides = [1, -1].map(side => skullSide(T, side, e, uPinky, wristBack));
  const L = sides[0];

  // Straight legs along the bench, heels on the pad, toes up.
  const pelvis = toW(V()), hipsY = pelvis.y, ankleY = BENCH_H + HEEL_UP, legs = L1 + L2;
  const ankles = V(0, ankleY, pelvis.z + Math.sqrt(legs * legs - (hipsY - ankleY) ** 2));
  const ankleAt = side => ankles.clone().add(V(side * HIP_HALF, 0, 0));
  const plank = {
    floorY: 0, angle: 0, dir: V(0, 0, -1), ankles,
    feet: [1, -1].map(side => ankleAt(side).add(V(0, 0.12, 0.05))),
    heels: [1, -1].map(side => ankleAt(side).add(V(0, -0.045, 0.02))),
    pelvis, pelvisQ: SUPINE.clone(), hips: [1, -1].map(side => toW(V(side * HIP_HALF, 0, 0))),
    shoulders: L.arm.shoulder.clone().lerp(sides[1].arm.shoulder, 0.5), hands: [],
  };
  const head = toW(V(0, 0.85, 0)).z;
  const bench = { y: BENCH_H, halfWidth: 0.15, z0: head - 0.02, z1: ankles.z + 0.08 };

  const zero = { erNeed: 0, erAvail: clamp(p.uER, 0, 110), erDeficit: 0, thoracicExt: 0, lumbarExt: 0, ribFlare: 0,
    pelvicTilt: 0, comFwd: 0, hipFlex: 0, kneeFlex: 0, dorsi: 0, shortOfEars: 0 };
  const angles = {
    elevation: L.arm.thElevation, ghElevation: L.arm.elevation, upRot: L.blade.upRot, protraction: L.blade.protraction,
    elbowFlex: L.arm.elbowFlex, wristExt: wristBack, wristDev: L.arm.wristDev, pinky: uPinky, ...zero,
  };
  // A coaching model of where the load goes (not measured): the elbow works more as it bends under the weight; pressure
  // on the pinky side puts the weight on the ulnar (inner) side of the forearm, which pulls on the inner elbow; a wrist
  // bent back hangs the dumbbell behind the forearm, a lever on the wrist that the elbow also has to work around.
  const loads = {
    innerElbow: loadLevel(0.08 + 0.20 * phase + 0.30 * uPinky * (0.4 + 0.6 * phase) + 0.004 * wristBack * (0.3 + 0.7 * phase)),
    wrist: loadLevel(0.06 + 0.04 * phase + 0.008 * wristBack + 0.10 * uPinky),
    frontShoulder: loadLevel(0.05 + 0.05 * phase),
    subacromial: loadLevel(0.04 + 0.04 * phase),
    lowBack: loadLevel(0.05),
  };
  return { position: 'Skull crusher', phase, T,
    sides: sides.map(({ side, scap, clav, blade, arm: a }) => ({ side, scap, clav, blade, arm: a })),
    plank, bench, hand: handPressure(uPinky), trunk: { lumbarBase: toW(lumbar0), t12, dir }, angles, loads, winging: 0 };
}

// ---------- entry point ------------------------------------------------------------------------------------------
const SOLVERS = { 'Bar hold': solveBarHold, 'Overhead': solveOverhead, 'Push-up': solvePushUp, 'Goblet': solveGoblet,
  'Skull crusher': solveSkullCrusher };

export function solveUpper(p) {
  const q = { ...U_DEFAULTS, ...p };
  const solver = SOLVERS[q.uPosition];
  if (!solver) throw new Error(`Anatomy Studio upper: position "${q.uPosition}" is not built yet`);
  return solver(q);
}
