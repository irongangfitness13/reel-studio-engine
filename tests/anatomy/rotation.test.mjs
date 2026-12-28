// Week 8's client question: half kneeling rotation in the Full region ("How do you rotate without moving your hips?").
// The pattern moves its readings the right way against Ideal; the geometry, the region and the drawing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const { full, sanitize } = await import(R + 'full/region.js');
const { F_DEFAULTS, F_PRESETS, presetsFor, applyPreset, solveFull } = await import(R + 'full/model.js');
const { TURN, KNEE_Y, PLATE } = await import(R + 'full/rotation.js');
const { F_MUSCLES, rotationMuscleState } = await import(R + 'full/muscles.js');
const { rotationReadoutRows, turnPointers, lumbarCurve } = await import(R + 'full/rig.js');
const { L1, L2, ANKLE_H, HIP_HALF } = await import(R + 'lower/model.js');
const THREE = await import('three');
const { SHARED_DEFAULTS, loadState, saveState } = await import(R + 'core/state.js');
const { scene } = await import(R + 'core/scene.js');
const { lower } = await import(R + 'lower/region.js');
const { upper } = await import(R + 'upper/region.js');

const POS = 'Half kneeling rotation', HIPS = 'Hips turning with the shoulders', PATTERNS = ['Ideal', HIPS];
const PHASES = [0, 0.25, 0.5, 0.75, 1];
const P = (name, fPhase = 1, extra = {}) => ({ ...SHARED_DEFAULTS, ...applyPreset(F_DEFAULTS, name), region: 'Full',
  fPosition: POS, fPhase, ...extra });
const at = (name, fPhase = 1, extra = {}) => solveFull(P(name, fPhase, extra));
const finite = v => v.toArray().every(Number.isFinite);
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const heading = v => Math.atan2(v.x, v.z) * 180 / Math.PI;       // + to the subject's left

test('the rotation offers Ideal and its one pattern, which sets every slider; only the squeeze differs', () => {
  assert.deepEqual(presetsFor(POS), PATTERNS);
  assert.deepEqual(F_PRESETS[HIPS], { ...F_PRESETS.Ideal, fSqueeze: 0 });
  for (const pos of ['Hip extension', 'Deadlift', 'Standing']) assert.ok(!presetsFor(pos).includes(HIPS), pos);
});

test('the kneeling base: bones keep their length, the front foot and the back knee stay put on the floor', () => {
  for (const n of PATTERNS) for (const ph of PHASES) {
    const FS = at(n, ph), [front, back] = FS.hips, tag = `${n} ${ph}`;
    for (const h of FS.hips) assert.ok(near(h.hip.distanceTo(h.knee), L1) && near(h.knee.distanceTo(h.ankle), L2), tag);
    assert.ok(near(front.hip.distanceTo(back.hip), 2 * HIP_HALF), tag);
    assert.ok(near(front.footPos.y, 0) && near(front.ankle.y, ANKLE_H) && near(back.knee.y, KNEE_Y), tag);
    assert.ok(back.down && !front.down && front.side === 1, `${tag}: left foot in front`);
    assert.ok(front.kneeFlex > 80 && front.kneeFlex < 100 && front.hipExt < -80 && Math.abs(back.hipExt) < 10, tag);
    assert.ok(Math.abs(front.knee.x - front.ankle.x) < 0.04, `${tag}: the front knee stays over its foot`);
  }
});

test('the shoulders turn the same in both patterns; what differs is who did the turning', () => {
  for (const ph of PHASES) {
    const I = at('Ideal', ph), H = at(HIPS, ph);
    assert.equal(I.angles.shoulderTurn, H.angles.shoulderTurn);
    for (const FS of [I, H]) assert.ok(near(FS.angles.hipTurn + FS.angles.trunkTurn, FS.angles.shoulderTurn));
    assert.ok(I.plate.centre.distanceTo(H.plate.centre) < 0.01, 'the plate ends in the same place');
  }
  const I = at('Ideal').angles, H = at(HIPS).angles;
  assert.equal(I.shoulderTurn, TURN[1]);
  assert.ok(I.hipTurn < 5, `Ideal hips ${I.hipTurn}`);
  assert.ok(H.hipTurn > 20 && H.trunkTurn < I.trunkTurn - 20, `hips ${H.hipTurn}, trunk ${H.trunkTurn}`);
});

test('the squeeze is the lever: more of it, less hip turn', () => {
  let last = Infinity;
  for (const fSqueeze of [0, 0.25, 0.5, 0.75, 1]) {
    const v = at('Ideal', 1, { fSqueeze }).angles.hipTurn;
    assert.ok(v < last, `${fSqueeze}`); last = v;
  }
  assert.deepEqual(at(HIPS, 1, { fSqueeze: 1 }).angles, at('Ideal').angles);
});

test('the bones show the turn the panel reads', () => {
  for (const n of PATTERNS) for (const ph of PHASES) {
    const FS = at(n, ph), [hips, chest] = turnPointers(FS), tag = `${n} ${ph}`;
    assert.ok(near(heading(hips.to.clone().sub(hips.from)), FS.angles.hipTurn, 1e-3), tag);
    assert.ok(near(heading(chest.to.clone().sub(chest.from)), FS.angles.shoulderTurn, 1e-3), tag);
    const line = FS.sides[0].arm.shoulder.clone().sub(FS.sides[1].arm.shoulder);
    assert.ok(Math.abs(Math.atan2(-line.z, line.x) * 180 / Math.PI - FS.angles.shoulderTurn) < 2, `${tag}: shoulder line`);
  }
});

test('the plate goes on a rising diagonal: low by the back hip to long and high over the front leg, both hands on it', () => {
  const a = at('Ideal', 0), b = at('Ideal', 1);
  assert.ok(a.plate.centre.x < -0.1 && b.plate.centre.x > 0.4, 'right to left');
  assert.ok(b.plate.centre.y - a.plate.centre.y > 0.4, 'and up, not flat across');
  assert.ok(b.sides.every(s => s.arm.elbowFlex < 20) && a.sides.every(s => s.arm.elbowFlex > 60), 'arms bent to long');
  for (const n of PATTERNS) for (const ph of PHASES) for (const s of at(n, ph).sides)
    assert.ok(finite(s.arm.hand) && Math.abs(s.arm.hand.distanceTo(at(n, ph).plate.centre) - PLATE.r) < 0.015, `${n} ${ph}: hand on the plate`);
});

test('muscles: the adductors hold and the obliques turn in Ideal; both go quieter when the hips turn', () => {
  const st = n => { const FS = at(n); return FS.hips.map(h => rotationMuscleState(FS, h)); };
  const [I, Iback] = st('Ideal'), [H] = st(HIPS);
  assert.deepEqual(Object.keys(I), F_MUSCLES);
  assert.ok(I.Adductors.act > 0.8 && H.Adductors.act < 0.2);
  assert.ok(I.Obliques.act > H.Obliques.act + 0.25);
  assert.ok(I['Glute max'].len > Iback['Glute max'].len + 0.2, 'each leg has its own lengths: the front hip is bent');
});

test('region: links load, bad values are repaired, older links still open where they were', () => {
  const regions = [lower, upper, full], open = o => loadState(saveState({ region: 'Full', ...o }), regions);
  const L = open({ fPosition: POS, fPreset: HIPS, fCompareTo: 'Ideal', fSqueeze: 0, fPointers: false });
  assert.deepEqual([L.fPosition, L.fPreset, L.fSqueeze, L.fPointers], [POS, HIPS, 0, false]);
  const S = sanitize({ ...F_DEFAULTS, fPosition: POS, fPreset: 'Low back arching', fPointers: 'x' });
  assert.deepEqual([S.fPreset, S.fCompareTo, S.fPointers], ['Ideal', HIPS, true]);
  for (const [pos, pre] of [['Hip extension', 'Low back arching'], ['Deadlift', 'Shrugging at the top'], ['Standing', 'Ribs flared, pelvis tipped forward']]) {
    const o = open({ fPosition: pos, fPreset: pre });
    assert.deepEqual([o.fPosition, o.fPreset], [pos, pre]);
  }
  assert.deepEqual(Object.keys(full.cams(P('Ideal'))), Object.keys(full.cams(F_DEFAULTS)), 'the same camera names');
  assert.match(full.exportName(P(HIPS), 1080, 1920), /^anatomy_half-kneeling-rotation_hips-turning-with-the-shoulders_1080x1920\.zip$/);
  // side by side: the left figure's plate (it reaches furthest) stays clear of the right figure's body
  const gap = full.compareGap(P('Ideal'));
  assert.ok(-gap + at('Ideal').plate.centre.x + PLATE.r < gap - 0.3);
});

test('drawing: no NaN, nothing under the floor, no bench or bell; the ball goes when the squeeze does', () => {
  const rig = full.makeRig(scene);
  rig.kettlebell = () => assert.fail('no bell here');
  const count = p => { rig.update(p); let n = 0; rig.dyn.traverse(o => { if (o.isMesh && o.visible) n++; }); return n; };
  for (const n of PATTERNS) for (const ph of [0, 0.5, 1]) for (const ghost of [false, true]) {
    const tag = `${n} ${ph} ${ghost}`, FS = rig.update(P(n, ph, { ghost }));
    assert.equal(rig.bench.parent, null, tag);
    rig.root.updateMatrixWorld(true);
    let low = Infinity;
    rig.root.traverse(o => {
      if (!o.isMesh) return;
      assert.ok(o.matrixWorld.elements.every(Number.isFinite), tag);
      if (o.parent === rig.dyn && o.visible && o.position.lengthSq() > 0)     // not the muscle tubes, drawn from the origin
        low = Math.min(low, new THREE.Box3().setFromObject(o, true).min.y);
    });
    if (!ghost) assert.ok(low > -0.012 && low < 0.02, `${tag}: rests on the floor (${low})`);
    assert.equal(rig.ms.length, 2 * F_MUSCLES.length, tag);
    for (const st of rig.ms) assert.ok(st.pts.every(finite), `${tag}: ${st.m.name}`);
    const C = lumbarCurve(FS);
    for (const h of [0, 0.5, 1]) assert.ok(near(C.back(h).length(), 1) && near(C.back(h).dot(C.tangent(h)), 0), `${tag}: the low back's frame`);
  }
  assert.equal(count(P('Ideal')) - count(P('Ideal', 1, { fPointers: false })), 4, 'two pointers, a bar and a tip each');
  assert.equal(count(P('Ideal', 1, { fSqueeze: 0.51 })) - count(P('Ideal', 1, { fSqueeze: 0.5 })), 1, 'the ball');
});

test('readout: who is turning, in words, and the coach\'s cue', () => {
  const rows = n => Object.fromEntries(rotationReadoutRows(at(n)));
  assert.equal(rows('Ideal')['Shoulders turned'], '45° to the left');
  assert.equal(rows('Ideal')['Hips turned'], '4° to the left');
  assert.equal(rows(HIPS)['Hips turned'], '27° to the left');
  const rig = full.makeRig(scene), el = { innerHTML: '' };
  rig.update(P(HIPS));
  full.renderReadout(el, P(HIPS), rig, rig, 'Front');
  assert.match(el.innerHTML, /squeeze something between your legs/);
  assert.match(el.innerHTML, /diagonal, not flat across/);
  assert.match(el.innerHTML, /not as a measurement or a diagnosis/);
  assert.doesNotMatch(el.innerHTML, /tripod/i);
});
