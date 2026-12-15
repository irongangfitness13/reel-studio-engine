// Upper region, dumbbell skull crusher (week 7, "Elbow Pain on Skull Crushers? Check Your Hands First"): lying on the
// bench, the patterns move their readings the right way against Ideal, the earlier positions are untouched, links,
// cameras and the drawing (bench, dumbbells, the pressure spots). The rig is built headless with the scene stub.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const THREE = await import('three');
const { V } = await import(R + 'core/math.js');
const { U_DEFAULTS, U_PRESETS, U_POSITIONS, presetsFor, applyPreset, solveUpper, BENCH_H, SC_ELEV, SC_FLEX, SC_DEV, SC_GRIP,
  HAND_IDEAL, handPressure }
  = await import(R + 'upper/model.js');
const { upperMuscleState } = await import(R + 'upper/muscles.js');
const { upper, fallbackPattern, presetFallback, sanitize } = await import(R + 'upper/region.js');
const { lower } = await import(R + 'lower/region.js');
const { UpperRig, GLOW_ON, DB, glowSpots, headCentre, upperReadoutRows, HAND_KEYS, HAND_SPOT, spotRadius } = await import(R + 'upper/rig.js');
const { SHARED_DEFAULTS, loadState, saveState } = await import(R + 'core/state.js');
const { ribDistance } = await import(R + 'upper/skeleton.js');
const { scene } = await import(R + 'core/scene.js');

const POS = 'Skull crusher', PATTERNS = ['Ideal', 'Pinky-side pressure', 'Wrist bent back'];
const PHASES = [0, 0.25, 0.5, 0.75, 1];
const at = (pre, uPhase, extra = {}) => ({ ...applyPreset({ ...U_DEFAULTS, uPosition: POS, uPhase }, pre), ...extra });
const solve = (pre, uPhase, extra) => solveUpper(at(pre, uPhase, extra));
const effort = (pre, uPhase, id) => {
  const P = at(pre, uPhase);
  return upperMuscleState(P, solveUpper(P)).find(s => s.m.id === id && s.side === 1);
};
const toward = (q, local) => V(...local).applyQuaternion(q);

test('patterns: the skull crusher offers Ideal and its two faults; no other position offers them', () => {
  assert.ok(U_POSITIONS.includes(POS));
  assert.deepEqual(presetsFor(POS), PATTERNS);
  for (const pos of U_POSITIONS.filter(p => p !== POS))
    for (const name of ['Pinky-side pressure', 'Wrist bent back']) assert.ok(!presetsFor(pos).includes(name), `${name} not in ${pos}`);
  assert.deepEqual(U_PRESETS['Pinky-side pressure'], { ...U_PRESETS.Ideal, uPinky: 0.85 });
  assert.deepEqual(U_PRESETS['Wrist bent back'], { ...U_PRESETS.Ideal, uWristBack: 35 });
});

test('output: finite, both sides mirror, lying face up on the bench (head toward -z, chest up)', () => {
  for (const pre of PATTERNS) for (const ph of PHASES) {
    const US = solve(pre, ph), tag = `${pre} ${ph}`;
    assert.equal(US.position, POS);
    for (const [k, v] of Object.entries(US.angles)) assert.ok(Number.isFinite(v), `${tag} angle ${k}`);
    for (const [k, v] of Object.entries(US.loads)) assert.ok(v >= 0 && v <= 1.2, `${tag} load ${k}`);
    const [L, Rt] = US.sides.map(s => s.arm);
    for (const k of ['shoulder', 'elbow', 'wrist', 'hand'])
      assert.ok(L[k].distanceTo(V(-Rt[k].x, Rt[k].y, Rt[k].z)) < 1e-6, `${tag} ${k} mirrors`);
    // The rib cage lies on the pad: its lowest point is the pad's top, its long axis level, pointing to the head (-z).
    const up = toward(US.T.q, [0, 1, 0]), chest = toward(US.T.q, [0, 0, 1]);
    assert.ok(up.z < -0.999 && chest.y > 0.999, `${tag} lying face up`);
    assert.ok(Math.abs(US.T.origin.y - 0.11 - BENCH_H) < 1e-9, `${tag} the back of the ribs on the pad`);
    assert.ok(headCentre(US.T).z < US.T.origin.z, 'the head lies toward -z');
    // The legs lie along the bench, on top of it.
    for (const h of US.plank.hips) assert.ok(h.y > BENCH_H && h.z > US.T.origin.z);
    assert.ok(US.plank.ankles.y > BENCH_H && US.plank.ankles.z < US.bench.z1 && headCentre(US.T).z > US.bench.z0);
  }
});

test('Ideal: arms straight up at lockout, the elbow bends toward the head, semi-pronated grip, wrist stacked, low loads', () => {
  const top = solve('Ideal', 0), bottom = solve('Ideal', 1);
  const a0 = top.sides[0].arm, a1 = bottom.sides[0].arm;
  assert.ok(a0.elbowFlex < 0.5, 'straight at lockout');
  assert.ok(a0.hand.clone().sub(a0.shoulder).normalize().y > 0.99, 'the hand straight above the shoulder');
  assert.ok(Math.abs(a0.thElevation - SC_ELEV[0]) < 1 && Math.abs(a1.thElevation - SC_ELEV[1]) < 1, 'the upper arm angle');
  assert.ok(Math.abs(a1.elbowFlex - SC_FLEX) < 0.5, 'the bottom elbow bend');
  const fore = a1.wrist.clone().sub(a1.elbow).normalize();
  assert.ok(fore.z < -0.8, 'at the bottom the forearm points toward the head');
  // The coach's dumbbell grip, semi-pronated: the palm (hand local -x on the left) is turned SC_GRIP (45°) from facing
  // the other hand (-x) toward the feet side (+z at lockout), halfway between the two, all through the rep.
  assert.equal(SC_GRIP, 45);
  for (const ph of PHASES) {
    const a = solve('Ideal', ph).sides[0].arm, palm = toward(a.handQ, [-1, 0, 0]);
    const feetSide = V(1, 0, 0).cross(toward(a.handQ, [0, -1, 0])).normalize();   // square to the hand, in the sagittal plane
    const turned = Math.atan2(palm.dot(feetSide), -palm.x) * 180 / Math.PI;
    assert.ok(Math.abs(turned - SC_GRIP) < 1.5, `palm turned ${turned.toFixed(1)}° from facing the other hand at ${ph}`);
  }
  const palm0 = toward(a0.handQ, [-1, 0, 0]);
  assert.ok(palm0.x < -0.6 && palm0.z > 0.6, 'at lockout halfway between the other hand and the feet');
  // Wrist stacked: the hand carries straight on from the forearm.
  for (const ph of PHASES) {
    const a = solve('Ideal', ph).sides[0].arm;
    assert.ok(toward(a.handQ, [0, -1, 0]).dot(a.wrist.clone().sub(a.elbow).normalize()) > 0.9999, `stacked at ${ph}`);
    assert.equal(a.wristExt, 0); assert.equal(a.wristDev, 0);
  }
  for (const ph of PHASES) for (const [k, v] of Object.entries(solve('Ideal', ph).loads))
    assert.ok(v < GLOW_ON[POS], `Ideal ${k} ${v} at ${ph} stays under the glow`);
  // The elbow works more as it bends; the triceps hardest at the bottom.
  assert.ok(bottom.loads.innerElbow > top.loads.innerElbow);
  assert.ok(effort('Ideal', 1, 'triceps').act > effort('Ideal', 0, 'triceps').act);
});

test('Pinky-side pressure: the hand tips to the little finger, the inner elbow and the wrist flexors take it', () => {
  for (const ph of PHASES) {
    const I = solve('Ideal', ph), F = solve('Pinky-side pressure', ph), aI = I.sides[0].arm, aF = F.sides[0].arm;
    // The fingers swing toward the little-finger side (away from the thumb) by SC_DEV * .85.
    const thumb = toward(aI.handQ, [0, 0, 1]);
    assert.ok(toward(aF.handQ, [0, -1, 0]).dot(thumb) < -0.2, `fingers toward the pinky at ${ph}`);
    assert.ok(Math.abs(F.angles.wristDev - SC_DEV * 0.85) < 1e-9);
    assert.ok(F.loads.innerElbow > I.loads.innerElbow + 0.1, `inner elbow up at ${ph}`);
    assert.ok(F.loads.wrist > I.loads.wrist, `wrist a little up at ${ph}`);
    assert.ok(effort('Pinky-side pressure', ph, 'flexPron').act > effort('Ideal', ph, 'flexPron').act, `flexors work harder at ${ph}`);
    assert.ok(!effort('Pinky-side pressure', ph, 'flexPron').weak);
    // The elbow and the upper arm do what Ideal's do: the fault is in the hand.
    assert.ok(aF.elbow.distanceTo(aI.elbow) < 1e-9 && aF.wrist.distanceTo(aI.wrist) < 1e-9);
  }
  assert.ok(solve('Pinky-side pressure', 1).loads.innerElbow > GLOW_ON[POS], 'the inner elbow glows at the bottom');
});

test('Wrist bent back: the hand cocks toward its back (the dumbbell behind the forearm), the wrist and elbow take it', () => {
  for (const ph of PHASES) {
    const I = solve('Ideal', ph), F = solve('Wrist bent back', ph), aI = I.sides[0].arm, aF = F.sides[0].arm;
    const fore = aF.wrist.clone().sub(aF.elbow).normalize(), back = toward(aI.handQ, [1, 0, 0]);   // the back of the hand
    const fingers = toward(aF.handQ, [0, -1, 0]);
    assert.ok(Math.abs(Math.acos(fingers.dot(fore)) * 180 / Math.PI - 35) < 0.01, `35° off the forearm at ${ph}`);
    assert.ok(fingers.dot(back) > 0.5, `toward the back of the hand at ${ph}`);
    assert.ok(F.loads.wrist > I.loads.wrist + 0.2, `wrist up at ${ph}`);
    assert.ok(F.loads.innerElbow > I.loads.innerElbow, `inner elbow up at ${ph}`);
    assert.ok(effort('Wrist bent back', ph, 'flexPron').weak, `wrist flexors grey (not holding the wrist) at ${ph}`);
    assert.ok(!effort('Ideal', ph, 'flexPron').weak);
  }
  // At lockout the dumbbell sits behind the forearm, toward the head; from the side that is the bent-back wrist.
  const top = solve('Wrist bent back', 0).sides[0].arm;
  assert.ok(top.hand.z < top.wrist.z - 0.03, 'the grip sits headward of the wrist at lockout');
  assert.ok(solve('Wrist bent back', 0).loads.wrist > GLOW_ON[POS], 'the wrist glows');
});

test('the earlier positions ignore the skull crusher sliders', () => {
  for (const pos of U_POSITIONS.filter(p => p !== POS)) for (const ph of [0, 1]) {
    const P = { ...U_DEFAULTS, uPosition: pos, uPhase: ph };
    const a = solveUpper(P), b = solveUpper({ ...P, uPinky: 1, uWristBack: 40 });
    assert.deepEqual(b.loads, a.loads, pos); assert.deepEqual(b.angles, a.angles, pos);
  }
});

test('the dumbbell clears the head and the bench; the bones keep out of the ribs', () => {
  for (const pre of PATTERNS) for (const ph of [0, 0.25, 0.5, 0.75, 0.9, 1]) {
    const US = solve(pre, ph), hc = headCentre(US.T);
    for (const { side, arm: a } of US.sides) {
      const th = toward(a.handQ, [0, 0, 1]);
      for (let d = -DB.outer; d <= DB.outer + 1e-9; d += 0.01) {
        const q = a.hand.clone().addScaledVector(th, d), r = Math.abs(d) >= DB.inner ? DB.head : DB.r;
        const l = q.clone().sub(hc).applyQuaternion(US.T.q.clone().invert());   // head ellipsoid (rig: .075, .095, .09)
        const k = Math.hypot(l.x / (0.075 + r), l.y / (0.095 + r), l.z / (0.09 + r));
        assert.ok(k > 1, `${pre} ${ph} side ${side}: the dumbbell clears the head`);
        assert.ok(q.y - r > BENCH_H, `${pre} ${ph}: above the pad`);
      }
      assert.ok(ribDistance(US.T, a.shoulder) > 0.02 && ribDistance(US.T, a.elbow) > 0.05, `${pre} ${ph}: arm off the ribs`);
    }
  }
});

test('region: fallbacks to and from the skull crusher, cameras, gap, export name', () => {
  assert.equal(presetFallback('Wrist bent back', 'Bar hold'), 'Ideal');
  assert.equal(presetFallback('Limited ER + pinned blades', POS), 'Ideal', 'no pinned pattern on the bench');
  assert.equal(presetFallback('Pinned shoulder blades', POS), 'Ideal');
  assert.equal(fallbackPattern('Pinned shoulder blades', POS), 'Wrist bent back');
  assert.equal(fallbackPattern('Pinky-side pressure', 'Push-up'), 'Pinned shoulder blades');
  assert.equal(fallbackPattern('Wrist bent back', 'Overhead'), 'Tight lats');
  assert.deepEqual(upper.compareOptions({ ...U_DEFAULTS, uPosition: POS }), PATTERNS);
  const c = upper.cams(at('Ideal', 1)), [p, t] = c['Wrist close-up (side)'];
  const a = solve('Ideal', 1).sides[0].arm;
  assert.ok(t.distanceTo(a.wrist.clone().lerp(a.hand, 0.5)) < 1e-9, 'aims at the left wrist and hand');
  const from = p.clone().sub(t).normalize();
  assert.ok(from.x > 0.95, 'from the subject\'s left, all but straight side on');
  // Neither end of the near dumbbell covers the wrist or the middle of the grip, in any pattern, all through the rep.
  for (const pre of PATTERNS) for (const ph of PHASES) {
    const [eye] = upper.cams(at(pre, ph))['Wrist close-up (side)'], b = solve(pre, ph).sides[0].arm;
    const th = toward(b.handQ, [0, 0, 1]);
    for (const [name, q] of [['wrist', b.wrist], ['grip', b.hand]]) for (const end of [-1, 1]) for (const d of [DB.inner, DB.outer]) {
      const sight = q.clone().sub(eye), len = sight.length(), off = b.hand.clone().addScaledVector(th, end * d).sub(eye);
      const along = off.dot(sight) / len;
      if (along > len) continue;                                        // behind what we look at: hides nothing
      const miss = off.addScaledVector(sight, -along / len).length();
      assert.ok(miss > DB.head, `${pre} ${ph}: the dumbbell is ${(miss * 100).toFixed(1)} cm off the line to the ${name}`);
    }
  }
  assert.equal(upper.compareGap(at('Ideal', 0)), 0.6);
  assert.equal(upper.exportName(at('Wrist bent back', 1), 1080, 1920), 'anatomy_skull-crusher_wrist-bent-back_1080x1920.zip');
});

test('links: a skull crusher link round-trips; old links and bad sliders open with Ideal\'s hand and wrist', () => {
  const regions = [lower, upper];
  const P = loadState(saveState({ ...SHARED_DEFAULTS, ...at('Pinky-side pressure', 0.7), region: 'Upper', uCompareTo: 'Wrist bent back', compare: true }), regions);
  assert.deepEqual([P.uPosition, P.uPreset, P.uCompareTo, P.uPinky, P.uWristBack], [POS, 'Pinky-side pressure', 'Wrist bent back', 0.85, 0]);
  assert.deepEqual(loadState(saveState(P), regions), P);
  // A link made before 1.14 has neither slider: Ideal's values.
  const old = loadState(saveState({ region: 'Upper', uPosition: 'Push-up', uPreset: 'Elbows flared', uFlare: 70 }), regions);
  assert.deepEqual([old.uPinky, old.uWristBack, old.uPreset, old.uFlare], [0, 0, 'Elbows flared', 70]);
  const bad = sanitize({ ...U_DEFAULTS, uPosition: POS, uPinky: 'x', uWristBack: 99 });
  assert.deepEqual([bad.uPinky, bad.uWristBack], [0, 40]);
});

test("hand pressure is shared as the foot's: Ideal between the index finger and thumb, Pinky-side pressure moves it", () => {
  const I = handPressure(0), F = solve('Pinky-side pressure', 0.5).hand;
  for (const k of HAND_KEYS) assert.ok(Math.abs(I[k] - HAND_IDEAL[k]) < 1e-12, k);
  assert.ok(I.thumb + I.index > 0.8 && I.pinky > 0 && I.pinky < 0.2, 'Ideal: mostly index and thumb, just enough pinky side');
  for (const h of [I, F, handPressure(1)]) assert.ok(Math.abs(h.thumb + h.index + h.pinky - 1) < 1e-12, 'shares add to 1');
  assert.ok(F.pinky > 0.7, 'the pinky side takes most of it');
  assert.ok(Math.abs(F.thumb / F.index - I.thumb / I.index) < 1e-12, 'thumb and index keep their ratio');
  for (const pre of ['Ideal', 'Wrist bent back']) assert.deepEqual(solve(pre, 0.5).hand, I, pre);
});

test('rig: bench, two dumbbells and the pressure spots, which move to the pinky side; readout words', () => {
  const rig = new UpperRig(scene), gold = rig => {
    const dots = [];
    rig.root.traverse(o => { if (o.isMesh && o.material?.color?.getHex?.() === 0xffc34d && o.parent) dots.push(o); });
    return dots;
  };
  for (const pre of PATTERNS) {
    const US = rig.update({ ...SHARED_DEFAULTS, ...lower.DEFAULTS, ...at(pre, 0.5), region: 'Upper' });
    assert.equal(rig.legs.root.visible, false, 'its own lying legs, not the Phase 1 squat');
    const dots = gold(rig);
    assert.equal(dots.length, 6, `${pre}: three pressure spots per hand`);
    const a = US.sides[0].arm, th = toward(a.handQ, [0, 0, 1]), palm = toward(a.handQ, [-1, 0, 0]);
    for (const k of HAND_KEYS) {
      const off = d => d.position.clone().sub(a.hand);
      const d = dots.filter(m => m.position.x > 0).find(m => Math.abs(off(m).dot(th) - HAND_SPOT[k]) < 1e-9);
      assert.ok(d, `${pre}: a ${k} spot`);
      // On the palm side of the handle (the left palm faces hand-local -x), where the hand presses it.
      assert.ok(Math.abs(off(d).dot(palm) - (DB.r + 0.003)) < 1e-9, `${pre}: ${k} on the palm side`);
      assert.ok(Math.abs(d.scale.x - spotRadius(US.hand[k])) < 1e-12, `${pre}: ${k} sized by its share`);
    }
    const big = HAND_KEYS.reduce((b, k) => (US.hand[k] > US.hand[b] ? k : b));
    assert.equal(big, pre === 'Pinky-side pressure' ? 'pinky' : 'index', `${pre}: the biggest spot`);
    assert.equal(glowSpots(US).length, 9);
  }
  const rows = P => Object.fromEntries(upperReadoutRows(solveUpper(P)));
  assert.equal(rows(at('Ideal', 1))['Wrist bent back'], 'stacked');
  assert.equal(rows(at('Ideal', 1))['Hand pressure'], 'between the index finger and thumb');
  assert.equal(rows(at('Wrist bent back', 1))['Wrist bent back'], '35°');
  assert.match(rows(at('Pinky-side pressure', 1))['Hand pressure'], /^on the pinky side \(85%\)$/);
  assert.equal(rows(at('Pinky-side pressure', 1))['Hand tipped to the pinky side'], '15°');
  assert.equal(rows(at('Ideal', 1))['Thumb · index knuckle · pinky side'], '40 · 45 · 15');
  rig.root.removeFromParent();
});
