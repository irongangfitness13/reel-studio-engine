// The Full region's shell: the rib/pelvis stack, settings and presets, and the region interface.
import test from 'node:test';
import assert from 'node:assert/strict';
import { stackAngles } from '../../tools/anatomy-studio/full/stack.js';
import { F_DEFAULTS, F_PRESETS, F_POSITIONS, presetsFor, applyPreset, solveFull } from '../../tools/anatomy-studio/full/model.js';
import { full, sanitize } from '../../tools/anatomy-studio/full/region.js';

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

test('presets: Ideal first, all apply to Hip extension, defaults are Ideal\'s sliders', () => {
  assert.equal(Object.keys(F_PRESETS)[0], 'Ideal');
  assert.deepEqual(F_POSITIONS, ['Hip extension']);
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
  assert.equal(full.defaultCam, 'Side');
  assert.deepEqual(Object.keys(full.cams(F_DEFAULTS)), ['Front', 'Side', '45°', 'Back', 'Lower back close-up']);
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
