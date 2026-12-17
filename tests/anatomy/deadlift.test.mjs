// Week 8: the kettlebell deadlift in the Full region ("Stop Pulling With Your Shoulders on Deadlifts"). Each pattern
// moves its readings the right way against Ideal; the geometry, the region (links, sliders, cameras) and the drawing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const { full, sanitize } = await import(R + 'full/region.js');
const { F_DEFAULTS, F_PRESETS, presetsFor, applyPreset, solveFull } = await import(R + 'full/model.js');
const { BELL, BELL_Z, HANDLE_Y, bottomPose } = await import(R + 'full/deadlift.js');
const { F_MUSCLES, DL_MUSCLES, deadliftMuscleState } = await import(R + 'full/muscles.js');
const { FullRig, DL_GLOW_ON, deadliftGlowSpots, deadliftReadoutRows } = await import(R + 'full/rig.js');
const { L1, L2 } = await import(R + 'lower/model.js');
const { UA } = await import(R + 'upper/skeleton.js');
const { SHARED_DEFAULTS, loadState, saveState } = await import(R + 'core/state.js');
const { scene } = await import(R + 'core/scene.js');
const { lower } = await import(R + 'lower/region.js');
const { upper } = await import(R + 'upper/region.js');

const PATTERNS = ['Ideal', 'Shrugging at the top', 'Yanking back and leaning'];
const PHASES = [0, 0.25, 0.5, 0.75, 1];
const P = (name, fPhase = 1, extra = {}) => ({ ...SHARED_DEFAULTS, ...applyPreset(F_DEFAULTS, name), region: 'Full',
  fPosition: 'Deadlift', fPhase, ...extra });
const at = (name, fPhase = 1, extra = {}) => solveFull(P(name, fPhase, extra));
const finite = v => v.toArray().every(Number.isFinite);

test('the deadlift offers Ideal and its two faults; every pattern sets all seven sliders', () => {
  assert.deepEqual(presetsFor('Deadlift'), PATTERNS);
  assert.deepEqual(presetsFor('Hip extension'), ['Ideal', 'Low back arching', 'No adductor squeeze']);
  const keys = ['fRib', 'fTilt', 'fHipFinish', 'fSqueeze', 'fShrug', 'fYank', 'fLegDrive'];
  for (const n of PATTERNS) assert.deepEqual(Object.keys(F_PRESETS[n]).sort(), [...keys].sort(), n);
  assert.deepEqual([F_PRESETS.Ideal.fShrug, F_PRESETS.Ideal.fYank, F_PRESETS.Ideal.fLegDrive], [0, 0, 1]);
  for (const k of keys) assert.equal(F_DEFAULTS[k], F_PRESETS.Ideal[k], k);
});

test('bottom: the bell rests on the floor between the feet over the middle of the foot, the same for every pattern', () => {
  const B = bottomPose();
  assert.ok(B.shin <= 15 && B.knee > 50 && B.knee < 100 && B.hinge > 40 && B.hinge < 70, JSON.stringify(B));
  const ideal = at('Ideal', 0);
  for (const n of PATTERNS) for (const drive of [0, 0.5, 1]) {
    const FS = at(n, 0, { fLegDrive: drive });
    assert.ok(Math.abs(FS.bell.bottom) < 1e-3, `${n}: bell bottom ${FS.bell.bottom}`);
    assert.ok(Math.abs(FS.bell.handle.z - BELL_Z) < 1e-3 && Math.abs(FS.bell.handle.y - HANDLE_Y) < 1e-3, n);
    assert.ok(Math.abs(FS.angles.hipExt - ideal.angles.hipExt) < 1e-6 && Math.abs(FS.angles.kneeFlex - ideal.angles.kneeFlex) < 1e-6, n);
    assert.ok(FS.sides[0].arm.shoulder.distanceTo(ideal.sides[0].arm.shoulder) < 1e-6, `${n}: same bottom`);
  }
});

test('through the rep: bones keep their length, feet stay put, the bell never dips into the floor, arms stay straight', () => {
  for (const n of PATTERNS) for (const ph of PHASES) for (const drive of [0, 0.5, 1]) {
    const FS = at(n, ph, { fLegDrive: drive }), tag = `${n} ${ph} drive ${drive}`;
    for (const h of FS.hips) {
      assert.ok(Math.abs(h.hip.distanceTo(h.knee) - L1) < 1e-6 && Math.abs(h.knee.distanceTo(h.ankle) - L2) < 1e-6, tag);
      assert.ok(Math.abs(h.ankle.z) < 1e-9 && h.footPos.y === 0, tag);
      assert.ok(h.kneeFlex > -1e-6, `${tag}: the knee bends forward only`);
    }
    assert.ok(FS.bell.bottom > -1e-3, `${tag}: bell bottom ${FS.bell.bottom.toFixed(4)}`);
    for (const s of FS.sides) {
      assert.ok(s.arm.elbowFlex < 5, `${tag}: arms are ropes (elbow ${s.arm.elbowFlex.toFixed(1)})`);
      assert.ok(s.arm.hand.distanceTo(FS.bell.handle) < BELL.half + 0.01, `${tag}: hand on the handle`);
      assert.ok(Math.abs(s.arm.hand.y - FS.bell.handle.y) < 1e-6, `${tag}: hands level on the handle`);
      assert.ok(finite(s.arm.shoulder) && finite(s.arm.hand), tag);
    }
  }
});

test('Ideal lockout: standing tall, shoulders stacked over the hips, no shrug, no yank, no glow at any phase', () => {
  const T = at('Ideal').angles;
  assert.ok(Math.abs(T.shoulderAhead) <= 0.03, `shoulders ${T.shoulderAhead}`);
  assert.ok(Math.abs(T.trunkLean) < 3 && Math.abs(T.hipExt) < 3 && T.kneeFlex < 1, JSON.stringify(T));
  assert.ok(T.elevation <= 0 && T.retraction < 0, 'blades: not lifted, reaching forward a little');
  for (const ph of PHASES) for (const [k, v] of Object.entries(at('Ideal', ph).loads)) assert.ok(v < DL_GLOW_ON, `${ph} ${k} ${v}`);
});

test('Shrugging at the top: the blades lift, the bell rises, the upper traps work and the neck lights up', () => {
  const I = at('Ideal'), S = at('Shrugging at the top');
  assert.ok(S.angles.elevation - I.angles.elevation >= 20, `elevation ${S.angles.elevation}`);
  assert.ok(S.bell.handle.y - I.bell.handle.y >= 0.05, 'the shoulders lift the bell');
  assert.ok(S.sides[0].arm.shoulder.y - I.sides[0].arm.shoulder.y >= 0.05, 'shoulders up toward the ears');
  assert.ok(S.loads.neck > DL_GLOW_ON && S.loads.neck > I.loads.neck + 0.2, `neck ${S.loads.neck}`);
  const mI = deadliftMuscleState(I, P('Ideal')), mS = deadliftMuscleState(S, P('Shrugging at the top'));
  assert.ok(mS['Upper trapezius'].act >= 0.8 && mS['Upper trapezius'].act - mI['Upper trapezius'].act >= 0.5);
  assert.ok(mS['Upper trapezius'].len < mI['Upper trapezius'].len, 'the upper traps shorten');
  assert.ok(mS.Lats.act < mI.Lats.act, 'less lat tension keeping the bell close');
  // early in the rep nothing has changed yet: the shrug is a lockout fault
  assert.ok(Math.abs(at('Shrugging at the top', 0.5).angles.elevation - at('Ideal', 0.5).angles.elevation) < 1);
});

test('Yanking back and leaning: shoulders behind the hips, the trunk leans back, the low back arches and loads up', () => {
  const I = at('Ideal'), Y = at('Yanking back and leaning');
  assert.ok(Y.angles.shoulderAhead <= -0.08, `shoulders ${Y.angles.shoulderAhead}`);
  assert.ok(Y.angles.trunkLean <= -10, `lean ${Y.angles.trunkLean}`);
  assert.ok(Y.angles.lumbarExt - I.angles.lumbarExt >= 15, `arch ${Y.angles.lumbarExt}`);
  assert.ok(Y.angles.retraction - I.angles.retraction >= 15, `retraction ${Y.angles.retraction}`);
  assert.ok(Y.hips[0].hip.z > I.hips[0].hip.z + 0.03, 'the hips drift forward of the ankles');
  for (const k of ['lowBack', 'frontShoulder']) assert.ok(Y.loads[k] > DL_GLOW_ON && Y.loads[k] > I.loads[k] + 0.15, `${k} ${Y.loads[k]}`);
  const mI = deadliftMuscleState(I, P('Ideal')), mY = deadliftMuscleState(Y, P('Yanking back and leaning'));
  assert.ok(mY['Mid trap + rhomboids'].act - mI['Mid trap + rhomboids'].act >= 0.5, 'the yank back');
  assert.ok(mY['Glute max'].act < mI['Glute max'].act - 0.15, 'the lean finishes the rep, not the glutes');
  assert.ok(mY['Erector spinae'].act > mI['Erector spinae'].act + 0.25, 'the low back finishes it');
});

test('leg drive: without it the knees lock early and the trunk stays level, so the low back carries more mid-rep', () => {
  for (const ph of [0.25, 0.5]) {
    const on = at('Ideal', ph), off = at('Ideal', ph, { fLegDrive: 0 });
    assert.ok(off.angles.kneeFlex < on.angles.kneeFlex - 10, `${ph}: knees ${off.angles.kneeFlex} vs ${on.angles.kneeFlex}`);
    assert.ok(off.angles.trunkLean > on.angles.trunkLean + 5, `${ph}: trunk ${off.angles.trunkLean} vs ${on.angles.trunkLean}`);
    assert.ok(off.loads.lowBack > on.loads.lowBack, `${ph}: low back`);
    const mOn = deadliftMuscleState(on, P('Ideal', ph)), mOff = deadliftMuscleState(off, P('Ideal', ph, { fLegDrive: 0 }));
    assert.ok(mOff['Rectus femoris'].act < mOn['Rectus femoris'].act - 0.2, `${ph}: the legs push less`);
  }
  // both faults carry less leg drive than Ideal (the row's cause)
  for (const n of PATTERNS.slice(1)) assert.ok(F_PRESETS[n].fLegDrive < F_PRESETS.Ideal.fLegDrive, n);
});

test('region: Deadlift links load, sanitize repairs its sliders, old links get Ideal\'s deadlift sliders', () => {
  const regions = [lower, upper, full];
  const L = loadState(saveState({ region: 'Full', fPosition: 'Deadlift', fPreset: 'Shrugging at the top', fCompareTo: 'Low back arching' }), regions);
  assert.equal(L.fPosition, 'Deadlift'); assert.equal(L.fPreset, 'Shrugging at the top');
  assert.ok(presetsFor('Deadlift').includes(L.fCompareTo) && L.fCompareTo !== L.fPreset, `compare ${L.fCompareTo}`);
  const S = sanitize({ ...F_DEFAULTS, fPosition: 'Deadlift', fShrug: 4, fYank: -2, fLegDrive: 'x', fPreset: 'Low back arching' });
  assert.deepEqual([S.fShrug, S.fYank, S.fLegDrive, S.fPreset], [1, 0, 1, 'Ideal']);
  const old = loadState(saveState({ region: 'Full', fPosition: 'Hip extension', fPreset: 'Low back arching', fRib: 0.9 }), regions);
  assert.deepEqual([old.fShrug, old.fYank, old.fLegDrive], [0, 0, 1]);
  assert.equal(full.paramsFor(P('Ideal', 1, { fCompareTo: 'Yanking back and leaning' }), 'A').fYank, 1);
  assert.match(full.exportName(P('Shrugging at the top'), 1080, 1920), /^anatomy_deadlift_shrugging-at-the-top_1080x1920\.zip$/);
});

test('cameras: the same names as Hip extension, aimed at the standing figure; Side from the left; labels above the head', () => {
  const D = full.cams(P('Ideal')), H = full.cams(F_DEFAULTS);
  assert.deepEqual(Object.keys(D), Object.keys(H));
  const [pos, tgt] = D.Side;
  assert.ok(pos.x - tgt.x > 3 && Math.abs(pos.z - tgt.z) < 1e-9, 'Side looks from the subject\'s left');
  assert.ok(tgt.y > 0.7 && tgt.y < 1.0, 'aimed at the middle of the standing body');
  const [sp, st] = D['Shoulders close-up'], sh = at('Ideal').sides[0].arm.shoulder;
  assert.ok(st.distanceTo(sh) < 0.2 && sp.x > st.x, 'the shoulders close-up looks at the left shoulder');
  const top = Math.max(...PATTERNS.map(n => at(n).sides[0].arm.shoulder.y)) + 0.3;
  assert.ok(full.labelY(P('Ideal')) > top, 'label above the head');
  assert.equal(full.labelY(F_DEFAULTS), 1.1);
  assert.ok(full.compareGap(P('Ideal')) >= 0.45);
});

test('drawing: builds for every pattern and phase with no NaN, no bench, a kettlebell, both shoulder girdles\' muscles', () => {
  const rig = full.makeRig(scene);
  assert.ok(rig instanceof FullRig);
  for (const n of PATTERNS) for (const ph of [0, 0.5, 1]) for (const ghost of [false, true]) {
    const tag = `${n} ${ph} ${ghost}`;
    const FS = rig.update(P(n, ph, { ghost }));
    assert.equal(FS.position, 'Deadlift');
    assert.equal(rig.bench.parent, null, `${tag}: the bench is out of the scene`);
    rig.root.updateMatrixWorld(true);
    let meshes = 0, low = Infinity;
    rig.root.traverse(o => {
      if (!o.isMesh) return;
      meshes++;
      assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${tag}: finite`);
      assert.ok(o.geometry.getAttribute('position').array.every(Number.isFinite), `${tag}: finite geometry`);
      if (o.parent === rig.dyn) low = Math.min(low, o.position.y);   // the pooled meshes: positions in the figure's frame
    });
    assert.ok(meshes > 100, `${tag}: ${meshes} meshes`);
    assert.ok(low > -0.02, `${tag}: nothing below the floor (${low})`);
    assert.equal(rig.ms.length, 2 * (F_MUSCLES.length + DL_MUSCLES.length), tag);
    for (const st of rig.ms) assert.ok(st.pts.every(finite), `${tag}: ${st.m.name}`);
  }
  // back to Hip extension: the bench returns
  rig.update({ ...SHARED_DEFAULTS, ...F_DEFAULTS, region: 'Full' });
  assert.equal(rig.bench.parent, rig.root);
});

test('glows and readout: Ideal shows no glow; the shrug lights the neck, the yank the low back and front of the shoulder', () => {
  const lit = n => new Set(deadliftGlowSpots(at(n)).filter(g => g.v > DL_GLOW_ON).map(g => g.key));
  assert.equal(lit('Ideal').size, 0);
  assert.ok(lit('Shrugging at the top').has('neck'));
  const y = lit('Yanking back and leaning');
  assert.ok(y.has('lowBack') && y.has('frontShoulder'));
  const rows = n => Object.fromEntries(deadliftReadoutRows(at(n)));
  assert.equal(rows('Ideal')['Shoulders vs hips'], 'stacked over the hips');
  assert.match(rows('Yanking back and leaning')['Shoulders vs hips'], /cm behind the hips/);
  assert.match(rows('Shrugging at the top')['Shoulder blades lifted (shrug)'], /°/);
  const rig = full.makeRig(scene), el = { innerHTML: '' };
  rig.update(P('Ideal'));
  full.renderReadout(el, P('Ideal'), rig, rig, 'Side');
  assert.match(el.innerHTML, /Deadlift/);
  assert.match(el.innerHTML, /not as a measurement or a diagnosis/);
  assert.match(el.innerHTML, /push the floor away, your arms are ropes/);
  assert.doesNotMatch(el.innerHTML, /tripod/i);
});
