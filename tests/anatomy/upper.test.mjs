// Upper-body model: patterns, the back squat bar hold with the whole body, the overhead reach and the push-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roundAll } from './serialize.mjs';
import { V } from '../../tools/anatomy-studio/core/math.js';
import { solve, DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { U_DEFAULTS, U_PRESETS, U_PRESET_POSITIONS, U_POSITIONS, presetsFor, applyPreset, solveUpper, shareElevation }
  from '../../tools/anatomy-studio/upper/model.js';
import { ribDistance, humerusAxis } from '../../tools/anatomy-studio/upper/skeleton.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const lowerIdeal = { ...DEFAULTS, ...PRESETS['Ideal'] };
const hold = (preset, extra = {}) => solveUpper({ ...applyPreset(U_DEFAULTS, preset), ...extra });
const ideal = () => hold('Ideal'), LER = () => hold('Limited shoulder ER');
const pinned = () => hold('Pinned shoulder blades'), both = () => hold('Limited ER + pinned blades');
const BAR_PRESETS = presetsFor('Bar hold');
const FOREARM_HALF = 0.03;

// Distance from a point to the segment a-b, and from a line (point p0, unit direction u) to the segment a-b.
function pointSeg(p, a, b) {
  const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(ab) / ab.lengthSq()));
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
function lineSeg(p0, u, a, b) {
  let best = Infinity;
  for (let i = 0; i <= 200; i++) {                       // the segment is short: sample it finely
    const q = a.clone().lerp(b, i / 200), d = q.clone().sub(p0);
    best = Math.min(best, d.addScaledVector(u, -d.dot(u)).length());
  }
  return best;
}

test('defaults and patterns', () => {
  assert.deepEqual(U_DEFAULTS, { uPosition: 'Bar hold', uPhase: 0.6, uPreset: 'Ideal', uCompareTo: 'Ideal', uER: 90,
    uBlade: 1, uLat: 0, uGrip: 0.40, uBar: 'High bar', uFlare: 45, uPinky: 0, uWristBack: 0, uLoad: 0.2, uDepthMax: 0.85 });
  assert.equal(Object.keys(U_PRESETS)[0], 'Ideal', 'Ideal first (state.js falls back to it)');
  assert.deepEqual(U_PRESETS.Ideal, { uER: 90, uBlade: 1, uLat: 0, uFlare: 45, uPinky: 0, uWristBack: 0 });
  for (const [name, v] of Object.entries(U_PRESETS)) {
    assert.deepEqual(Object.keys(v).sort(), ['uBlade', 'uER', 'uFlare', 'uLat', 'uPinky', 'uWristBack'], `${name} sets all six sliders`);
    assert.ok(U_PRESET_POSITIONS[name].length > 0 && U_PRESET_POSITIONS[name].every(p => U_POSITIONS.includes(p)));
  }
  assert.deepEqual(U_PRESETS['Limited ER + pinned blades'], { uER: 35, uBlade: 0.15, uLat: 0, uFlare: 45, uPinky: 0, uWristBack: 0 });
  assert.deepEqual(U_PRESET_POSITIONS['Tight lats'], ['Overhead']);
  assert.deepEqual(U_PRESET_POSITIONS['Elbows flared'], ['Push-up']);
  assert.deepEqual(BAR_PRESETS, ['Ideal', 'Limited shoulder ER', 'Pinned shoulder blades', 'Limited ER + pinned blades']);
  const P = applyPreset({ ...U_DEFAULTS, uER: 10, uGrip: 0.5 }, 'Pinned shoulder blades');
  assert.equal(P.uPreset, 'Pinned shoulder blades');
  assert.deepEqual([P.uER, P.uBlade, P.uGrip], [90, 0.15, 0.5], 'sliders reset to the pattern, other settings kept');
});

test('bar hold output: finite angles and loads, both sides mirror, hands on the bar', () => {
  for (const name of BAR_PRESETS) for (const uPhase of [0, 0.5, 1]) {
    const US = hold(name, { uPhase });
    assert.equal(US.position, 'Bar hold');
    for (const [k, v] of Object.entries(US.angles)) assert.ok(Number.isFinite(v), `${name} angle ${k}`);
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v >= 0 && v <= 1.2, `${name} load ${k} ${v}`);
    assert.ok(Number.isFinite(US.winging));
    assert.equal(US.sides[0].side, 1);
    assert.equal(US.sides[1].side, -1);
    const [L, R] = US.sides.map(s => s.arm);
    for (const k of ['shoulder', 'elbow', 'wrist', 'hand'])
      assert.ok(L[k].distanceTo(V(-R[k].x, R[k].y, R[k].z)) < 1e-6, `${name} ${k} mirrors`);
    for (const s of US.sides) {
      assert.ok(s.arm.hand.distanceTo(s.hold) < 2e-4, `${name} hand on the bar (${s.arm.hand.distanceTo(s.hold)})`);
      const along = s.hold.clone().sub(US.bar.centre);
      assert.ok(along.clone().addScaledVector(US.bar.axis, -along.dot(US.bar.axis)).length() < 1e-9, 'hold on the bar axis');
      assert.ok(Math.abs(along.dot(US.bar.axis)) >= US.bar.grip - 1e-9, 'at the grip or wider');
      assert.ok(s.arm.er <= US.angles.erAvail + 1e-9, 'the shoulder never goes past the ER it has');
      assert.ok(s.arm.wristExt <= 70 + 1e-9);
    }
  }
});

test('shoulders sit at a plausible height standing', () => {
  const ac = hold('Ideal', { uPhase: 0 }).sides[0].scap.acromion;
  assert.ok(ac.y > 1.40 && ac.y < 1.49, `AC joint ${ac.y}`);           // ~0.81-0.83 of 1.78 m
});

test('Ideal bar hold reads low at every phase', () => {
  for (const uPhase of [0, 0.3, 0.6, 1]) {
    const US = hold('Ideal', { uPhase });
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v <= 0.35, `phase ${uPhase} ${k} ${v}`);
    assert.ok(US.angles.erNeed < 80, `Ideal needs clearly less ER than it has (${US.angles.erNeed})`);
    assert.equal(US.angles.erDeficit, 0);
  }
});

test('Limited ER loads the elbow and wrist', () => {
  const I = ideal(), E = LER();
  assert.ok(E.angles.erDeficit > 15, `clearly short (${E.angles.erDeficit})`);
  assert.ok(E.loads.innerElbow >= I.loads.innerElbow + 0.15, `elbow ${E.loads.innerElbow} vs ${I.loads.innerElbow}`);
  assert.ok(E.loads.wrist >= I.loads.wrist + 0.15, `wrist ${E.loads.wrist} vs ${I.loads.wrist}`);
  assert.ok(E.sides[0].arm.elbow.y > I.sides[0].arm.elbow.y + 0.02, 'the elbows rise');
  assert.ok(E.angles.wristExt > I.angles.wristExt + 10, 'the wrists bend back');
});

test('Pinned loads the elbow a little', () => {
  const I = ideal(), Pn = pinned();
  assert.ok(Pn.loads.innerElbow > I.loads.innerElbow);
  assert.ok(Pn.loads.innerElbow < LER().loads.innerElbow, 'a little: less than limited ER');
});

test('Limited ER + pinned reads highest on the elbow', () => {
  const B = both(), E = LER(), Pn = pinned();
  assert.ok(B.loads.innerElbow > E.loads.innerElbow && E.loads.innerElbow > Pn.loads.innerElbow,
    `${B.loads.innerElbow} > ${E.loads.innerElbow} > ${Pn.loads.innerElbow}`);
  assert.ok(B.loads.wrist > E.loads.wrist);
});

test('Pinned starts the chain down the body', () => {
  const I = ideal().angles, Pn = pinned();
  const A = Pn.angles;
  for (const k of ['ribFlare', 'thoracicExt', 'pelvicTilt', 'lumbarExt', 'comFwd'])
    assert.ok(A[k] > I[k], `${k} ${A[k]} vs ${I[k]}`);
  assert.ok(A.comFwd - I.comFwd > 0.015, 'centre of mass clearly forward of the mid-foot');
  assert.ok(Pn.loads.lowBack > ideal().loads.lowBack);
});

test('the chain reads the right way through the whole rep (strict at every phase, standing included)', () => {
  for (let i = 0; i <= 10; i++) {
    const uPhase = i / 10, I = hold('Ideal', { uPhase }).angles, A = hold('Pinned shoulder blades', { uPhase }).angles;
    assert.ok(A.hipFlex > I.hipFlex + 5, `phase ${uPhase}: hips back ${A.hipFlex} vs ${I.hipFlex}`);
    assert.ok(A.dorsi < I.dorsi - 0.25, `phase ${uPhase}: ankles do less ${A.dorsi} vs ${I.dorsi}`);
    assert.ok(A.pelvicTilt > I.pelvicTilt && A.comFwd > I.comFwd && A.ribFlare > I.ribFlare, `phase ${uPhase}`);
  }
});

test('Narrow grip and low bar need more ER', () => {
  // .36 rather than .30: a .30 grip is out of reach and slides out to ~.34 (bar.gripReached), see the model header.
  const narrow = hold('Ideal', { uGrip: 0.36 });
  assert.equal(narrow.bar.gripReached, 0.36, 'a .36 grip is held where asked');
  assert.ok(narrow.angles.erNeed > hold('Ideal', { uGrip: 0.50 }).angles.erNeed);
  assert.ok(hold('Ideal', { uBar: 'Low bar' }).angles.erNeed > hold('Ideal', { uBar: 'High bar' }).angles.erNeed);
});

test('Ideal bar hold legs equal Phase 1 Ideal squat at the same depth', () => {
  for (const uPhase of [0, 0.3, 0.6, 1]) {
    const US = hold('Ideal', { uPhase });
    assert.deepEqual(viaJson(US.lower), viaJson(solve({ ...lowerIdeal, exercise: 'Squat', depth: 0.85 * uPhase })));
  }
});

test('Forearm clears the bar', () => {
  for (const name of BAR_PRESETS) for (const uBar of ['High bar', 'Low bar']) for (const uGrip of [0.25, 0.4, 0.6])
    for (const uPhase of [0, 1]) {
      const US = hold(name, { uBar, uGrip, uPhase });
      for (const s of US.sides) {
        const { elbow, wrist } = s.arm;
        const end = wrist.clone().addScaledVector(elbow.clone().sub(wrist).normalize(), 0.03);   // not the last 3 cm
        const d = lineSeg(US.bar.centre, US.bar.axis, elbow, end);
        // bar radius + ~3 cm forearm half-thickness: the forearm's surface stays off the bar's
        assert.ok(d >= US.bar.radius + FOREARM_HALF, `${name} ${uBar} grip ${uGrip}: forearm ${d.toFixed(4)} from the bar axis`);
        assert.ok(pointSeg(s.hold, elbow, wrist) > US.bar.radius, 'the bar is not inside the forearm');
      }
    }
});

test('unknown positions say so', () => {
  assert.throws(() => solveUpper({ uPosition: 'Throw' }), /not built yet/);
});

// ---------- overhead reach ----------
const OVER_PRESETS = presetsFor('Overhead');
const reach = (preset, extra = {}) => solveUpper({ ...applyPreset(U_DEFAULTS, preset), uPosition: 'Overhead', uPhase: 1, ...extra });
const spineExt = A => A.thoracicExt + A.lumbarExt;

test('overhead output: finite angles and loads, both sides mirror, straight arms, a pelvis to stand on', () => {
  assert.deepEqual(OVER_PRESETS, ['Ideal', 'Limited shoulder ER', 'Pinned shoulder blades', 'Limited ER + pinned blades',
    'Tight lats']);
  for (const name of OVER_PRESETS) for (const uPhase of [0, 0.5, 1]) {
    const US = reach(name, { uPhase });
    assert.equal(US.position, 'Overhead');
    assert.equal(US.bar, undefined);
    for (const [k, v] of Object.entries(US.angles)) assert.ok(Number.isFinite(v), `${name} angle ${k}`);
    for (const k of ['pelvicTilt', 'comFwd', 'hipFlex', 'kneeFlex', 'dorsi']) assert.equal(US.angles[k], 0, `${k} unused`);
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v >= 0 && v <= 1.2, `${name} load ${k} ${v}`);
    assert.ok(US.angles.shortOfEars >= 0 && US.angles.shortOfEars <= 10);
    assert.ok(Math.abs(US.angles.ribFlare - spineExt(US.angles)) < 1e-9, 'rib flare = the cage tipping back on the pelvis');
    const [L, R] = US.sides.map(s => s.arm);
    for (const k of ['shoulder', 'elbow', 'wrist', 'hand'])
      assert.ok(L[k].distanceTo(V(-R[k].x, R[k].y, R[k].z)) < 1e-6, `${name} ${k} mirrors`);
    assert.equal(L.elbowFlex, 0);
    assert.ok(L.er <= US.angles.erAvail + 1e-9, 'the shoulder never goes past the ER it has');
    assert.ok(US.lower && US.lower.pelvis && US.trunk && US.trunk.t12.distanceTo(US.T.base) < 1e-9, 'trunk on a pelvis');
  }
});

test('Ideal overhead: all the way up, no arch, low loads', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const US = reach('Ideal', { uPhase }), A = US.angles;
    assert.ok(A.elevation >= 175 * uPhase - 3, `phase ${uPhase}: elevation ${A.elevation}`);
    assert.ok(spineExt(A) <= 3, `phase ${uPhase}: spine ${spineExt(A)}`);
    assert.equal(A.shortOfEars, 0);
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v <= 0.35, `phase ${uPhase} ${k} ${v}`);
  }
  const US = reach('Ideal');
  assert.ok(US.angles.elevation >= 170, `elevation ${US.angles.elevation}`);
  const L = US.sides[0].arm;
  assert.ok(L.hand.y > L.shoulder.y + 0.6, 'the hands are overhead');
  assert.ok(Math.abs(L.hand.x - L.shoulder.x) < 0.12, 'by the ears, not out to the side');
});

test('Ideal overhead at half way shares 2:1 (budget vs budget)', () => {
  // Both sides of the comparison are the model's budget angles: upRot (the blade's share) and the gleno-humeral
  // share from the same shareElevation call (Ideal: B = 60, G = 120, R = 175 * .5); angles.upRot is that budget value.
  const { upRot, gh } = shareElevation(175 * 0.5, 60, 120);
  assert.ok(Math.abs(upRot - gh / 2) < 1e-9, `budget upRot ${upRot} vs gh ${gh}`);
  assert.ok(Math.abs(reach('Ideal', { uPhase: 0.5 }).angles.upRot - upRot) < 1e-9, 'the model uses that budget');
});

// The humerus' angle from straight down, in world terms (not against the trunk).
const worldElev = US => Math.acos(-humerusAxis(US.sides[0].arm.humerusQ).y) * 180 / Math.PI;

test('Overhead stands upright: Ideal ends by the ears in world terms', () => {
  const US = reach('Ideal');
  assert.ok(worldElev(US) >= 170, `world ${worldElev(US)}`);
  assert.ok(Math.abs(US.trunk.dir.z) < 1e-9 && US.trunk.dir.y > 0.999, `trunk upright ${US.trunk.dir.toArray()}`);
});

test('Tight lats overhead ends visibly short of Ideal in world terms, and shortOfEars says so honestly', () => {
  const I = reach('Ideal'), Lt = reach('Tight lats');
  assert.ok(worldElev(I) - worldElev(Lt) >= 8, `world ${worldElev(Lt)} vs ${worldElev(I)}`);
  for (const name of OVER_PRESETS) {
    const US = reach(name), left = 175 - worldElev(US);
    assert.ok(Math.abs(left - US.angles.shortOfEars) <= 3, `${name}: ${left.toFixed(1)} short in world terms, shortOfEars ${US.angles.shortOfEars}`);
  }
});

test('Pinned blades overhead: the shoulder joint does more, the arms stop short, the back arches, the acromion squeezes', () => {
  const I = reach('Ideal'), Pn = reach('Pinned shoulder blades');
  assert.ok(Pn.angles.upRot < I.angles.upRot - 20, `upRot ${Pn.angles.upRot} vs ${I.angles.upRot}`);
  assert.ok(Pn.angles.ghElevation / Pn.angles.elevation > I.angles.ghElevation / I.angles.elevation + 0.05, 'gh share');
  assert.ok(Pn.loads.subacromial >= I.loads.subacromial + 0.2, `subacromial ${Pn.loads.subacromial} vs ${I.loads.subacromial}`);
  assert.ok(spineExt(Pn.angles) > spineExt(I.angles) + 5, `spine ${spineExt(Pn.angles)}`);
  assert.equal(Pn.angles.shortOfEars, 10);
  assert.ok(Pn.loads.lowBack > I.loads.lowBack);
  // the arch shows: the rib cage tips back (its long axis leans toward -z)
  const up = T => V(0, 1, 0).applyQuaternion(T.q);
  assert.ok(up(Pn.T).z < up(I.T).z - 0.2, `cage ${up(Pn.T).z} vs ${up(I.T).z}`);
});

test('Tight lats overhead: less elevation or more arch, and the low back takes it', () => {
  const I = reach('Ideal'), Lt = reach('Tight lats');
  assert.ok(Lt.angles.elevation < I.angles.elevation - 5 || spineExt(Lt.angles) > spineExt(I.angles) + 5);
  assert.ok(Lt.loads.lowBack >= I.loads.lowBack + 0.15, `lowBack ${Lt.loads.lowBack} vs ${I.loads.lowBack}`);
  assert.ok(Lt.sides[0].blade.postTilt < I.sides[0].blade.postTilt, 'the blade tips forward');
});

test('Limited ER overhead squeezes under the acromion', () => {
  const I = reach('Ideal'), E = reach('Limited shoulder ER');
  assert.ok(E.angles.erDeficit > 0);
  assert.ok(E.loads.subacromial > I.loads.subacromial + 0.1, `subacromial ${E.loads.subacromial} vs ${I.loads.subacromial}`);
  assert.ok(reach('Limited ER + pinned blades').loads.subacromial > reach('Pinned shoulder blades').loads.subacromial);
});

// ---------- push-up ----------
const PUSH_PRESETS = presetsFor('Push-up');
const push = (preset, extra = {}) => solveUpper({ ...applyPreset(U_DEFAULTS, preset), uPosition: 'Push-up', ...extra });

test('push-up output: finite, both sides mirror, a straight plank on the floor, hands fixed through the rep', () => {
  assert.deepEqual(PUSH_PRESETS, ['Ideal', 'Pinned shoulder blades', 'Elbows flared']);
  for (const name of PUSH_PRESETS) {
    const top = push(name, { uPhase: 0 });
    for (const uPhase of [0, 0.5, 1]) {
      const US = push(name, { uPhase }), P = US.plank;
      assert.equal(US.position, 'Push-up');
      for (const [k, v] of Object.entries(US.angles)) assert.ok(Number.isFinite(v), `${name} angle ${k}`);
      for (const [k, v] of Object.entries(US.loads)) assert.ok(v >= 0 && v <= 1.2, `${name} load ${k} ${v}`);
      const [L, R] = US.sides.map(s => s.arm);
      for (const k of ['shoulder', 'elbow', 'wrist', 'hand'])
        assert.ok(L[k].distanceTo(V(-R[k].x, R[k].y, R[k].z)) < 1e-6, `${name} ${k} mirrors`);
      // straight plank: feet (ankle line), hips and shoulders on one line
      const u = P.shoulders.clone().sub(P.ankles).normalize();
      const off = P.pelvis.clone().sub(P.ankles), perp = off.addScaledVector(u, -off.dot(u)).length();
      assert.ok(perp < 1e-6, `${name} ${uPhase}: pelvis ${perp} off the line`);
      assert.ok(P.dir.distanceTo(u) < 1e-9, 'dir is the plank line');
      // the trunk is rigid on that line: its long axis keeps one small angle to it (the shoulders sit off the spine)
      const lean = Math.acos(Math.min(1, US.trunk.dir.dot(u))) * 180 / Math.PI;
      assert.ok(lean < 12 && Math.abs(US.trunk.dir.x) < 1e-9, `${name} ${uPhase}: trunk ${lean.toFixed(2)} deg off the line`);
      assert.ok(US.trunk.t12.distanceTo(US.T.base) < 1e-9 && P.pelvis.y > 0.05 && P.shoulders.y > P.pelvis.y, 'pelvis up, shoulders higher');
      for (const f of P.feet) assert.ok(Math.abs(f.y - P.floorY) < 1e-9, 'feet on the floor');
      assert.equal(P.floorY, 0);
      for (const [i, s] of US.sides.entries()) {
        assert.ok(s.arm.wrist.distanceTo(top.sides[i].arm.wrist) < 1e-3, `${name} ${uPhase}: the hand stays put (${s.arm.wrist.distanceTo(top.sides[i].arm.wrist)})`);
        assert.ok(Math.abs(P.hands[i].y) < 1e-9 && Math.hypot(P.hands[i].x - s.arm.hand.x, P.hands[i].z - s.arm.hand.z) < 1e-9);
        assert.ok(s.arm.hand.y > 0 && s.arm.hand.y < 0.05, `${name} ${uPhase}: palm on the floor (${s.arm.hand.y})`);
        assert.ok(s.arm.elbowFlex >= 0 && s.arm.elbowFlex <= 150);
      }
      // nothing of the rib cage below the floor
      assert.ok(US.chestClearance >= 0.05 - 1e-6, `chest ${US.chestClearance}`);
    }
  }
});

test('push-up geometry: inclined body at the top, arms straight and under the shoulders; chest 5 cm off the floor at the bottom', () => {
  const top = push('Ideal', { uPhase: 0 }), bot = push('Ideal', { uPhase: 1 });
  const P = top.plank, L = top.sides[0].arm;
  assert.ok(P.shoulders.y > P.ankles.y + 0.3 && P.angle > 12 && P.angle < 35, `body angle ${P.angle}`);
  assert.equal(L.elbowFlex, 0, 'straight arms at the top');
  assert.equal(top.angles.elbowFlex, 0);
  assert.ok(Math.hypot(L.hand.x - L.shoulder.x, L.hand.z - L.shoulder.z) < 0.05, 'palm under the shoulder');
  assert.ok(Math.abs(bot.chestClearance - 0.05) < 1e-4, `chest ${bot.chestClearance}`);
  assert.ok(bot.plank.angle < P.angle - 5, 'the body lowers');
  assert.ok(bot.sides[0].arm.elbowFlex > 70, `elbows bent at the bottom (${bot.sides[0].arm.elbowFlex})`);
  // Seen from above, the upper arm's angle out from the trunk's line (toward the feet) at the bottom: Ideal's 45 reads
  // 45, and it grows with the flare asked; past ~60 the hands under the shoulders cap it (the elbow would go below them).
  const seen = uFlare => {
    const US = push('Ideal', { uPhase: 1, uFlare }), A = US.sides[0].arm, h = A.elbow.clone().sub(A.shoulder);
    const fromAbove = Math.atan2(Math.abs(h.x), -h.z) * 180 / Math.PI;
    assert.ok(Math.abs(US.angles.flare - fromAbove) < 1e-9, 'angles.flare is the flare the figure shows');
    return fromAbove;
  };
  const s = [15, 45, 80].map(seen);
  assert.ok(Math.abs(s[1] - 45) < 5 && s[0] < s[1] - 15 && s[2] > s[1] + 10, `seen ${s.map(v => v.toFixed(1))}`);
});

test('Ideal push-up: low loads, protracted at the top', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const US = push('Ideal', { uPhase });
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v <= 0.35, `phase ${uPhase} ${k} ${v}`);
    assert.equal(US.winging, 0);
  }
  assert.ok(push('Ideal', { uPhase: 0 }).angles.protraction >= 10);
  assert.ok(push('Ideal', { uPhase: 1 }).angles.protraction <= -10, 'retracted at the bottom');
});

test('Pinned push-up: no protraction and winging at the top; a smaller front-of-shoulder rise at the bottom', () => {
  const PnTop = push('Pinned shoulder blades', { uPhase: 0 });
  assert.ok(PnTop.angles.protraction <= 0, `protraction ${PnTop.angles.protraction}`);
  assert.ok(PnTop.winging > 0.5, `winging ${PnTop.winging}`);
  const s = PnTop.sides[0];
  assert.ok(s.wingLift > 0.01, `the inner border lifts (${s.wingLift} m)`);
  assert.ok(Math.abs(s.wingDir.length() - 1) < 1e-9);
  for (const k of ['medialTop', 'medialBottom', 'inferiorAngle'])
    assert.ok(ribDistance(PnTop.T, s.scap[k].clone().addScaledVector(s.wingDir, s.wingLift)) > 0.005, `${k} lifted off the ribs`);
  const I = push('Ideal', { uPhase: 1 }), Pn = push('Pinned shoulder blades', { uPhase: 1 }), F = push('Elbows flared', { uPhase: 1 });
  const dPn = Pn.loads.frontShoulder - I.loads.frontShoulder, dF = F.loads.frontShoulder - I.loads.frontShoulder;
  assert.ok(dPn >= 0.05 && dPn < dF, `pinned +${dPn.toFixed(3)} vs flared +${dF.toFixed(3)}`);
  assert.ok(Pn.sides[0].headDrift > 0 && I.sides[0].headDrift === 0, 'the humeral head drifts forward');
  assert.ok(Pn.winging < PnTop.winging, 'winging is a top fault');
});

test('Elbows flared push-up loads the front of the shoulder and squeezes under the acromion', () => {
  const I = push('Ideal', { uPhase: 1 }), F = push('Elbows flared', { uPhase: 1 });
  assert.ok(F.loads.frontShoulder >= I.loads.frontShoulder + 0.15, `front ${F.loads.frontShoulder} vs ${I.loads.frontShoulder}`);
  assert.ok(F.loads.subacromial >= I.loads.subacromial + 0.15, `subacromial ${F.loads.subacromial} vs ${I.loads.subacromial}`);
});

test('extremesStayFiniteAndAnatomical', () => {
  for (const uPosition of U_POSITIONS) for (const uPhase of [0, 1]) for (const uER of [0, 110]) for (const uBlade of [0, 1])
    for (const uLat of [0, 1]) for (const uFlare of [15, 90]) for (const uGrip of [0.25, 0.6]) {
      const tag = `${uPosition} phase ${uPhase} ER ${uER} blade ${uBlade} lat ${uLat} flare ${uFlare} grip ${uGrip}`;
      const US = solveUpper({ ...U_DEFAULTS, uPosition, uPhase, uER, uBlade, uLat, uFlare, uGrip });
      for (const [k, v] of Object.entries(US.angles)) assert.ok(Number.isFinite(v), `${tag}: angle ${k} ${v}`);
      for (const [k, v] of Object.entries(US.loads)) assert.ok(Number.isFinite(v), `${tag}: load ${k} ${v}`);
      assert.ok(US.angles.elbowFlex >= 0 && US.angles.elbowFlex <= 150, `${tag}: elbow ${US.angles.elbowFlex}`);
      for (const s of US.sides) {
        // the contacts as given stay on the ribs; the winging offset is separate (wingLift along wingDir)
        for (const c of s.scap.contacts) assert.ok(Math.abs(ribDistance(US.T, c)) <= 0.006, `${tag}: contact ${ribDistance(US.T, c)}`);
        assert.ok((s.wingLift ?? 0) >= 0 && (s.wingLift ?? 0) <= 0.03, `${tag}: wing ${s.wingLift}`);
        for (const k of ['shoulder', 'elbow', 'wrist', 'hand']) assert.ok(s.arm[k].toArray().every(Number.isFinite), `${tag}: ${k}`);
      }
      assert.ok(US.winging >= 0 && US.winging <= 1);
    }
});

test('push-up ER need is a small honest number, the same all rep; only a real shortfall touches the loads', () => {
  for (const uPhase of [0, 0.5, 1]) {
    const I = push('Ideal', { uPhase }), E = push('Ideal', { uPhase, uER: 35 }), Z = push('Ideal', { uPhase, uER: 0 });
    assert.equal(I.angles.erNeed, 15);
    assert.equal(I.angles.erDeficit, 0);
    assert.deepEqual(E.loads, I.loads, `phase ${uPhase}: 35 deg of ER is plenty for a push-up`);
    assert.equal(Z.angles.erDeficit, 15);
    assert.ok(Z.loads.frontShoulder > I.loads.frontShoulder && Z.loads.frontShoulder - I.loads.frontShoulder < 0.05);
  }
});

// Playback samples the phase finely: no branch flips, no first-frame pop (fix round 1: the overhead flickered near
// phase .51, the push-up's elbow jumped ~9° on its first frame). 400 steps per rep, both arms, every pattern.
function repSteps(pos, pre) {
  const worst = { gh: 0, th: 0, flex: 0, hand: 0, elbow: 0 };
  let prev = null;
  for (let i = 0; i <= 400; i++) {
    const US = solveUpper({ ...applyPreset(U_DEFAULTS, pre), uPosition: pos, uPhase: i / 400 });
    const arms = US.sides.map(s => s.arm);
    if (prev) arms.forEach((a, j) => {
      const b = prev[j];
      worst.gh = Math.max(worst.gh, Math.abs(a.elevation - b.elevation));
      worst.th = Math.max(worst.th, Math.abs(a.thElevation - b.thElevation));
      worst.flex = Math.max(worst.flex, Math.abs(a.elbowFlex - b.elbowFlex));
      worst.hand = Math.max(worst.hand, a.hand.distanceTo(b.hand));
      worst.elbow = Math.max(worst.elbow, a.elbow.distanceTo(b.elbow));
    });
    prev = arms;
  }
  return worst;
}
for (const pos of ['Overhead', 'Push-up']) test(`${pos}: smooth over the rep (every pattern, 400 steps)`, () => {
  for (const pre of presetsFor(pos)) {
    const w = repSteps(pos, pre), tag = `${pos} ${pre} ${JSON.stringify(w)}`;
    assert.ok(w.gh < 1.2 && w.th < 1.2, `${tag}: elevation steps under 1.2°`);
    assert.ok(w.flex < 1.2, `${tag}: elbow bend steps under 1.2°`);
    assert.ok(w.hand < 0.015 && w.elbow < 0.015, `${tag}: hand and elbow move under 1.5 cm a step`);
  }
});
test('push-up: the elbow is straight at the top and bends from there', () => {
  for (const pre of presetsFor('Push-up')) {
    const flex = ph => solveUpper({ ...applyPreset(U_DEFAULTS, pre), uPosition: 'Push-up', uPhase: ph }).sides[0].arm.elbowFlex;
    assert.equal(flex(0), 0, pre);
    for (const ph of [1e-6, 1e-3, 0.0025]) assert.ok(flex(ph) < 1, `${pre} phase ${ph}: ${flex(ph)}°`);
  }
});
