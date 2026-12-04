// Upper-body model: patterns, the back squat bar hold with the whole body, and the overhead reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { roundAll } from './serialize.mjs';
import { V } from '../../tools/anatomy-studio/core/math.js';
import { solve, DEFAULTS, PRESETS } from '../../tools/anatomy-studio/lower/model.js';
import { U_DEFAULTS, U_PRESETS, U_PRESET_POSITIONS, U_POSITIONS, presetsFor, applyPreset, solveUpper }
  from '../../tools/anatomy-studio/upper/model.js';

const viaJson = v => JSON.parse(JSON.stringify(roundAll(v)));
const lowerIdeal = { ...DEFAULTS, ...PRESETS['Ideal (tripod foot)'] };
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
    uBlade: 1, uLat: 0, uGrip: 0.40, uBar: 'High bar', uFlare: 45 });
  assert.equal(Object.keys(U_PRESETS)[0], 'Ideal', 'Ideal first (state.js falls back to it)');
  assert.deepEqual(U_PRESETS.Ideal, { uER: 90, uBlade: 1, uLat: 0, uFlare: 45 });
  for (const [name, v] of Object.entries(U_PRESETS)) {
    assert.deepEqual(Object.keys(v).sort(), ['uBlade', 'uER', 'uFlare', 'uLat'], `${name} sets all four sliders`);
    assert.ok(U_PRESET_POSITIONS[name].length > 0 && U_PRESET_POSITIONS[name].every(p => U_POSITIONS.includes(p)));
  }
  assert.deepEqual(U_PRESETS['Limited ER + pinned blades'], { uER: 35, uBlade: 0.15, uLat: 0, uFlare: 45 });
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

test('positions not built yet say so', () => {
  assert.throws(() => solveUpper({ uPosition: 'Push-up' }), /not built yet/);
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

test('Ideal overhead at half way shares 2:1', () => {
  const A = reach('Ideal', { uPhase: 0.5 }).angles;
  assert.ok(Math.abs(A.upRot - A.ghElevation / 2) <= 5, `upRot ${A.upRot} vs gh ${A.ghElevation}`);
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
