// Week 9: standing posture in the Full region ("Your Hip Flexors Might Not Need Another Stretch"). The pattern moves its
// readings the right way against Ideal; the geometry, the region (links, sliders, labels) and the drawing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register('./scene-stub-resolver.mjs', import.meta.url);

const R = '../../tools/anatomy-studio/';
const { full, sanitize } = await import(R + 'full/region.js');
const { F_DEFAULTS, F_PRESETS, presetsFor, applyPreset, solveFull } = await import(R + 'full/model.js');
const { HANG_OUT } = await import(R + 'full/standing.js');
const { F_MUSCLES, standingMuscleState } = await import(R + 'full/muscles.js');
const { ST_GLOW_ON, standingGlowSpots, standingReadoutRows, lumbarCurve } = await import(R + 'full/rig.js');
const { L1, L2, ANKLE_H } = await import(R + 'lower/model.js');
const { SHARED_DEFAULTS, loadState, saveState } = await import(R + 'core/state.js');
const { scene } = await import(R + 'core/scene.js');
const { lower } = await import(R + 'lower/region.js');
const { upper } = await import(R + 'upper/region.js');

const FLARED = 'Ribs flared, pelvis tipped forward';
const PATTERNS = ['Ideal', FLARED];
const PHASES = [0, 0.25, 0.5, 0.75, 1];
const P = (name, fPhase = 1, extra = {}) => ({ ...SHARED_DEFAULTS, ...applyPreset(F_DEFAULTS, name), region: 'Full',
  fPosition: 'Standing', fPhase, ...extra });
const at = (name, fPhase = 1, extra = {}) => solveFull(P(name, fPhase, extra));
const finite = v => v.toArray().every(Number.isFinite);

test('standing offers Ideal and its one pattern, which sets every slider; the other positions do not offer it', () => {
  assert.deepEqual(presetsFor('Standing'), PATTERNS);
  assert.deepEqual(Object.keys(F_PRESETS[FLARED]).sort(), Object.keys(F_PRESETS.Ideal).sort());
  for (const pos of ['Hip extension', 'Deadlift']) assert.ok(!presetsFor(pos).includes(FLARED), pos);
});

test('the legs do not move: feet flat, knees straight, bones their length; only the pelvis and trunk change', () => {
  const start = at('Ideal', 0);
  for (const n of PATTERNS) for (const ph of PHASES) {
    const FS = at(n, ph), tag = `${n} ${ph}`;
    FS.hips.forEach((h, i) => {
      assert.ok(Math.abs(h.hip.distanceTo(h.knee) - L1) < 1e-6 && Math.abs(h.knee.distanceTo(h.ankle) - L2) < 1e-6, tag);
      assert.ok(h.hip.distanceTo(start.hips[i].hip) < 1e-9 && h.ankle.y === ANKLE_H && h.kneeFlex === 0, tag);
    });
    for (const s of FS.sides) {
      assert.ok(finite(s.arm.hand) && Math.abs(s.arm.hand.x - s.arm.shoulder.x - s.side * HANG_OUT) < 1e-3, `${tag}: arms hang relaxed`);
      assert.ok(s.arm.elbowFlex < 5 && s.arm.hand.y > 0.5, tag);
    }
    // from the side the arm covers neither glow: at each glow's height the arm is clear of it
    for (const g of standingGlowSpots(FS)) {
      const { shoulder, hand } = FS.sides[0].arm, t = (shoulder.y - g.at.y) / (shoulder.y - hand.y);
      assert.ok(shoulder.z + t * (hand.z - shoulder.z) > g.at.z + g.r + 0.01, `${tag}: ${g.key} hidden by the arm`);
    }
    // nobody is falling over: the shoulders stay close to over the hips
    assert.ok(Math.abs(FS.sides[0].arm.shoulder.z - FS.pelvis.pos.z) < 0.06, tag);
  }
});

test('both patterns start from the same stacked posture, and Ideal stays there with no glow', () => {
  const from = at(FLARED, 0).angles, ideal = at('Ideal', 0).angles;
  for (const k of Object.keys(ideal)) assert.ok(Math.abs(from[k] - ideal[k]) < 1e-9, k);
  for (const ph of PHASES) {
    const { angles: A, loads } = at('Ideal', ph);
    assert.ok(Math.abs(A.pelvicTilt) < 2 && Math.abs(A.lumbarExt) < 2 && A.ribFlare === 0, JSON.stringify(A));
    for (const [k, v] of Object.entries(loads)) assert.ok(v < ST_GLOW_ON, `${ph} ${k} ${v}`);
  }
});

test('ribs flared, pelvis tipped forward: the hip bends, the low back arches, the front of the hip lights up most', () => {
  const I = at('Ideal'), F = at(FLARED);
  assert.ok(F.angles.pelvicTilt - I.angles.pelvicTilt >= 12 && F.angles.ribFlare >= 15 && F.angles.lumbarExt - I.angles.lumbarExt >= 20);
  assert.ok(Math.abs(F.angles.hipExt + F.angles.pelvicTilt) < 1e-9, 'on straight legs the pelvis tipping is the hip bending');
  for (const k of ['frontHip', 'lowBack']) assert.ok(F.loads[k] > ST_GLOW_ON && F.loads[k] > I.loads[k] + 0.2, `${k} ${F.loads[k]}`);
  assert.ok(F.loads.frontHip > F.loads.lowBack, 'the story is the front of the hip');
  let last = -1;
  for (const ph of PHASES) { const v = at(FLARED, ph).loads.frontHip; assert.ok(v > last, `${ph}`); last = v; }
});

test('position is the lever: putting only the ribs and pelvis back quiets the front of the hip', () => {
  const back = at(FLARED, 1, { fRib: F_PRESETS.Ideal.fRib, fTilt: F_PRESETS.Ideal.fTilt });
  assert.deepEqual(back.loads, at('Ideal').loads);
  assert.ok(at(FLARED, 1, { fTilt: F_PRESETS.Ideal.fTilt }).loads.frontHip < at(FLARED).loads.frontHip, 'the pelvis');
  assert.ok(at(FLARED, 1, { fRib: 0 }).loads.frontHip < at(FLARED).loads.frontHip, 'the ribs');
});

test('muscles: the front of the hip and the low back get busier, the abs, glutes and hamstrings quieter', () => {
  const I = standingMuscleState(at('Ideal')), F = standingMuscleState(at(FLARED));
  assert.deepEqual(Object.keys(I), F_MUSCLES);
  for (const m of ['Psoas', 'Rectus femoris', 'Erector spinae']) assert.ok(F[m].act > I[m].act + 0.25, m);
  for (const m of ['Glute max', 'Hamstrings', 'Rectus abdominis', 'Obliques']) assert.ok(F[m].act < I[m].act - 0.08, m);
  for (const m of F_MUSCLES) assert.ok(I[m].act <= 0.35, `quiet standing: ${m}`);
  // the lengths: the front of the hip is held a little shorter, the hamstrings and abs longer
  assert.ok(F.Psoas.len < I.Psoas.len && F['Rectus femoris'].len < I['Rectus femoris'].len);
  assert.ok(F.Hamstrings.len > I.Hamstrings.len && F['Rectus abdominis'].len > I['Rectus abdominis'].len);
});

test('region: links load, a bad pattern is repaired, older links still open where they were', () => {
  const regions = [lower, upper, full], open = o => loadState(saveState({ region: 'Full', ...o }), regions);
  const L = open({ fPosition: 'Standing', fPreset: FLARED, fCompareTo: 'Ideal', ...F_PRESETS[FLARED] });
  assert.deepEqual([L.fPosition, L.fPreset, L.fCompareTo, L.fRib], ['Standing', FLARED, 'Ideal', F_PRESETS[FLARED].fRib]);
  const S = sanitize({ ...F_DEFAULTS, fPosition: 'Standing', fPreset: 'Low back arching' });
  assert.deepEqual([S.fPreset, S.fCompareTo], ['Ideal', FLARED]);
  assert.equal(open({ fPosition: 'Hip extension', fPreset: 'Low back arching' }).fPreset, 'Low back arching');
  assert.equal(open({ fPosition: 'Deadlift', fPreset: 'Shrugging at the top' }).fPosition, 'Deadlift');
  assert.match(full.exportName(P(FLARED), 1080, 1920), /^anatomy_standing_ribs-flared-pelvis-tipped-forward_1080x1920\.zip$/);
  const dl = { ...F_DEFAULTS, fPosition: 'Deadlift' };
  assert.deepEqual(full.cams(P('Ideal')), full.cams(dl), 'upright: the deadlift\'s cameras');
  assert.equal(full.compareGap(P('Ideal')), full.compareGap(dl));
  assert.equal(full.labelY(P('Ideal')), full.labelY(dl));
});

test('drawing: every pattern and phase, no NaN, no bench and no bell; the other positions come back', () => {
  const rig = full.makeRig(scene);
  let bells = 0;
  const draw = rig.kettlebell.bind(rig); rig.kettlebell = b => { bells++; draw(b); };
  for (const n of PATTERNS) for (const ph of [0, 0.5, 1]) for (const ghost of [false, true]) {
    const tag = `${n} ${ph} ${ghost}`;
    rig.update(P(n, ph, { ghost }));
    assert.equal(rig.bench.parent, null, tag);
    rig.root.updateMatrixWorld(true);
    rig.root.traverse(o => { if (o.isMesh) assert.ok(o.matrixWorld.elements.every(Number.isFinite), tag); });
    assert.equal(rig.ms.length, 2 * F_MUSCLES.length, tag);
    for (const st of rig.ms) assert.ok(st.pts.every(finite), `${tag}: ${st.m.name}`);
  }
  assert.equal(bells, 0);
  rig.update(P('Ideal', 1, { fPosition: 'Deadlift' }));
  assert.equal(bells, 1);
  rig.update(P('Ideal', 1, { fPosition: 'Hip extension' }));
  assert.equal(rig.bench.parent, rig.root);
});

test('glows and readout: the glow sits in front of the hip joint; the panel says tight is a feeling', () => {
  const lit = n => new Set(standingGlowSpots(at(n)).filter(g => g.v > ST_GLOW_ON).map(g => g.key));
  assert.equal(lit('Ideal').size, 0);
  assert.deepEqual([...lit(FLARED)].sort(), ['frontHip', 'lowBack']);
  const FS = at(FLARED), spots = standingGlowSpots(FS);
  for (const g of spots.filter(s => s.key === 'frontHip')) assert.ok(g.at.z > FS.pelvis.pos.z + 0.02);
  assert.ok(spots.find(s => s.key === 'lowBack').at.z < lumbarCurve(FS).point(0.5).z, 'behind the spine');
  const rows = Object.fromEntries(standingReadoutRows(at('Ideal')));
  assert.deepEqual([rows['Pelvic tilt'], rows['Rib flare']], ['level', 'ribs down']);
  assert.match(Object.fromEntries(standingReadoutRows(FS))['Pelvic tilt'], /15° forward/);
  const rig = full.makeRig(scene), el = { innerHTML: '' };
  rig.update(P(FLARED));
  full.renderReadout(el, P(FLARED), rig, rig, 'Side');
  assert.match(el.innerHTML, /Tight is a feeling/);
  assert.match(el.innerHTML, /not how long your muscle is/);
  assert.match(el.innerHTML, /not as a measurement or a diagnosis/);
  assert.doesNotMatch(el.innerHTML, /tripod/i);
});
