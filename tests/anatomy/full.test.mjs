// The Full region's shell: the rib/pelvis stack, settings and presets, and the region interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { V } from '../../tools/anatomy-studio/core/math.js';
import { stackAngles } from '../../tools/anatomy-studio/full/stack.js';
import { F_DEFAULTS, F_PRESETS, F_POSITIONS, presetsFor, applyPreset, solveFull } from '../../tools/anatomy-studio/full/model.js';
import { register } from 'node:module';
// full/region.js draws with core/scene.js (DOM + WebGL): swap in tests/anatomy/scene-stub.mjs before loading it.
register('./scene-stub-resolver.mjs', import.meta.url);
const { full, sanitize } = await import('../../tools/anatomy-studio/full/region.js');
import { fullMuscleState, F_MUSCLES } from '../../tools/anatomy-studio/full/muscles.js';
import { L1, L2, ANKLE_H } from '../../tools/anatomy-studio/lower/model.js';
import { UA } from '../../tools/anatomy-studio/upper/skeleton.js';

const S = [0, 0.5, 1];

test('stackAngles: lumbarExt rises with both fRib and fTilt', () => {
  for (const t of [-1, 0, 1]) for (const [a, b] of [[0, .5], [.5, 1]])
    assert.ok(stackAngles({ fRib: b, fTilt: t }).lumbarExt > stackAngles({ fRib: a, fTilt: t }).lumbarExt);
  for (const r of S) for (const [a, b] of [[-1, 0], [0, 1]])
    assert.ok(stackAngles({ fRib: r, fTilt: b }).lumbarExt > stackAngles({ fRib: r, fTilt: a }).lumbarExt);
});

test('stackAngles: ribFlare rises with fRib; pelvicTilt follows fTilt (+-15 at the ends) and a smaller share of fRib', () => {
  for (const t of [-1, 0, 1]) {
    assert.ok(stackAngles({ fRib: .5, fTilt: t }).ribFlare > stackAngles({ fRib: 0, fTilt: t }).ribFlare);
    assert.ok(stackAngles({ fRib: 1, fTilt: t }).ribFlare > stackAngles({ fRib: .5, fTilt: t }).ribFlare);
  }
  assert.equal(stackAngles({ fRib: 0, fTilt: 1 }).pelvicTilt, 15);
  assert.equal(stackAngles({ fRib: 0, fTilt: -1 }).pelvicTilt, -15);
  const dRib = stackAngles({ fRib: 1, fTilt: 0 }).pelvicTilt - stackAngles({ fRib: 0, fTilt: 0 }).pelvicTilt;
  assert.ok(dRib > 0 && dRib < 15, 'a flared rib cage tips the pelvis forward, by less than the tilt slider does');
});

test('stackAngles: ribs down, pelvis level is neutral (lumbarExt and ribFlare within 3 deg of 0)', () => {
  const a = stackAngles({ fRib: 0, fTilt: 0 });
  assert.ok(Math.abs(a.lumbarExt) <= 3 && Math.abs(a.ribFlare) <= 3);
});

test('presets: Ideal first, Hip extension offers its three, defaults are Ideal\'s sliders', () => {
  assert.equal(Object.keys(F_PRESETS)[0], 'Ideal');
  assert.deepEqual(F_POSITIONS, ['Hip extension', 'Deadlift', 'Standing', 'Half kneeling rotation']);
  assert.deepEqual(presetsFor('Hip extension'), ['Ideal', 'Low back arching', 'No adductor squeeze']);
  assert.deepEqual(F_PRESETS['Low back arching'], { fRib: 0.9, fTilt: 0.8, fHipFinish: 0.4, fSqueeze: 1 });
  assert.deepEqual(F_PRESETS['No adductor squeeze'], { fRib: 0.2, fTilt: 0.2, fHipFinish: 0.8, fSqueeze: 0 });
  for (const k of Object.keys(F_PRESETS.Ideal)) assert.equal(F_DEFAULTS[k], F_PRESETS.Ideal[k]);
  assert.equal(F_DEFAULTS.fPhase, 1); assert.equal(F_DEFAULTS.fCompareTo, 'Low back arching');
  assert.equal(applyPreset(F_DEFAULTS, 'Low back arching').fRib, 0.9);
});

test('solveFull returns the stack for the settings', () => {
  const FS = solveFull({ ...F_DEFAULTS, fRib: 1, fTilt: 1 });
  assert.deepEqual(FS.stack, stackAngles({ fRib: 1, fTilt: 1 }));
  assert.equal(FS.position, 'Hip extension');
});

test('region interface: contract members and keys', () => {
  for (const k of ['id', 'DEFAULTS', 'PRESETS', 'presetKey', 'compareKey', 'phaseKey', 'cams', 'defaultCam', 'labelY',
    'makeRig', 'paramsFor', 'buildGui', 'renderReadout', 'exportName', 'sanitize']) assert.ok(k in full, k);
  assert.equal(full.id, 'Full');
  assert.deepEqual([full.presetKey, full.compareKey, full.phaseKey], ['fPreset', 'fCompareTo', 'fPhase']);
  assert.equal(full.defaultCam, 'Side, above');
  assert.deepEqual(Object.keys(full.cams(F_DEFAULTS)), ['Front', 'Side', 'Side, above', '45°', 'Back', 'Lower back close-up', 'Shoulders close-up']);
  assert.ok(full.defaultCam in full.cams(F_DEFAULTS));
  assert.equal(full.paramsFor(F_DEFAULTS, 'A').fRib, 0.9);
  assert.equal(full.paramsFor(F_DEFAULTS, 'B'), F_DEFAULTS);
  assert.match(full.exportName(F_DEFAULTS, 1080, 1920), /^anatomy_hip-extension_ideal_1080x1920\.zip$/);
});

test('sanitize: bad position, out-of-range sliders and unknown patterns become drawable', () => {
  const P = sanitize({ ...F_DEFAULTS, fPosition: 'Nope', fRib: 7, fTilt: -9, fHipFinish: 'x', fPreset: 'Zzz', fCompareTo: 'Zzz' });
  assert.equal(P.fPosition, 'Hip extension'); assert.equal(P.fRib, 1); assert.equal(P.fTilt, -1);
  assert.equal(P.fHipFinish, F_DEFAULTS.fHipFinish);
  assert.ok(presetsFor(P.fPosition).includes(P.fPreset) && presetsFor(P.fPosition).includes(P.fCompareTo));
});

// ---------- Week 5: shoulder-elevated hip extension ----------------------------------------------------------------
const at = (name, fPhase = 1, extra = {}) => solveFull({ ...applyPreset(F_DEFAULTS, name), fPhase, ...extra });
const PATTERNS = presetsFor('Hip extension');
const sagAngle = v => Math.atan2(v.z, v.y) * 180 / Math.PI;     // 0 = up, 90 = forward (+z), +-180 = down
const wrap = a => ((a + 540) % 360) - 180;

test('hip extension top: Ideal finishes at the hip, Low back arching finishes in the low back', () => {
  const I = at('Ideal').angles, A = at('Low back arching').angles;
  assert.ok(I.hipExt >= -3, `Ideal hipExt ${I.hipExt}`);
  assert.ok(I.lumbarExt <= 8, `Ideal lumbarExt ${I.lumbarExt}`);
  assert.ok(A.hipExt <= -12, `arching hipExt ${A.hipExt}`);
  assert.ok(A.lumbarExt >= 18, `arching lumbarExt ${A.lumbarExt}`);
  assert.ok(A.pelvicTilt >= 8, `arching pelvicTilt ${A.pelvicTilt}`);
});

test('hip extension: the rep starts with the hips low (hipExt about -60) and extends the hip toward the top', () => {
  for (const n of PATTERNS) {
    assert.ok(Math.abs(at(n, 0).angles.hipExt + 60) <= 3, n);
    assert.ok(at(n, 0.5).angles.hipExt > at(n, 0).angles.hipExt && at(n, 1).angles.hipExt > at(n, 0.5).angles.hipExt, n);
  }
});

test('hip extension loads: the low back reads low in Ideal and clearly higher when arching', () => {
  const I = at('Ideal').loads, A = at('Low back arching').loads;
  assert.ok(I.lowBack <= 0.35, `Ideal lowBack ${I.lowBack}`);
  assert.ok(A.lowBack - I.lowBack >= 0.3, `arching ${A.lowBack} vs Ideal ${I.lowBack}`);
  for (const n of PATTERNS) for (const ph of S) for (const k of ['lowBack', 'frontHip', 'highGlute']) {
    const v = at(n, ph).loads[k];
    assert.ok(v >= 0 && v <= 1.2, `${n} ${ph} ${k} ${v}`);
  }
});

test('hip extension: without the adductor squeeze the femur turns out (>= 10 deg more than Ideal)', () => {
  const I = at('Ideal'), N = at('No adductor squeeze');
  assert.ok(N.angles.femurER >= I.angles.femurER + 10);
  for (const FS of [I, N]) for (const h of FS.hips) assert.equal(h.femurER, FS.angles.femurER);
  // the knees drift out with it, the feet don't move
  for (let i = 0; i < 2; i++) {
    assert.ok(Math.abs(N.hips[i].knee.x) > Math.abs(I.hips[i].knee.x) + 0.02);
    assert.ok(N.hips[i].ankle.distanceTo(I.hips[i].ankle) < 1e-9);
  }
});

test('hip extension: feet stay flat on the floor, the upper back stays on the bench edge, the bones keep their length', () => {
  for (const n of PATTERNS) for (const ph of S) {
    const FS = at(n, ph);
    assert.equal(FS.bench.height, 0.40);
    assert.ok(FS.contact.distanceTo(FS.bench.edge) <= 0.03, `${n} ${ph} contact ${FS.contact.distanceTo(FS.bench.edge)}`);
    assert.equal(FS.hips.length, 2);
    assert.deepEqual(FS.hips.map(h => h.side), [1, -1]);
    for (const h of FS.hips) {
      assert.ok(Math.abs(h.ankle.y - ANKLE_H) <= 0.01, `${n} ${ph} ankle y ${h.ankle.y}`);
      assert.ok(Math.abs(h.hip.distanceTo(h.knee) - L1) <= 0.001, `${n} ${ph} femur`);
      assert.ok(Math.abs(h.knee.distanceTo(h.ankle) - L2) <= 0.001, `${n} ${ph} shin`);
      const up = V(0, 1, 0).applyQuaternion(h.footQ);
      assert.ok(up.y > 0.9999, 'foot flat');
      assert.ok(h.side * h.hip.x > 0 && h.side * h.ankle.x > 0, 'left side at +x');
    }
    // the feet don't slide through the rep
    for (let i = 0; i < 2; i++) assert.ok(FS.hips[i].ankle.distanceTo(at(n, 0).hips[i].ankle) < 1e-9);
  }
});

test('hip extension: knees bend forward only, shins near vertical at the Ideal top, hips clear the floor', () => {
  for (const n of PATTERNS) for (const ph of S) {
    const FS = at(n, ph);
    for (const h of FS.hips) {
      assert.ok(h.kneeFlex > 20 && h.kneeFlex < 150, `${n} ${ph} kneeFlex ${h.kneeFlex}`);
      // the knee sits above (anterior of) the hip-ankle line
      const t = h.knee.clone().sub(h.hip), s = h.ankle.clone().sub(h.knee);
      assert.ok(wrap(sagAngle(s) - sagAngle(t)) > 0, `${n} ${ph} knee bends backwards`);
      assert.ok(h.hip.y > 0.15, `${n} ${ph} hip y ${h.hip.y}`);
    }
  }
  const h = at('Ideal').hips[0], shin = h.knee.clone().sub(h.ankle);
  assert.ok(shin.angleTo(V(0, 1, 0)) * 180 / Math.PI <= 15, 'Ideal top: shin near vertical');
});

test('hip extension: the rib cage rests on the edge and never sinks into the bench top', () => {
  const [RA, RB, RC] = UA.rib;
  for (const n of PATTERNS) for (const ph of S) {
    const { rib, bench } = at(n, ph);
    for (let y = -RB; y <= RB; y += 0.01) for (let x = -RA; x <= RA; x += 0.02) {
      const k = 1 - (x / RA) ** 2 - (y / RB) ** 2;
      if (k < 0) continue;
      const pt = V(x, y, -RC * Math.sqrt(k)).applyQuaternion(rib.q).add(rib.origin);
      if (pt.z < bench.edge.z) assert.ok(pt.y >= bench.height + 0.02, `${n} ${ph} rib back at y ${pt.y}`);
    }
  }
});

test('hip extension: the chain is joined (pelvis -> lumbar -> rib cage) and matches the reported angles', () => {
  for (const n of PATTERNS) for (const ph of S) {
    const FS = at(n, ph);
    const { trunk, rib, pelvis } = FS;
    assert.ok(Math.abs(trunk.t12.distanceTo(trunk.lumbarBase) - 0.17) < 1e-6);
    assert.ok(trunk.t12.distanceTo(rib.base) < 1e-9);
    assert.ok(Math.abs(trunk.dir.length() - 1) < 1e-9);
    assert.ok(Math.abs(pelvis.q.length() - 1) < 1e-9 && Math.abs(rib.q.length() - 1) < 1e-9);
    assert.equal(pelvis.tilt, FS.angles.pelvicTilt);
    assert.equal(rib.flare, FS.angles.ribFlare);
    // the hip midpoint is the pelvis origin
    const mid = FS.hips[0].hip.clone().add(FS.hips[1].hip).multiplyScalar(0.5);
    assert.ok(mid.distanceTo(pelvis.pos) < 1e-9);
    // the lumbar segment's tilt against the pelvis' up axis is the lumbar extension
    const pUp = V(0, 1, 0).applyQuaternion(pelvis.q);
    assert.ok(Math.abs(sagAngle(pUp) - sagAngle(trunk.dir) - FS.angles.lumbarExt) < 1e-6);
  }
});

test('hip extension muscles: glute max finishes the Ideal rep, the low back and not the abs finish the arching one', () => {
  const I = fullMuscleState(at('Ideal'), applyPreset(F_DEFAULTS, 'Ideal'));
  const A = fullMuscleState(at('Low back arching'), applyPreset(F_DEFAULTS, 'Low back arching'));
  assert.deepEqual(Object.keys(I), F_MUSCLES);
  assert.deepEqual(F_MUSCLES, ['Glute max', 'Hamstrings', 'Adductors', 'Erector spinae', 'Rectus abdominis', 'Obliques',
    'Psoas', 'Rectus femoris']);
  assert.ok(I['Glute max'].act > A['Glute max'].act);
  assert.ok(A['Erector spinae'].act > I['Erector spinae'].act);
  assert.ok(I['Rectus abdominis'].act > A['Rectus abdominis'].act);
  const N = fullMuscleState(at('No adductor squeeze'), applyPreset(F_DEFAULTS, 'No adductor squeeze'));
  assert.ok(I['Adductors'].act > N['Adductors'].act + 0.3, 'the squeeze works the adductors');
  for (const n of PATTERNS) for (const ph of S) {
    const M = fullMuscleState(at(n, ph), applyPreset(F_DEFAULTS, n));
    for (const [k, v] of Object.entries(M)) {
      assert.ok(v.act >= 0 && v.act <= 1.2, `${n} ${ph} ${k} act ${v.act}`);
      assert.ok(v.len > 0.6 && v.len < 1.5, `${n} ${ph} ${k} len ${v.len}`);
    }
  }
  // lengths follow the joints: hips low stretch the glute max, the top stretches the psoas and rectus femoris
  const B = fullMuscleState(at('Ideal', 0), applyPreset(F_DEFAULTS, 'Ideal'));
  assert.ok(B['Glute max'].len > I['Glute max'].len);
  assert.ok(I['Psoas'].len > B['Psoas'].len && I['Rectus femoris'].len > B['Rectus femoris'].len);
  assert.ok(A['Rectus abdominis'].len > I['Rectus abdominis'].len && A['Erector spinae'].len < I['Erector spinae'].len);
});
